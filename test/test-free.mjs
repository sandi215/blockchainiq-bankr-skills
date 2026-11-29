// Free-endpoint tests — live, no payment, no wallet needed.
// 1. The free catalogue returns HTTP 200 and lists the three skill endpoints
//    at their documented prices.
// 2. Each paid endpoint without payment returns HTTP 402 with a
//    PAYMENT-REQUIRED header naming the documented Base terms (network,
//    amount, USDC asset, pay-to address).
// 3. The sample endpoint is free but may 503 when its figures are stale
//    (a documented stale-data response, not a failure).
// Run: node test/test-free.mjs

import { CATALOG_URL, SAMPLE_URL, API_BASE, ENDPOINTS } from "../src/index.mjs";

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
};

// 1. Free catalogue
const catalogRes = await fetch(CATALOG_URL);
check("catalogue is free (HTTP 200)", catalogRes.status === 200, `got ${catalogRes.status}`);
if (catalogRes.ok) {
  const catalog = await catalogRes.json();
  for (const id of ["brief", "event-risk", "stablecoins"]) {
    const r = (catalog.data ?? []).find((x) => x.id === id);
    check(
      `catalogue lists ${id} at $${ENDPOINTS[id].priceUsd}`,
      r?.price === `$${ENDPOINTS[id].priceUsd}`,
      `got ${r?.price}`
    );
  }
}

// 2. Paid endpoints without payment -> 402 with correct Base terms
for (const id of ["brief", "event-risk", "stablecoins"]) {
  const url = `${API_BASE}${ENDPOINTS[id].path}`;
  const res = await fetch(id === "event-risk" ? `${url}?days=7&minImportance=1` : url);
  check(`${id} without payment is HTTP 402`, res.status === 402, `got ${res.status}`);
  const raw = res.headers.get("payment-required");
  check(`${id} 402 carries a PAYMENT-REQUIRED header`, Boolean(raw));
  if (raw) {
    const terms = JSON.parse(Buffer.from(raw, "base64").toString("utf8"));
    const base = (terms.accepts ?? []).find((a) => a.network === "eip155:8453");
    check(`${id} x402 version is 2`, terms.x402Version === 2, `got ${terms.x402Version}`);
    check(
      `${id} Base terms: amount ${ENDPOINTS[id].amount}`,
      base?.amount === ENDPOINTS[id].amount,
      `got ${base?.amount}`
    );
    check(
      `${id} Base terms: USDC asset`,
      base?.asset === "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      `got ${base?.asset}`
    );
    check(
      `${id} Base terms: pay-to matches docs`,
      base?.payTo === "0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e",
      `got ${base?.payTo}`
    );
  }
}

// 3. Sample endpoint (free; 503 is a documented stale-data response, not a failure)
const sampleRes = await fetch(SAMPLE_URL);
check(
  "sample endpoint answers (200 live data or documented 503 stale)",
  sampleRes.status === 200 || sampleRes.status === 503,
  `got ${sampleRes.status}`
);

console.log(failures === 0 ? "\nAll free-endpoint checks passed." : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
