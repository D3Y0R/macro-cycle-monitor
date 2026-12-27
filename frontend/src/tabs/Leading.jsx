import { useMemo, useState } from "react";
import { CartesianGrid, Label as RLabel, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer,
  Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from "recharts";
import { REGIONS, SERIES, UI, regionName } from "../config";
import { Card, ChartTooltip, Empty, Note, Pill, Title } from "../components/ui";
import { fmt, mergeSeries, signed } from "../lib/data";

const CLI_REGIONS = ["us", "eurozone", "china", "japan", "uk", "dm", "world"];
const QUADS = [
  { name: "Expansion", sx: 1, sy: 1, color: "#22c55e" },
  { name: "Slowdown", sx: 1, sy: -1, color: "#eab308" },
  { name: "Contraction", sx: -1, sy: -1, color: "#ef4444" },
  { name: "Recovery", sx: -1, sy: 1, color: "#38bdf8" },
];

function sixMonthChange(data, i = 0) {
  const cur = data[i];
  if (!cur) return null;
  const [y, m] = cur.date.split("-").map(Number);
  const t = new Date(y, m - 1 - 6, 1);
  const key = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`;
  const prev = data.find((o) => o.date <= key);
  return prev ? cur.value - prev.value : null;
}

export default function Leading({ raw, usingMock }) {
  const [trail, setTrail] = useState("us");
  const cli = raw?.oecd?.cli || {};

  const points = useMemo(() => CLI_REGIONS.map((r) => {
    const d = cli[r]?.cli_amplitude_adjusted?.data || [];
    const mom = sixMonthChange(d);
    return d.length && mom != null ? { r, x: +(d[0].value - 100).toFixed(2), y: +mom.toFixed(2), date: d[0].date, area: cli[r].cli_amplitude_adjusted.area } : null;
  }).filter(Boolean), [cli]);

  const trailPts = useMemo(() => {
    const d = cli[trail]?.cli_amplitude_adjusted?.data || [];
    return d.slice(0, 24).map((o, i) => ({ x: +(o.value - 100).toFixed(2), y: sixMonthChange(d, i), date: o.date }))
      .filter((p) => p.y != null).reverse();
  }, [cli, trail]);

  const lines = useMemo(() => {
    const mk = (field) => mergeSeries(Object.fromEntries(CLI_REGIONS.map((r) => [r, cli[r]?.[field]?.data || []])), "M")
      .filter((row) => row.date >= `${new Date().getFullYear() - 6}`);
    return { cli: mk("cli_amplitude_adjusted"), bci: mk("business_confidence"), cci: mk("consumer_confidence") };
  }, [cli]);

  if (usingMock) return <Empty>Leading indicators come from the OECD. Click REFRESH DATA.</Empty>;
  if (!points.length) return <Empty>No OECD leading-indicator data yet: check the warnings in the status bar.</Empty>;

  const lim = Math.max(2, ...points.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)]), ...trailPts.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)])) * 1.15;
  const color = (r) => SERIES[CLI_REGIONS.indexOf(r)];
  const ticks = [-lim, -lim / 2, 0, lim / 2, lim];
  // Nudge labels of points that sit close together so names never overlap
  const placed = [];
  const labelled = [...points].sort((a, b) => b.y - a.y).map((p) => {
    let dy = 0;
    while (placed.some((q) => Math.abs(q.x - p.x) < lim * 0.35 && Math.abs(q.y - p.y + dy * lim / 160) < lim * 0.07)) dy += 14;
    placed.push({ x: p.x, y: p.y - dy * lim / 160 });
    return { ...p, dy };
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Card>
        <Title sub="Each dot = a region. Right of centre: activity above trend (CLI > 100). Above centre: improving over the last 6 months. Economies typically move anticlockwise: Recovery → Expansion → Slowdown → Contraction.">
          The business-cycle clock (OECD leading indicators)</Title>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6, alignItems: "center" }}>
          <span style={{ fontSize: 11, color: UI.text3 }}>Show 2-year path for:</span>
          {CLI_REGIONS.map((r) => <Pill key={r} active={trail === r} onClick={() => setTrail(r)}>{REGIONS[r].label}</Pill>)}
        </div>
        <ResponsiveContainer width="100%" height={420}>
          <ScatterChart margin={{ top: 16, right: 24, bottom: 24, left: 8 }}>
            {QUADS.map((q) => (
              <ReferenceArea key={q.name} x1={q.sx > 0 ? 0 : -lim} x2={q.sx > 0 ? lim : 0} y1={q.sy > 0 ? 0 : -lim} y2={q.sy > 0 ? lim : 0}
                fill={q.color} fillOpacity={0.06} stroke="none">
                <RLabel value={q.name.toUpperCase()} position={q.sy > 0 ? (q.sx > 0 ? "insideTopRight" : "insideTopLeft") : (q.sx > 0 ? "insideBottomRight" : "insideBottomLeft")}
                  fill={q.color} fontSize={11} fontWeight={700} />
              </ReferenceArea>
            ))}
            <CartesianGrid stroke={UI.grid} strokeDasharray="3 3" />
            <XAxis type="number" dataKey="x" domain={[-lim, lim]} ticks={ticks} tick={{ fill: UI.text4, fontSize: 11 }} tickFormatter={(v) => (100 + v).toFixed(1)}>
              <RLabel value="CLI level (100 = trend)" position="bottom" fill={UI.text3} fontSize={11} />
            </XAxis>
            <YAxis type="number" dataKey="y" domain={[-lim, lim]} ticks={ticks} tick={{ fill: UI.text4, fontSize: 11 }} width={44} tickFormatter={(v) => v.toFixed(1)}>
              <RLabel value="6-month change" angle={-90} position="insideLeft" fill={UI.text3} fontSize={11} />
            </YAxis>
            <ZAxis range={[90, 90]} />
            <ReferenceLine x={0} stroke={UI.text3} /><ReferenceLine y={0} stroke={UI.text3} />
            <Tooltip cursor={false} content={({ active, payload }) => active && payload?.[0] ? (
              <div style={{ background: UI.card, border: `1px solid ${UI.border}`, borderRadius: 8, padding: "8px 12px", fontSize: 12, color: UI.text }}>
                <b>{payload[0].payload.r ? regionName(payload[0].payload.r) : `${REGIONS[trail].label} path`}</b> · {payload[0].payload.date}<br />
                CLI {fmt(100 + payload[0].payload.x, 2)} · 6m change {signed(payload[0].payload.y, 2)}
                {payload[0].payload.area && payload[0].payload.area !== "USA" ? <><br /><span style={{ color: UI.text3 }}>OECD area: {payload[0].payload.area}</span></> : null}
              </div>) : null} />
            <Scatter data={trailPts} line={{ stroke: color(trail), strokeWidth: 1.5, strokeOpacity: 0.6 }} fill={color(trail)} fillOpacity={0.35} shape="circle" isAnimationActive={false} />
            <Scatter data={labelled} isAnimationActive={false} shape={(p) => (
              <g>
                <circle cx={p.cx} cy={p.cy} r={7} fill={color(p.payload.r)} stroke={UI.card} strokeWidth={2} />
                {p.payload.dy > 0 && <line x1={p.cx + 6} y1={p.cy} x2={p.cx + 11} y2={p.cy + p.payload.dy} stroke={UI.text4} />}
                <text x={p.cx + 11} y={p.cy + 4 + p.payload.dy} fill={UI.text} fontSize={11} fontWeight={600}>{REGIONS[p.payload.r].label}</text>
              </g>)} />
          </ScatterChart>
        </ResponsiveContainer>
        <Note>Eurozone uses the OECD "Big 4 Europe" CLI (Germany, France, Italy, UK); world = G20, developed = G7. Latest month: {points[0]?.date}.</Note>
      </Card>

      {[["cli", "Composite leading indicator", "100 = trend growth"],
        ["bci", "Business confidence", "100 = long-run average"],
        ["cci", "Consumer confidence", "100 = long-run average"]].map(([k, t, s]) => (
        <Card key={k}>
          <Title sub={`OECD, amplitude-adjusted, monthly · ${s}`}>{t}</Title>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={lines[k]} margin={{ top: 8, right: 22, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={UI.grid} vertical={false} />
              <XAxis dataKey="date" tick={{ fill: UI.text4, fontSize: 11 }} tickLine={false} minTickGap={32} />
              <YAxis tick={{ fill: UI.text4, fontSize: 11 }} tickLine={false} axisLine={false} width={44} domain={["auto", "auto"]} />
              <ReferenceLine y={100} stroke={UI.text3} strokeDasharray="4 3" />
              <Tooltip content={<ChartTooltip />} />
              {CLI_REGIONS.filter((r) => lines[k].some((row) => row[r] != null)).map((r) => (
                <Line key={r} dataKey={r} stroke={color(r)} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />))}
            </LineChart>
          </ResponsiveContainer>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 11, color: UI.text2 }}>
            {CLI_REGIONS.filter((r) => lines[k].some((row) => row[r] != null)).map((r) => (
              <span key={r}><span style={{ display: "inline-block", width: 14, height: 3, background: color(r), marginRight: 6, verticalAlign: "middle" }} />{regionName(r)}</span>))}
          </div>
        </Card>
      ))}
    </div>
  );
}
