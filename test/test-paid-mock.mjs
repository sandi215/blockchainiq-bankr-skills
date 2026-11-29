// Mock paid-flow tests — prove the skill wiring end to end (client ->
// runner -> settlement proof) without spending anything.
// Covers: all three runners with canned 200 responses + settlement headers,
// the factory refusing a missing key, and the challenge validator rejecting
// a wrong network, wrong asset, wrong pay-to and wrong amount.
// Run: node test/test-paid-mock.mjs

import {
  runMarketBrief,
  runEventRisk,
  runStablecoinWatch,
  summarizeBrief,
  summarizeEventRisk,
  summarizeStablecoins,
} from "../src/index.mjs";
import { createPaymentFetch, validateChallenge } from "../src/index.mjs";

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
};

const fakeSettlement = {
  success: true,
  transaction: "0x" + "ab".repeat(32),
  network: "eip155:8453",
  payer: "0x" + "11".repeat(20),
};
const settlementHeader = Buffer.from(JSON.stringify(fakeSettlement)).toString("base64");

const canned = {
  brief: {
    source: "Blockchain IQ",
    data: {
      asOf: "2026-11-28T05:00:00.000Z",
      coins: [
        { coinId: "bitcoin", symbol: "btc", price: 90000, change24h: 1.1, change7d: -2, change30d: 5, marketCapRank: 1 },
        { coinId: "ethereum", symbol: "eth", price: 3000, change24h: 0.5, change7d: -1, change30d: 3, marketCapRank: 2 },
      ],
      events: [{ date: "2026-11-28", time: "08:30", title: "Test Event", category: "Macro", importance: 3 }],
      flags: ["Test flag"],
    },
  },
  "event-risk": {
    source: "Blockchain IQ",
    data: {
      from: "2026-11-28",
      days: 7,
      count: 1,
      highImportance: 1,
      events: [
        { id: "test:1", date: "2026-11-30", time: "08:30", category: "Macro", region: "US", title: "Test CPI", importance: 3, firm: true, source: "FRED", sourceUrl: "https://example.com" },
      ],
    },
  },
  stablecoins: {
    source: "Blockchain IQ",
    data: [
      {
        chain: "base", token: "USDC", totalSupply: 1000000,
        supplyChange: { d1: 100, d7: -500, d30: 2000 },
        netIssuance7d: { cctpV1: 10, cctpV2: 20, gateway: 5, unlabelled: -30 },
        mints7d: 100, burns7d: 90, paused: false,
        blacklist: { current: 5, adds30d: 1, removes30d: 0 },
        asOfDay: "2026-11-27",
      },
    ],
  },
};

// Mock payFetch: the pre-flight plain fetch is real `fetch` in fetchPaid,
// so this mock replaces global fetch too — but only for the paid retry path
// the runners use. Simpler: mock at the payFetch level AND stub global fetch
// to return the 402 the client expects, then let the mock payFetch return 200.
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  const id = String(url).includes("/brief")
    ? "brief"
    : String(url).includes("/event-risk")
      ? "event-risk"
      : String(url).includes("/stablecoins")
        ? "stablecoins"
        : null;
  if (!id) return realFetch(url);
  const amounts = { brief: "10000", "event-risk": "50000", stablecoins: "20000" };
  const terms = {
    x402Version: 2,
    accepts: [
      {
        network: "eip155:8453",
        amount: amounts[id],
        asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
        payTo: "0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e",
      },
    ],
  };
  return new Response("", {
    status: 402,
    headers: { "payment-required": Buffer.from(JSON.stringify(terms)).toString("base64") },
  });
};

const mockPayFetch = async (url) => {
  const id = String(url).includes("/brief")
    ? "brief"
    : String(url).includes("/event-risk")
      ? "event-risk"
      : String(url).includes("/stablecoins")
        ? "stablecoins"
        : null;
  if (!id) throw new Error(`unexpected URL ${url}`);
  return new Response(JSON.stringify(canned[id]), {
    status: 200,
    headers: { "content-type": "application/json", "payment-response": settlementHeader },
  });
};

// 1. Factory refuses a missing key.
try {
  createPaymentFetch({});
  check("client factory rejects a missing private key", false, "did not throw");
} catch (e) {
  check("client factory rejects a missing private key", /AGENT_PRIVATE_KEY/.test(e.message));
}

// 2. All three runners end to end (mock).
const brief = await runMarketBrief(mockPayFetch);
check("brief runner returns a summary", brief.summary.includes("BTC: $90000"), brief.summary.slice(0, 50));
check("brief runner returns the settlement tx", brief.settlement?.transaction === fakeSettlement.transaction);
check("brief runner reports $0.01 cost", brief.costUsd === 0.01, `got ${brief.costUsd}`);
check("brief runner marks the call paid", brief.paid === true);

const risk = await runEventRisk(mockPayFetch, { days: 7, minImportance: 2 });
check("event-risk runner returns a summary", risk.summary.includes("Test CPI"), risk.summary.slice(0, 60));
check("event-risk runner returns the settlement tx", risk.settlement?.transaction === fakeSettlement.transaction);
check("event-risk runner reports $0.05 cost", risk.costUsd === 0.05, `got ${risk.costUsd}`);

const watch = await runStablecoinWatch(mockPayFetch);
check("stablecoin runner returns a summary", watch.summary.includes("USDC on base"), watch.summary.slice(0, 60));
check("stablecoin runner returns the settlement tx", watch.settlement?.transaction === fakeSettlement.transaction);
check("stablecoin runner reports $0.02 cost", watch.costUsd === 0.02, `got ${watch.costUsd}`);

// 3. Summarisers handle the real catalogue example shapes.
check(
  "brief summariser lists coins and events",
  summarizeBrief(canned.brief.data).includes("BTC") && summarizeBrief(canned.brief.data).includes("Test Event")
);
check(
  "event-risk summariser lists the event",
  summarizeEventRisk(canned["event-risk"].data).includes("Test CPI")
);
check(
  "stablecoin summariser lists the token",
  summarizeStablecoins(canned.stablecoins.data).includes("USDC on base")
);

// 4. Challenge validator rejects tampered terms (adversarial).
const goodTerms = {
  accepts: [
    {
      network: "eip155:8453",
      amount: "10000",
      asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      payTo: "0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e",
    },
  ],
};
const tampered = {
  network: { ...goodTerms, accepts: [{ ...goodTerms.accepts[0], network: "eip155:1" }] },
  asset: { ...goodTerms, accepts: [{ ...goodTerms.accepts[0], asset: "0x" + "00".repeat(20) }] },
  payTo: { ...goodTerms, accepts: [{ ...goodTerms.accepts[0], payTo: "0x" + "22".repeat(20) }] },
  amount: { ...goodTerms, accepts: [{ ...goodTerms.accepts[0], amount: "99999999" }] },
  missing: { accepts: [] },
};
for (const [label, terms] of Object.entries(tampered)) {
  try {
    validateChallenge(terms, "brief");
    check(`validator rejects tampered challenge (${label})`, false, "did not throw");
  } catch {
    check(`validator rejects tampered challenge (${label})`, true);
  }
}
try {
  validateChallenge(goodTerms, "brief");
  check("validator accepts the documented challenge", true);
} catch (e) {
  check("validator accepts the documented challenge", false, e.message);
}

globalThis.fetch = realFetch;

console.log(failures === 0 ? "\nAll mock paid-flow checks passed." : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
