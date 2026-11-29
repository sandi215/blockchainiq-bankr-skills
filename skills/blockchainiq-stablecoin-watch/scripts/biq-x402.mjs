// Shared x402 payment client for the Blockchain IQ API (Base, USDC).
// This is the canonical copy. Each Bankr skill vendors a byte-identical copy
// at skills/<skill>/scripts/biq-x402.mjs so a skill installed on its own from
// GitHub still works (Bankr fetches only the skill's own directory).
// A test enforces that the vendored copies stay identical to this file.
//
// Payment model: no account, no API key — a wallet holding a little USDC on
// Base is the only credential. Settlement is gasless for the payer (the
// facilitator submits an EIP-3009 transferWithAuthorization on-chain).
//
// Safety: before any signature exists, fetchPaid() does a plain (free)
// pre-flight request, parses the 402 PAYMENT-REQUIRED challenge and validates
// it against the documented terms — network, asset, pay-to address and exact
// amount. Anything unexpected refuses to pay. This follows the x402
// best practice of validating the SERVER's challenge, not a number the
// caller passed in.
//
// Docs: https://www.blockchainiq.co/api/x402/v1 (catalog)
// Prices below are read from that catalog, 2026-11-28.

import { privateKeyToAccount } from "viem/accounts";
import {
  wrapFetchWithPayment,
  x402Client,
  decodePaymentResponseHeader,
} from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm/exact/client";

export const API_BASE = "https://www.blockchainiq.co";

// Expected payment terms. The ONLY network, asset and recipient this client
// will ever pay. Compared case-insensitively (EVM addresses).
export const EXPECTED_NETWORK = "eip155:8453"; // Base
export const EXPECTED_ASSET = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"; // USDC on Base
export const EXPECTED_PAY_TO = "0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e"; // Blockchain IQ

// amount = atomic units of 6-decimal USDC (10000 = $0.01).
export const ENDPOINTS = {
  brief: {
    path: "/api/x402/v1/brief",
    priceUsd: 0.01,
    amount: "10000",
    label: "Market brief",
  },
  "event-risk": {
    path: "/api/x402/v1/event-risk",
    priceUsd: 0.05,
    amount: "50000",
    label: "Event risk",
  },
  calendar: {
    path: "/api/x402/v1/calendar",
    priceUsd: 0.03,
    amount: "30000",
    label: "Economic and crypto calendar",
  },
  macro: {
    path: "/api/x402/v1/macro",
    priceUsd: 0.05,
    amount: "50000",
    label: "US macro indicators",
  },
  stablecoins: {
    path: "/api/x402/v1/stablecoins",
    priceUsd: 0.02,
    amount: "20000",
    label: "Circle USDC and EURC snapshot",
  },
  "stablecoin-events": {
    path: "/api/x402/v1/stablecoins/events",
    priceUsd: 0.02,
    amount: "20000",
    label: "Circle USDC and EURC control events",
  },
};

export const CATALOG_URL = `${API_BASE}/api/x402/v1`;
export const SAMPLE_URL = `${API_BASE}/api/x402/v1/sample`;

/**
 * Build a payment-enabled fetch bound to one wallet.
 * @param {string} privateKey - 0x-prefixed key of a wallet holding a little USDC on Base.
 * @param {number} maxUsdPerCall - spend control: refuse any single payment above this (USD).
 * @returns {{ payFetch: typeof fetch, account: import("viem").Account }}
 */
export function createPaymentFetch({ privateKey, maxUsdPerCall = 0.05 } = {}) {
  if (!privateKey) {
    throw new Error(
      "AGENT_PRIVATE_KEY is required: a wallet holding a little USDC on Base. " +
        "See README.md — never commit a real key; use a dedicated low-balance wallet."
    );
  }
  const account = privateKeyToAccount(privateKey);
  const client = x402Client.fromConfig({
    schemes: [{ network: "eip155:*", client: new ExactEvmScheme(account) }],
    spendControls: { maxAmountPerPayment: maxUsdPerCall },
  });
  return { payFetch: wrapFetchWithPayment(fetch, client), account };
}

/** Decode the PAYMENT-RESPONSE header into { payer, network, txHash/transaction, ... } or null. */
export function decodeSettlement(res) {
  const raw = res.headers.get("payment-response");
  return raw ? decodePaymentResponseHeader(raw) : null;
}

