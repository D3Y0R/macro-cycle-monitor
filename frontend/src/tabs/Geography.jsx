import { useMemo, useState } from "react";
import { geoNaturalEarth1, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import isoCountries from "i18n-iso-countries";
import world from "world-atlas/countries-110m.json";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { DIV, INDICATORS, SEQ, UI, regionName } from "../config";
import { Card, ChartTooltip, Empty, Label, Note, Pill, Select } from "../components/ui";
import { fmt } from "../lib/data";
import { usePhone } from "../lib/media";

// Indicators available for every country (IMF). "diverging" = zero is meaningful.
const MAP_INDICATORS = [
  { id: "gdp_growth", diverging: true }, { id: "inflation" }, { id: "unemployment" },
  { id: "govt_debt" }, { id: "govt_balance", diverging: true }, { id: "current_account", diverging: true },
  { id: "private_debt_imf", label: "Private debt, % of GDP", source: "private_debt", unit: "% GDP" },
  { id: "household_debt" }, { id: "corporate_debt" },
  { id: "population", label: "Population (millions)", unit: "million" }, { id: "gdp_per_capita" },
  { id: "gdp_usd" }, { id: "world_gdp_share" },
];
const REGION_KEYS = ["world", "dm", "em", "eurozone", "us", "china", "japan", "uk", "em_asia", "em_latam", "em_emea"];

const W = 960, H = 470;
const projection = geoNaturalEarth1().fitSize([W, H], { type: "Sphere" });
const path = geoPath(projection);
const COUNTRIES = feature(world, world.objects.countries).features
  .filter((f) => f.properties.name !== "Antarctica")
  .map((f) => ({ ...f, iso3: isoCountries.numericToAlpha3(String(f.id).padStart(3, "0")), d: path(f) }));
// Country names from the map file: used when the data source sends no names (IMF SDMX fallback)
const ATLAS_NAMES = Object.fromEntries(COUNTRIES.filter((c) => c.iso3).map((c) => [c.iso3, c.properties.name]));
// ...and the browser's own list for countries too small to be on this map (St. Lucia, Malta, Singapore...)
const SMALL = new Intl.DisplayNames(["en"], { type: "region" });
const smallName = (iso3) => { const a2 = isoCountries.alpha3ToAlpha2(iso3); return a2 ? SMALL.of(a2) : iso3; };

function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
function mix(a, b, t) {
  const [r1, g1, b1] = hexToRgb(a), [r2, g2, b2] = hexToRgb(b);
  return `rgb(${Math.round(r1 + (r2 - r1) * t)},${Math.round(g1 + (g2 - g1) * t)},${Math.round(b1 + (b2 - b1) * t)})`;
}
function ramp(stops, t) {
  t = Math.max(0, Math.min(1, t));
  const x = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x));
  return mix(stops[i], stops[i + 1], x - i);
}
const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))];

