// Standalone runner for the blockchainiq-event-risk Bankr skill.
// Self-contained: uses only the vendored client in this directory.
// Usage (from this skill's directory):
//   AGENT_PRIVATE_KEY=0x... node scripts/run.mjs [--days 7] [--min-importance 2] [--with-calendar]
//   node scripts/run.mjs --probe     (checks the payment terms, spends nothing)
// Cost: $0.05 USDC on Base per call (+ $0.03 with --with-calendar).

import {
  createPaymentFetch,
  fetchPaid,
  parsePaymentRequired,
  validateChallenge,
  API_BASE,
  ENDPOINTS,
} from "./biq-x402.mjs";

const argv = process.argv.slice(2);
const flag = (name, def) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};
const probeOnly = argv.includes("--probe");
const withCalendar = argv.includes("--with-calendar");
const days = Number(flag("--days", "7"));
const minImportance = Number(flag("--min-importance", "1"));

if (!Number.isInteger(days) || days < 1 || days > 90) {
  console.error(`--days must be an integer 1-90 (got ${flag("--days", "7")}).`);
  process.exit(1);
}
if (![1, 2, 3].includes(minImportance)) {
  console.error(`--min-importance must be 1, 2 or 3 (got ${flag("--min-importance", "1")}).`);
  process.exit(1);
}

function summarizeEventRisk(data) {
  if (!data || typeof data !== "object") return String(data ?? "");
  const events = [...(data.events ?? [])].sort((a, b) =>
    `${a.date} ${a.time ?? ""}`.localeCompare(`${b.date} ${b.time ?? ""}`)
  );
  const lines = events.map((e) => {
    const stars = "!".repeat(e.importance ?? 1);
    return `- ${e.date} ${e.time ?? ""} [${stars}] [${e.category}] ${e.title} (${e.region ?? ""}) — ${e.source ?? ""}`;
  });
  return [
    `Event risk: ${data.count ?? events.length} event(s), ${data.highImportance ?? 0} high-importance, next ${data.days ?? "?"} day(s) from ${data.from ?? "?"}`,
    ...lines,
  ].join("\n");
}

const url = `${API_BASE}${ENDPOINTS["event-risk"].path}?days=${days}&minImportance=${minImportance}`;

if (probeOnly) {
  const res = await fetch(url);
  console.log(`Pre-flight: HTTP ${res.status}`);
  if (res.status === 402) {
    const terms = parsePaymentRequired(res.headers.get("payment-required"));
    const base = validateChallenge(terms, "event-risk");
    console.log("Payment terms VALIDATED (no payment attempted):");
    console.log(
      JSON.stringify(
        { network: base.network, asset: base.asset, payTo: base.payTo, amount: base.amount },
        null,
        2
      )
    );
  } else if (res.status === 200) {
    console.log("Resource is currently free (no payment needed).");
  } else {
    console.log(`Unexpected status ${res.status} — would not pay.`);
    process.exit(1);
  }
  process.exit(0);
}

const privateKey = process.env.AGENT_PRIVATE_KEY;
if (!privateKey) {
  console.error(
    "Missing AGENT_PRIVATE_KEY.\n" +
      "Set it to the 0x-prefixed key of a dedicated low-balance wallet holding a little USDC on Base.\n" +
      "Never use a main wallet."
  );
  process.exit(1);
}

const { payFetch, account } = createPaymentFetch({ privateKey, maxUsdPerCall: 0.05 });
console.log(`Paying as ${account.address} (Base, USDC)`);

const risk = await fetchPaid(payFetch, "event-risk", { query: { days, minImportance } });
console.log("\n--- Event risk ---\n");
console.log(summarizeEventRisk(risk.data));
let costUsd = risk.costUsd;
let settlements = [risk.settlement];
if (withCalendar) {
  const cal = await fetchPaid(payFetch, "calendar");
  console.log(`\n--- 90-day calendar ---\n${cal.data?.count ?? "?"} events (see data).`);
  costUsd += cal.costUsd;
  settlements.push(cal.settlement);
}
console.log("\n--- Settlement proof ---\n");
console.log(JSON.stringify(settlements.filter(Boolean), null, 2));
console.log(`\nCost: $${costUsd.toFixed(2)} USDC on Base.`);
const tx = risk.settlement?.transaction ?? risk.settlement?.txHash;
if (tx) console.log(`Tx hash: ${tx}`);
