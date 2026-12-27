import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { INDICATORS, INDICATOR_GROUPS, REGIONS, SERIES, UI, regionName } from "../config";
import { Card, ChartTooltip, DataTable, Label, Note, Pill } from "../components/ui";
import { fmt, mergeSeries, realSeries, signed, useSlots } from "../lib/data";
import { usePhone } from "../lib/media";
import { mockSeries } from "../lib/mock";

const WINDOWS = { "5Y": 5, "10Y": 10, "20Y": 20, All: 100 };

export default function Indicators({ raw, usingMock }) {
  const [group, setGroup] = useState("Growth & activity");
  const [indicatorId, setIndicatorId] = useState("gdp_growth");
  const [span, setSpan] = useState("20Y");
  const [showTable, setShowTable] = useState(false);
  const slots = useSlots(["us", "eurozone", "china", "japan", "uk"]);
  const phone = usePhone();
  const ind = INDICATORS[indicatorId];
  const scale = ind.scale || 1;

  const { rows, missing } = useMemo(() => {
    const byRegion = {}, missing = [];
    for (const r of slots.selected) {
      const s = usingMock ? mockSeries(r, indicatorId) : realSeries(raw, indicatorId, r);
      if (s.length) byRegion[r] = s; else missing.push(r);
    }
    const cutoff = String(new Date().getFullYear() - WINDOWS[span]);
    return { rows: mergeSeries(byRegion, usingMock ? "A" : ind.freq, scale).filter((d) => d.date >= cutoff), missing };
  }, [raw, usingMock, indicatorId, slots.selected.join(), span]);

  const plotted = slots.selected.filter((r) => !missing.includes(r));
  const latestCards = plotted.map((r) => {
    const pts = rows.filter((d) => d[r] != null);
    const last = pts[pts.length - 1], prev = pts[pts.length - 2];
    return { r, last, change: last && prev ? last[r] - prev[r] : null };
  });
  const usOnly = ind.source === "fred";
  const isIndex = ind.unit === "index";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Card style={{ display: "grid", gridTemplateColumns: phone ? "minmax(0, 1fr)" : "minmax(280px, 1fr) 230px", gap: phone ? 16 : 24 }}>
        <div>
          <Label>Category</Label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 14 }}>
            {INDICATOR_GROUPS.map((g) => <Pill key={g} active={g === group} onClick={() => setGroup(g)}>{g}</Pill>)}
          </div>
          <Label>Indicator</Label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {Object.entries(INDICATORS).filter(([, i]) => i.group === group).map(([id, i]) => (
              <Pill key={id} active={id === indicatorId} onClick={() => setIndicatorId(id)}
                title={i.def}>{i.label}{i.source === "fred" ? " ·US" : ""}</Pill>
            ))}
          </div>
          <div style={{ marginTop: 16, padding: 12, background: UI.bg, borderRadius: 8, border: `1px solid ${UI.border}` }}>
            <div style={{ fontSize: 12, color: UI.text, lineHeight: 1.6 }}><b>What it is:</b> {ind.def}</div>
            <div style={{ fontSize: 12, color: UI.text2, lineHeight: 1.6, marginTop: 4 }}><b>Why it matters:</b> {ind.why}</div>
          </div>
        </div>
        <div>
          <Label>Regions (max {SERIES.length})</Label>
          <div style={{ display: "flex", flexDirection: phone ? "row" : "column", flexWrap: phone ? "wrap" : "nowrap", gap: phone ? 6 : 4 }}>
            {Object.keys(REGIONS).map((r) => {
              const on = slots.selected.includes(r);
              return <Pill key={r} active={on} color={on ? slots.color(r) : null} onClick={() => slots.toggle(r)}
                title={!on && slots.full ? "Remove a region first (max 8 lines)" : ""}>{regionName(r)}</Pill>;
            })}
          </div>
        </div>
      </Card>

      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: "#f1f5f9" }}>{ind.label}{ind.abbr ? ` (${ind.abbr})` : ""}</div>
            <div style={{ fontSize: 10, color: UI.text4, fontFamily: UI.mono, marginTop: 4 }}>
              {ind.unit} · {{ A: "annual", Q: "quarterly", M: "monthly", W: "weekly", D: "daily" }[ind.freq]} ·{" "}
              {usingMock ? <span style={{ color: "#fb923c" }}>DEMO DATA</span> : <span style={{ color: "#22c55e" }}>LIVE DATA</span>}
              {!usingMock && missing.length > 0 && (
                <span style={{ color: "#fb923c" }}> · not published for: {missing.map((r) => REGIONS[r].label).join(", ")}
                  {usOnly && " (US-only series)"}</span>)}
            </div>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {Object.keys(WINDOWS).map((w) => <Pill key={w} active={w === span} onClick={() => setSpan(w)}>{w}</Pill>)}
            <Pill active={showTable} onClick={() => setShowTable(!showTable)}>Table</Pill>
          </div>
        </div>

        {rows.length === 0 ? <Note>No data for the selected regions.</Note> : showTable ? (
          <div style={{ marginTop: 12 }}>
            <DataTable rows={rows} columns={[{ key: "date", label: "Date" },
              ...plotted.map((r) => ({ key: r, label: REGIONS[r].label }))]} />
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={phone ? 280 : 340}>
            <LineChart data={rows} margin={{ top: 16, right: 22, bottom: 4, left: phone ? -12 : 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={UI.grid} vertical={false} />
              <XAxis dataKey="date" tick={{ fill: UI.text4, fontSize: 11 }} tickLine={false} minTickGap={28} />
              <YAxis tick={{ fill: UI.text4, fontSize: 11 }} tickLine={false} axisLine={false} width={56}
                tickFormatter={(v) => fmt(v, Math.abs(v) < 10 ? 1 : 0)}
                domain={isIndex ? ["auto", "auto"] : [(m) => Math.min(0, Math.floor(m)), "auto"]} />
              {isIndex && ind.source === "oecd_cli" && <ReferenceLine y={100} stroke={UI.text4} strokeDasharray="4 3" />}
              {!isIndex && <ReferenceLine y={0} stroke={UI.text4} />}
              <Tooltip content={<ChartTooltip unit={ind.unit} />} />
              {plotted.map((r) => (
                <Line key={r} type="monotone" dataKey={r} stroke={slots.color(r)} strokeWidth={2} dot={false}
                  connectNulls activeDot={{ r: 4, strokeWidth: 2, stroke: UI.card }} isAnimationActive={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        )}
        {/* legend: identity never by colour alone */}
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 6 }}>
          {plotted.map((r) => (
            <span key={r} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: UI.text2 }}>
              <span style={{ width: 14, height: 3, borderRadius: 2, background: slots.color(r) }} />{regionName(r)}
            </span>))}
        </div>
      </Card>

      <Card>
        <Label>Latest values · {ind.label}</Label>
        <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(${phone ? 140 : 170}px, 1fr))`, gap: phone ? 8 : 10 }}>
          {latestCards.map(({ r, last, change }) => {
            const better = change == null || !ind.good ? null : (change > 0) === (ind.good === "up");
            return (
              <div key={r} style={{ background: UI.bg, borderRadius: 8, padding: "12px 14px", borderLeft: `3px solid ${slots.color(r)}` }}>
                <div style={{ fontSize: 11, color: UI.text3, marginBottom: 6 }}>{regionName(r)}</div>
                <div style={{ fontSize: 20, fontWeight: 700, fontFamily: UI.mono, color: UI.text }}>
                  {last ? fmt(last[r], 1) : "—"} <span style={{ fontSize: 11, fontWeight: 400, color: UI.text4 }}>{ind.unit}</span>
                </div>
                <div style={{ fontSize: 10, color: UI.text4, marginTop: 2 }}>{last?.date}</div>
                {change != null && (
                  <div style={{ fontSize: 11, marginTop: 4, color: better == null ? UI.text2 : better ? "#4ade80" : "#f87171" }}>
                    {change > 0 ? "▲" : change < 0 ? "▼" : "■"} {signed(change, 2)} vs previous
                    {better != null && <span style={{ color: UI.text4 }}> ({better ? "improving" : "worsening"})</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