export default function Geography({ geo, raw, usingMock, loading }) {
  const [mi, setMi] = useState("gdp_growth");
  const meta = MAP_INDICATORS.find((m) => m.id === mi);
  const ind = INDICATORS[meta.id] || {};
  const sourceKey = meta.source || meta.id;
  const label = meta.label || ind.label;
  const unit = meta.unit || ind.unit;
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear - 1);
  const [hover, setHover] = useState(null);
  const [picked, setPicked] = useState("USA");
  const phone = usePhone();

  const byCountry = useMemo(() => {
    const src = geo?.indicators?.[sourceKey] || {};
    const out = {};
    for (const [iso, s] of Object.entries(src)) out[iso] = Object.fromEntries(s.data.map((o) => [o.date, o.value]));
    return out;
  }, [geo, sourceKey]);
  const years = useMemo(() => {
    const ys = new Set();
    Object.values(byCountry).forEach((m) => Object.keys(m).forEach((y) => ys.add(+y)));
    return [...ys].sort();
  }, [byCountry]);
  const yr = years.length ? Math.min(Math.max(year, years[0]), years[years.length - 1]) : year;

  const values = useMemo(() => Object.fromEntries(Object.entries(byCountry)
    .filter(([, m]) => m[yr] != null).map(([iso, m]) => [iso, m[yr]])), [byCountry, yr]);
  const sorted = Object.values(values).sort((a, b) => a - b);
  // Colour scale capped at the 5th / 95th percentile so a few extreme countries don't wash out the rest
  const lo = quantile(sorted, 0.05), hi = quantile(sorted, 0.95);
  const colorOf = (v) => {
    if (v == null) return "url(#nodata)";
    if (meta.diverging) {
      const m = Math.max(Math.abs(lo || 0), Math.abs(hi || 0)) || 1;
      return v >= 0 ? mix(DIV.mid, DIV.pos, Math.min(1, v / m)) : mix(DIV.mid, DIV.neg, Math.min(1, -v / m));
    }
    return ramp(SEQ, hi === lo ? 0.5 : (v - lo) / (hi - lo));
  };

  if (usingMock) return <Empty>The world map uses live IMF data for ~190 countries. Click REFRESH DATA to load it.</Empty>;
  if (loading || !geo) return <Empty>Loading country data…</Empty>;

  const names = { ...Object.fromEntries(Object.keys(byCountry).map((iso) => [iso, smallName(iso)])), ...ATLAS_NAMES, ...(geo.names || {}) };
  const ranked = Object.entries(values).sort((a, b) => b[1] - a[1]);
  const pickedSeries = Object.entries(byCountry[picked] || {}).map(([date, v]) => ({ date, [picked]: v }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const hv = hover && values[hover.iso];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Card>
        <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
          <Select value={mi} onChange={setMi} options={MAP_INDICATORS.map((m) => ({ value: m.id, label: m.label || INDICATORS[m.id]?.label }))} />
          <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 260 }}>
            <span style={{ fontSize: 11, color: UI.text3, fontFamily: UI.mono }}>{years[0]}</span>
            <input type="range" min={years[0] || 2000} max={years[years.length - 1] || thisYear} value={yr}
              onChange={(e) => setYear(+e.target.value)} style={{ flex: 1, accentColor: UI.accent }} aria-label="Year" />
            <span style={{ fontSize: 18, color: UI.text, fontFamily: UI.mono, fontWeight: 700, minWidth: 50 }}>{yr}</span>
          </div>
          {yr >= thisYear && <span style={{ fontSize: 11, color: "#fb923c" }}>{thisYear}: IMF estimate</span>}
        </div>
        <div style={{ fontSize: 12, color: UI.text2, marginBottom: 6 }}>{ind.def || label}</div>

        <div style={{ position: "relative", margin: phone ? "0 -10px" : 0 }}>
          <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }}
            role="img" aria-label={`World map of ${label}, ${yr}`} onMouseLeave={() => setHover(null)}>
            <defs>
              <pattern id="nodata" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" fill="#0b1220" /><line x1="0" y1="0" x2="0" y2="6" stroke="#334155" strokeWidth="1.5" />
              </pattern>
            </defs>
            <path d={path({ type: "Sphere" })} fill={UI.bg} stroke={UI.border} />
            {COUNTRIES.map((c) => {
              const v = values[c.iso3];
              const isPicked = c.iso3 === picked;
              return (
                <path key={c.id + c.properties.name} d={c.d} fill={colorOf(v)}
                  stroke={isPicked ? "#f8fafc" : UI.card} strokeWidth={isPicked ? 1.6 : 0.5}
                  style={{ cursor: v != null ? "pointer" : "default" }}
                  onMouseMove={(e) => {
                    const box = e.currentTarget.ownerSVGElement.getBoundingClientRect();
                    setHover({ iso: c.iso3, name: names[c.iso3] || c.properties.name, y: e.clientY - box.top,
                      x: Math.max(0, Math.min(e.clientX - box.left + 14, box.width - 170)) }); // never past the right edge
                  }}
                  onClick={() => v != null && setPicked(c.iso3)} />
              );
            })}
          </svg>
          {hover && (
            <div style={{ position: "absolute", left: hover.x, top: hover.y + 10, maxWidth: 170, pointerEvents: "none",
              background: UI.card, border: `1px solid ${UI.border}`, borderRadius: 8, padding: "8px 12px", fontSize: 12 }}>
              <div style={{ color: UI.text, fontWeight: 600 }}>{hover.name}</div>
              <div style={{ color: UI.text2, fontFamily: UI.mono }}>{hv != null ? `${fmt(hv, 1)} ${unit}` : "no data"}</div>
            </div>
          )}
        </div>

        {ranked.length === 0 && (
          <Note color="#fb923c">No country data for this indicator{years.length ? ` in ${yr}` : ""}.
            {["household_debt", "corporate_debt", "private_debt"].includes(sourceKey) &&
              " Household, corporate and private debt come only from the IMF DataMapper, which blocked the last refresh (the rest of the IMF data came through the IMF's SDMX API instead)."}</Note>
        )}
        {/* legend */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8, fontSize: 11, color: UI.text3, flexWrap: "wrap" }}>
          <span>{fmt(meta.diverging ? -Math.max(Math.abs(lo), Math.abs(hi)) : lo, 1)}</span>
          <div style={{ width: phone ? 130 : 220, height: 10, borderRadius: 3, background: meta.diverging
            ? `linear-gradient(90deg, ${DIV.neg}, ${DIV.mid}, ${DIV.pos})` : `linear-gradient(90deg, ${SEQ.join(",")})` }} />
          <span>{fmt(meta.diverging ? Math.max(Math.abs(lo), Math.abs(hi)) : hi, 1)} {unit}</span>
          <span style={{ display: "flex", alignItems: "center", gap: 4, marginLeft: phone ? 0 : 12 }}>
            <svg width="14" height="10"><rect width="14" height="10" rx="2" fill="url(#nodata)" stroke="#334155" /></svg>no data</span>
          <span style={{ color: UI.text4 }}>{phone ? "Colours capped at the 5th-95th percentile. Tap a country for its history."
            : "· colours capped at the 5th-95th percentile · click a country for its history"}</span>
        </div>
      </Card>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(300px, 100%), 1fr))", gap: 16 }}>
        <Card>
          <Label>{names[picked] || picked} · {label}</Label>
          {phone && <Select value={picked} onChange={setPicked} style={{ width: "100%", marginBottom: 8 }}
            options={Object.keys(byCountry).map((iso) => ({ value: iso, label: names[iso] || iso })).sort((a, b) => a.label.localeCompare(b.label))} />}
          {pickedSeries.length ? (
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={pickedSeries} margin={{ top: 8, right: 14, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={UI.grid} vertical={false} />
                <XAxis dataKey="date" tick={{ fill: UI.text4, fontSize: 10 }} tickLine={false} minTickGap={24} />
                <YAxis tick={{ fill: UI.text4, fontSize: 10 }} width={48} tickLine={false} axisLine={false} />
                <Tooltip content={<ChartTooltip unit={unit} nameOf={() => names[picked] || picked} />} />
                <Line dataKey={picked} stroke="#338ced" strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          ) : <Note>No data for this country.</Note>}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginTop: 8 }}>
            {["gdp_growth", "inflation", "govt_debt", "current_account", "population", "gdp_per_capita"].map((k) => {
              const s = geo.indicators?.[k]?.[picked]?.data;
              const v = s?.find((o) => +o.date <= yr);
              return (
                <div key={k} style={{ fontSize: 11, color: UI.text3 }}>{INDICATORS[k].label}
                  <div style={{ color: UI.text, fontFamily: UI.mono, fontSize: 13 }}>{v ? `${fmt(v.value, 1)} ${INDICATORS[k].unit}` : "—"}
                    <span style={{ color: UI.text4, fontSize: 10 }}> {v?.date}</span></div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card>
          <Label>Ranking {yr} · {ranked.length} countries</Label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            {[["Highest", ranked.slice(0, 10)], ["Lowest", ranked.slice(-10).reverse()]].map(([t, list]) => (
              <div key={t}>
                <div style={{ fontSize: 11, color: UI.text3, marginBottom: 6 }}>{t}</div>
                {list.map(([iso, v]) => (
                  <div key={iso} onClick={() => setPicked(iso)} style={{ display: "flex", justifyContent: "space-between",
                    fontSize: 12, padding: "3px 0", cursor: "pointer", color: iso === picked ? UI.accent : "#cbd5e1" }}>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{names[iso] || iso}</span>
                    <span style={{ fontFamily: UI.mono, color: UI.text }}>{fmt(v, 1)}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <Label>Regional aggregates {yr} (IMF groups)</Label>
          {REGION_KEYS.map((r) => {
            const s = raw?.imf?.[r]?.[sourceKey]?.data;
            const v = s?.find((o) => +o.date === yr);
            return (
              <div key={r} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, padding: "4px 0",
                borderBottom: `1px solid ${UI.bg}` }}>
                <span style={{ color: "#cbd5e1" }}>{regionName(r)}</span>
                <span style={{ fontFamily: UI.mono, color: v ? UI.text : UI.text4 }}>{v ? `${fmt(v.value, 1)} ${unit}` : "not published"}</span>
              </div>
            );
          })}
        </Card>
      </div>
    </div>
  );
}
