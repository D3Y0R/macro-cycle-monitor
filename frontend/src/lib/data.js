import { useCallback, useState } from "react";
import { INDICATORS, SERIES } from "../config";

/** The real series for one indicator + region from the backend payloads, or [] (newest first). */
export function realSeries(raw, indicatorId, region) {
  const ind = INDICATORS[indicatorId];
  if (!raw || !ind) return [];
  const key = ind.key || indicatorId;
  const pick = (node) => (node && Array.isArray(node.data) ? node.data : []);
  switch (ind.source) {
    case "wb":       return pick(raw.wb?.[region]?.[key]);
    case "imf":      return pick(raw.imf?.[region]?.[key]);
    case "bis":      return pick(raw.bis?.[region]?.[key]);
    case "oecd_cli": return pick(raw.oecd?.cli?.[region]?.[key]);
    case "oecd_mkt": return pick(raw.oecd?.markets?.[region]?.[key]);
    case "fred":     return region === "us" ? pick(raw.fred?.[key]) : [];
    default:         return [];
  }
}

/** Normalise a date to the indicator's frequency so different sources line up on one axis. */
export function dateKey(date, freq) {
  const d = String(date);
  if (freq === "A") return d.slice(0, 4);
  if (freq === "M") return d.slice(0, 7);
  return d; // Q ("2026-Q2"), W and D keep full dates
}

/** Merge several region series into chart rows [{date, us: 1.2, eurozone: 0.8}, ...], oldest first. */
export function mergeSeries(seriesByRegion, freq, scale = 1) {
  const byDate = {};
  for (const [region, data] of Object.entries(seriesByRegion)) {
    for (const { date, value } of data) {
      const k = dateKey(date, freq);
      (byDate[k] ||= { date: k })[region] = value * scale;
    }
  }
  return Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date));
}

export function latest(node) {
  const d = node && Array.isArray(node.data) ? node.data : Array.isArray(node) ? node : [];
  return d.length ? d[0] : null;
}

/** Find the value about `days` days before the newest point of a daily series. */
export function valueDaysAgo(data, days) {
  if (!data?.length) return null;
  const target = new Date(data[0].date);
  target.setDate(target.getDate() - days);
  const t = target.toISOString().slice(0, 10);
  return data.find((o) => o.date <= t) || null;
}

export function fmt(v, digits = 1) {
  if (v == null || Number.isNaN(v)) return "—";
  const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toFixed(1) + "m";
  if (a >= 1e4) return Math.round(v).toLocaleString("en-US");
  return Number(v).toFixed(digits);
}

export function signed(v, digits = 1) {
  if (v == null) return "—";
  return (v > 0 ? "+" : "") + Number(v).toFixed(digits);
}

export const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);

/**
 * Colour slots that FOLLOW THE ENTITY: a region keeps its colour while it stays selected;
 * removing one never repaints the others; a newly added region takes the first free slot.
 * Max 8 at once (the palette is never cycled).
 */
export function useSlots(initial) {
  const [slots, setSlots] = useState(() => Object.fromEntries(initial.map((r, i) => [r, i])));
  const toggle = useCallback((key) => {
    setSlots((prev) => {
      if (key in prev) {
        if (Object.keys(prev).length === 1) return prev;
        const { [key]: _, ...rest } = prev;
        return rest;
      }
      const used = new Set(Object.values(prev));
      const free = SERIES.findIndex((_, i) => !used.has(i));
      return free === -1 ? prev : { ...prev, [key]: free };
    });
  }, []);
  const selected = Object.keys(slots).sort((a, b) => slots[a] - slots[b]);
  return { selected, color: (k) => SERIES[slots[k]], toggle, full: selected.length >= SERIES.length };
}
