// The three Blockchain IQ skills: one runner + one formatter each.
// Each runner makes exactly one paid call (plus a documented optional
// second call) and returns { summary, data, settlement, paid, costUsd }.
// Costs (from the live catalog, 2026-11-28): brief $0.01, event-risk $0.05,
// stablecoins $0.02. Optional add-ons: calendar $0.03, macro $0.05,
// stablecoin-events $0.02.

import { fetchPaid, ENDPOINTS } from "./biq-client.mjs";

/** Human-readable market brief (coins, 48h events, risk flags). */
export function summarizeBrief(data) {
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

/** Human-readable event-risk list, most important first. */
export function summarizeEventRisk(data) {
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

/** Human-readable stablecoin snapshot (supply, peg, controls). */
export function summarizeStablecoins(data) {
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

/**
 * Skill 1 — Market brief. One paid call: brief ($0.01).
 * Optional: macro ($0.05) when the user asks for macro context.
 */
export async function runMarketBrief(payFetch, { withMacro = false } = {}) {
  const brief = await fetchPaid(payFetch, "brief");
  let summary = summarizeBrief(brief.data);
  let costUsd = brief.costUsd;
  let extra = null;
  if (withMacro) {
    extra = await fetchPaid(payFetch, "macro");
    const indicators = (extra.data ?? [])
      .map((i) => `- ${i.label}: ${i.value}${i.unit ?? ""} (as of ${i.asOf}, prior ${i.priorValue})`)
      .join("\n");
    summary += `\n\nMacro context:\n${indicators}`;
    costUsd += extra.costUsd;
  }
  return {
    summary,
    data: brief.data,
    settlement: brief.settlement,
    paid: brief.paid,
    costUsd,
    extraSettlement: extra?.settlement ?? null,
  };
}

/**
 * Skill 2 — Event-risk radar. One paid call: event-risk ($0.05).
 * Optional: calendar ($0.03) for the 90-day view.
 */
export async function runEventRisk(
  payFetch,
  { days = 7, minImportance = 1, withCalendar = false } = {}
) {
  const risk = await fetchPaid(payFetch, "event-risk", {
    query: { days, minImportance },
  });
  let summary = summarizeEventRisk(risk.data);
  let costUsd = risk.costUsd;
  let extra = null;
  if (withCalendar) {
    extra = await fetchPaid(payFetch, "calendar");
    summary += `\n\n90-day calendar: ${extra.data?.count ?? "?"} events (see data).`;
    costUsd += extra.costUsd;
  }
  return {
    summary,
    data: risk.data,
    settlement: risk.settlement,
    paid: risk.paid,
    costUsd,
    extraSettlement: extra?.settlement ?? null,
  };
}

/**
 * Skill 3 — Stablecoin health watch. One paid call: stablecoins ($0.02).
 * Optional: stablecoin-events ($0.02) for recent Circle control events.
 */
export async function runStablecoinWatch(payFetch, { withEvents = false } = {}) {
  const snap = await fetchPaid(payFetch, "stablecoins");
  let summary = summarizeStablecoins(snap.data);
  let costUsd = snap.costUsd;
  let extra = null;
  if (withEvents) {
    extra = await fetchPaid(payFetch, "stablecoin-events");
    const events = Array.isArray(extra.data) ? extra.data : (extra.data?.data ?? []);
    const lines = (events ?? [])
      .slice(0, 10)
      .map((e) => `- ${e.time ?? e.date ?? ""} ${e.type ?? ""} ${e.subject ?? ""}`)
      .join("\n");
    summary += `\n\nRecent control events:\n${lines || "(none returned)"}`;
    costUsd += extra.costUsd;
  }
  return {
    summary,
    data: snap.data,
    settlement: snap.settlement,
    paid: snap.paid,
    costUsd,
    extraSettlement: extra?.settlement ?? null,
  };
}

export { ENDPOINTS };
