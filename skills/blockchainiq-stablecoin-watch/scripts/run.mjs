// Standalone runner for the blockchainiq-stablecoin-watch Bankr skill.
// Self-contained: uses only the vendored client in this directory.
// Usage (from this skill's directory):
//   AGENT_PRIVATE_KEY=0x... node scripts/run.mjs [--with-events]
//   node scripts/run.mjs --probe     (checks the payment terms, spends nothing)
// Cost: $0.02 USDC on Base per snapshot (+ $0.02 with --with-events).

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
const withEvents = args.has("--with-events");

function summarizeStablecoins(data) {
  const rows = Array.isArray(data) ? data : (data?.data ?? []);
  if (!Array.isArray(rows) || rows.length === 0) return String(data ?? "");
  const lines = rows.map((r) => {
    const ch = r.supplyChange ?? {};
    return (
      `- ${r.token} on ${r.chain}: supply ${r.totalSupply} ` +
      `(7d ${ch.d7 ?? "?"}), paused=${r.paused}, blacklist=${r.blacklist?.current ?? "?"}` +
      ` (adds 30d: ${r.blacklist?.adds30d ?? "?"}), mints 7d: ${r.mints7d ?? "?"}, burns 7d: ${r.burns7d ?? "?"}`
    );
  });
  const warnings = rows
    .filter((r) => r.paused)
    .map((r) => `WARNING: ${r.token} on ${r.chain} is PAUSED.`);
  return [`Stablecoins as of ${rows[0]?.asOfDay ?? "unknown"}:`, ...lines, ...warnings].join("\n");
}

const url = `${API_BASE}${ENDPOINTS.stablecoins.path}`;

if (probeOnly) {
  const res = await fetch(url);
  console.log(`Pre-flight: HTTP ${res.status}`);
  if (res.status === 402) {
    const terms = parsePaymentRequired(res.headers.get("payment-required"));
    const base = validateChallenge(terms, "stablecoins");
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

const snap = await fetchPaid(payFetch, "stablecoins");
console.log("\n--- Stablecoin watch ---\n");
console.log(summarizeStablecoins(snap.data));
let costUsd = snap.costUsd;
let settlements = [snap.settlement];
if (withEvents) {
  const ev = await fetchPaid(payFetch, "stablecoin-events");
  const events = Array.isArray(ev.data) ? ev.data : (ev.data?.data ?? []);
  const lines = (events ?? [])
    .slice(0, 10)
    .map((e) => `- ${e.time ?? e.date ?? ""} ${e.type ?? ""} ${e.subject ?? ""}`)
    .join("\n");
  console.log(`\n--- Recent control events ---\n${lines || "(none returned)"}`);
  costUsd += ev.costUsd;
  settlements.push(ev.settlement);
}
console.log("\n--- Settlement proof ---\n");
console.log(JSON.stringify(settlements.filter(Boolean), null, 2));
console.log(`\nCost: $${costUsd.toFixed(2)} USDC on Base.`);
const tx = snap.settlement?.transaction ?? snap.settlement?.txHash;
if (tx) console.log(`Tx hash: ${tx}`);