/** Parse a base64 PAYMENT-REQUIRED header into its terms object. Throws on garbage. */
export function parsePaymentRequired(raw) {
  if (!raw) throw new Error("402 response carries no PAYMENT-REQUIRED header.");
  try {
    return JSON.parse(Buffer.from(raw, "base64").toString("utf8"));
  } catch {
    throw new Error("PAYMENT-REQUIRED header is not valid base64 JSON.");
  }
}

/**
 * Validate a 402 challenge against the documented terms for one endpoint.
 * Fail-closed: any mismatch throws and NO payment is attempted.
 * @returns the matching Base accept entry.
 */
export function validateChallenge(terms, endpointId) {
  const ep = ENDPOINTS[endpointId];
  if (!ep) throw new Error(`Unknown Blockchain IQ endpoint: ${endpointId}`);
  const accepts = terms?.accepts ?? [];
  const base = accepts.find((a) => a.network === EXPECTED_NETWORK);
  if (!base) {
    throw new Error(
      `${ep.label}: payment challenge offers no ${EXPECTED_NETWORK} terms — refusing to pay.`
    );
  }
  if ((base.asset ?? "").toLowerCase() !== EXPECTED_ASSET.toLowerCase()) {
    throw new Error(
      `${ep.label}: challenge asks for asset ${base.asset}, expected USDC ${EXPECTED_ASSET} — refusing to pay.`
    );
  }
  if ((base.payTo ?? "").toLowerCase() !== EXPECTED_PAY_TO.toLowerCase()) {
    throw new Error(
      `${ep.label}: challenge asks to pay ${base.payTo}, expected Blockchain IQ ${EXPECTED_PAY_TO} — refusing to pay.`
    );
  }
  if (String(base.amount) !== String(ep.amount)) {
    throw new Error(
      `${ep.label}: challenge asks for amount ${base.amount}, documented price is ${ep.amount} ($${ep.priceUsd}) — refusing to pay.`
    );
  }
  return base;
}

function queryString(query) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}

/**
 * Make one paid call to a Blockchain IQ endpoint, with pre-flight validation.
 *
 * 1. Plain fetch first (free): a 200 means the resource is currently free
 *    (e.g. a promo) — return the data with no payment and no settlement.
 *    A 503 means stale data — the catalog says you are not charged, so no
 *    payment is attempted. Anything other than 200/402/503 aborts.
 * 2. On 402, validate the challenge (network, asset, pay-to, exact amount).
 * 3. Only then pay via the wrapped fetch (EIP-3009, gasless for the payer)
 *    and retry; decode the PAYMENT-RESPONSE settlement proof.
 *
 * @param {typeof fetch} payFetch - from createPaymentFetch().
 * @param {string} endpointId - key of ENDPOINTS.
 * @param {{ query?: Record<string, string|number> }} opts
 * @returns {{ status, data, settlement, paid: boolean, costUsd: number }}
 */
export async function fetchPaid(payFetch, endpointId, { query = {} } = {}) {
  const ep = ENDPOINTS[endpointId];
  if (!ep) throw new Error(`Unknown Blockchain IQ endpoint: ${endpointId}`);
  const url = `${API_BASE}${ep.path}${queryString(query)}`;

  const probe = await fetch(url);
  if (probe.status === 200) {
    const body = await probe.json();
    return {
      status: 200,
      data: body.data ?? body,
      settlement: null,
      paid: false,
      costUsd: 0,
      note: "Resource answered without payment (free at this time) — nothing charged.",
    };
  }
  if (probe.status === 503) {
    throw new Error(
      `${ep.label}: HTTP 503 — data stale or unavailable (per the catalog you are not charged). No payment attempted.`
    );
  }
  if (probe.status !== 402) {
    throw new Error(
      `${ep.label}: unexpected HTTP ${probe.status} on pre-flight. No payment attempted.`
    );
  }
  const terms = parsePaymentRequired(probe.headers.get("payment-required"));
  validateChallenge(terms, endpointId);

  const res = await payFetch(url);
  if (!res.ok) {
    throw new Error(
      `${ep.label}: paid call failed with HTTP ${res.status}. The payment may have settled — check the wallet before retrying.`
    );
  }
  const body = await res.json();
  return {
    status: res.status,
    data: body.data ?? body,
    settlement: decodeSettlement(res),
    paid: true,
    costUsd: ep.priceUsd,
  };
}
