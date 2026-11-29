// Demo: run all three Blockchain IQ skills end to end (one paid call each).
// Total cost: $0.01 (brief) + $0.05 (event-risk) + $0.02 (stablecoins) = $0.08 USDC on Base.
// Usage:
//   AGENT_PRIVATE_KEY=0x... node examples/run-all.mjs
//   node examples/run-all.mjs --probe     (checks the payment terms, spends nothing)
// The wallet needs ~$0.10 USDC on Base. Settlement is gasless for the payer.
// Prints each skill's summary and the settlement transaction hashes.

import { createPaymentFetch } from "../src/biq-client.mjs";
import { runMarketBrief, runEventRisk, runStablecoinWatch } from "../src/skills.mjs";

const probeOnly = process.argv.includes("--probe");

if (probeOnly) {
  console.log("Probe mode: checking the payment terms for all three skills (no spending).");
  for (const [name, url] of [
    ["brief", "https://www.blockchainiq.co/api/x402/v1/brief"],
    ["event-risk", "https://www.blockchainiq.co/api/x402/v1/event-risk?days=7&minImportance=1"],
    ["stablecoins", "https://www.blockchainiq.co/api/x402/v1/stablecoins"],
  ]) {
    const res = await fetch(url);
    console.log(`- ${name}: HTTP ${res.status}`);
    if (res.status !== 200 && res.status !== 402) {
      console.error(`  Unexpected status for ${name} — aborting.`);
      process.exit(1);
    }
  }
  console.log("All three endpoints answer (200 free or 402 with payment terms).");
  process.exit(0);
}

const privateKey = process.env.AGENT_PRIVATE_KEY;
if (!privateKey) {
  console.error(
    "Missing AGENT_PRIVATE_KEY.\n" +
      "Set it to the 0x-prefixed key of a dedicated low-balance wallet holding ~$0.10 USDC on Base.\n" +
      "Never use a main wallet. See README.md for the funding plan."
  );
  process.exit(1);
}

const { payFetch, account } = createPaymentFetch({ privateKey, maxUsdPerCall: 0.05 });
console.log(`Paying as ${account.address} (Base, USDC)\n`);

const results = [];
let totalUsd = 0;

for (const [label, run] of [
  ["Market brief ($0.01)", () => runMarketBrief(payFetch)],
  ["Event risk ($0.05)", () => runEventRisk(payFetch, { days: 7, minImportance: 1 })],
  ["Stablecoin watch ($0.02)", () => runStablecoinWatch(payFetch)],
]) {
  try {
    const out = await run();
    console.log(`--- ${label} ---\n`);
    console.log(out.summary);
    console.log("");
    results.push({ label, settlement: out.settlement, paid: out.paid, costUsd: out.costUsd });
    totalUsd += out.costUsd;
  } catch (e) {
    console.error(`--- ${label} FAILED: ${e.message} ---\n`);
    results.push({ label, error: e.message });
  }
}

console.log("--- Settlement proof ---\n");
for (const r of results) {
  const tx = r.settlement?.transaction ?? r.settlement?.txHash ?? "(none — free this week or failed)";
  console.log(`- ${r.label}: paid=${r.paid ?? false}, cost=$${(r.costUsd ?? 0).toFixed(2)}, tx=${tx}`);
}
console.log(`\nTotal spent: $${totalUsd.toFixed(2)} USDC on Base.`);

const paidCount = results.filter((r) => r.paid).length;
if (paidCount === 0) {
  console.error("\nNo paid call completed — the demo did not pass.");
  process.exit(1);
}
console.log(`\n${paidCount}/3 paid call(s) completed.`);
