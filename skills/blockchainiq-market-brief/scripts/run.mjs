// Standalone runner for the blockchainiq-market-brief Bankr skill.
// Self-contained: uses only the vendored client in this directory.
// Usage (from this skill's directory):
//   AGENT_PRIVATE_KEY=0x... node scripts/run.mjs [--with-macro]
//   node scripts/run.mjs --probe     (checks the payment terms, spends nothing)
// Cost: $0.01 USDC on Base per brief (+ $0.05 with --with-macro).

import {
  createPaymentFetch,
  fetchPaid,
  parsePaymentRequired,
  validateChallenge,
  API_BASE,
  ENDPOINTS,
} from "./biq-x402.mjs";

const args = new Set(process.argv.slice(2));
const probeOnly = args.has("--probe");
const withMacro = args.has("--with-macro");

function summarizeBrief(data) {
  if (!data || typeof data !== "object") return String(data ?? "");
  const coins = (data.coins ?? [])
    .map(
      (c) =>
        `${(c.symbol ?? c.coinId ?? "?").toUpperCase()}: $${c.price} ` +
        `(24h ${c.change24h}%, 7d ${c.change7d}%, 30d ${c.change30d}%)`
    )
    .join("\n");
  const events = (data.events ?? [])
    .map((e) => `- ${e.date} ${e.time ?? ""} [${e.category}] ${e.title}`)
    .join("\n");
  const flags = (data.flags ?? []).join("\n");
  return [
    `Market brief as of ${data.asOf ?? "unknown"}`,
    coins,
    events ? `Upcoming events (48h):\n${events}` : "",
    flags ? `Risk flags:\n${flags}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

const url = `${API_BASE}${ENDPOINTS.brief.path}`;

if (probeOnly) {
  const res = await fetch(url);
  console.log(`Pre-flight: HTTP ${res.status}`);
  if (res.status === 402) {
    const terms = parsePaymentRequired(res.headers.get("payment-required"));
    const base = validateChallenge(terms, "brief");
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

const brief = await fetchPaid(payFetch, "brief");
console.log("\n--- Market brief ---\n");
console.log(summarizeBrief(brief.data));
let costUsd = brief.costUsd;
let settlements = [brief.settlement];
if (withMacro) {
  const macro = await fetchPaid(payFetch, "macro");
  const indicators = (macro.data ?? [])
    .map((i) => `- ${i.label}: ${i.value}${i.unit ?? ""} (as of ${i.asOf}, prior ${i.priorValue})`)
    .join("\n");
  console.log(`\n--- Macro context ---\n${indicators}`);
  costUsd += macro.costUsd;
  settlements.push(macro.settlement);
}
console.log("\n--- Settlement proof ---\n");
console.log(JSON.stringify(settlements.filter(Boolean), null, 2));
console.log(`\nCost: $${costUsd.toFixed(2)} USDC on Base.`);
const tx = brief.settlement?.transaction ?? brief.settlement?.txHash;
if (tx) console.log(`Tx hash: ${tx}`);
