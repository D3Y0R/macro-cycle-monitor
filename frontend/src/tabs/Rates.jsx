import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BANKS, PERSONAL_USE_ONLY, SERIES, UI, WEB } from "../config";
import { Card, ChartTooltip, Empty, Label, Note, Pill, Title } from "../components/ui";
import { fmt, latest, signed, valueDaysAgo } from "../lib/data";
import { usePhone } from "../lib/media";

const US_MATS = ["1M", "3M", "6M", "1Y", "2Y", "3Y", "5Y", "7Y", "10Y", "20Y", "30Y"];
const EA_MATS = ["3M", "6M", "1Y", "2Y", "3Y", "5Y", "7Y", "10Y", "15Y", "20Y", "30Y"];
const SNAPS = [
  { key: "now", label: "Latest", days: 0 },
  { key: "m1", label: "1 month ago", days: 30 },
  { key: "y1", label: "1 year ago", days: 365 },
];

function curveRows(curve, mats) {
  const dates = {};
  const rows = mats.map((m) => {
    const data = curve?.[m]?.data || [];
    const row = { mat: m };
    for (const s of SNAPS) {
      const p = s.days ? valueDaysAgo(data, s.days) : data[0];
      if (p) { row[s.key] = p.value; dates[s.key] ||= p.date; }
    }
    return row;
  });
  return { rows, dates };
}

function CurveChart({ title, sub, curve, mats }) {
  const { rows, dates } = useMemo(() => curveRows(curve, mats), [curve]);
  if (!rows.some((r) => r.now != null)) return <Card><Label>{title}</Label><Note>Not available: check the warnings in the status bar.</Note></Card>;
  const get = (m) => rows.find((r) => r.mat === m)?.now;
  const s10_3m = get("10Y") != null && get("3M") != null ? get("10Y") - get("3M") : null;
  const s10_2y = get("10Y") != null && get("2Y") != null ? get("10Y") - get("2Y") : null;
  const inverted = (s10_3m ?? 1) < 0 || (s10_2y ?? 1) < 0;
  return (
    <Card>
      <Title sub={sub}>{title}</Title>
      <ResponsiveContainer width="100%" height={250}>
        <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={UI.grid} vertical={false} />
          <XAxis dataKey="mat" tick={{ fill: UI.text4, fontSize: 11 }} tickLine={false} />
          <YAxis tick={{ fill: UI.text4, fontSize: 11 }} tickLine={false} axisLine={false} width={44}
            domain={["auto", "auto"]} tickFormatter={(v) => `${v.toFixed(1)}%`} />
          <Tooltip content={<ChartTooltip unit="%" nameOf={(k) => `${SNAPS.find((s) => s.key === k).label} (${dates[k]})`} />} />
          {SNAPS.map((s, i) => (
            <Line key={s.key} dataKey={s.key} stroke={SERIES[i]} strokeWidth={i === 0 ? 2.5 : 2} isAnimationActive={false}
              strokeDasharray={i === 0 ? undefined : i === 1 ? "6 3" : "2 3"} dot={{ r: i === 0 ? 3 : 0, fill: SERIES[i], strokeWidth: 0 }} />
          ))}
        </LineChart>
      </ResponsiveContainer>
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 11, color: UI.text2, marginTop: 4 }}>
        {SNAPS.map((s, i) => (
          <span key={s.key} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <svg width="18" height="4"><line x1="0" y1="2" x2="18" y2="2" stroke={SERIES[i]} strokeWidth="2.5"
              strokeDasharray={i === 0 ? undefined : i === 1 ? "6 3" : "2 3"} /></svg>{s.label} {dates[s.key] && `(${dates[s.key]})`}
          </span>))}
      </div>
      <div style={{ display: "flex", gap: 18, marginTop: 10, fontSize: 12, flexWrap: "wrap" }}>
        <span style={{ color: UI.text2 }}>10Y − 3M: <b style={{ color: UI.text, fontFamily: UI.mono }}>{signed(s10_3m, 2)}pp</b></span>
        <span style={{ color: UI.text2 }}>10Y − 2Y: <b style={{ color: UI.text, fontFamily: UI.mono }}>{signed(s10_2y, 2)}pp</b></span>
        <span style={{ color: inverted ? "#f87171" : "#4ade80" }}>{inverted ? "▼ Inverted: historically a recession warning" : "▲ Upward sloping (normal)"}</span>
      </div>
    </Card>
  );
}

export default function Rates({ raw, scores, usingMock }) {
  const [years, setYears] = useState(10);
  const phone = usePhone();
  const fred = raw?.fred || {}, bis = raw?.bis || {}, mkts = raw?.oecd?.markets || {};

  const spreadRows = useMemo(() => {
    const byM = {};
    const add = (key, field) => (fred[key]?.data || []).forEach((o) => ((byM[o.date.slice(0, 7)] ||= { date: o.date.slice(0, 7) })[field] = o.value));
    add("spread_10y2y_m", "s2"); add("spread_10y3m_m", "s3"); add("recession", "rec");
    return Object.values(byM).sort((a, b) => a.date.localeCompare(b.date));
  }, [fred]);
  const recessions = useMemo(() => {
    const out = []; let start = null;
    spreadRows.forEach((r, i) => {
      if (r.rec === 1 && start == null) start = r.date;
      if (r.rec !== 1 && start != null) { out.push([start, spreadRows[i - 1].date]); start = null; }
    });
    if (start) out.push([start, spreadRows[spreadRows.length - 1].date]);
    return out;
  }, [spreadRows]);

  const policyRows = useMemo(() => {
    const byM = {};
    const cutoff = `${new Date().getFullYear() - years}`;
    for (const b of BANKS) (bis[b.region]?.policy_rate?.data || []).forEach((o) => {
      if (o.date >= cutoff) (byM[o.date] ||= { date: o.date })[b.region] = o.value;
    });
    return Object.values(byM).sort((a, b) => a.date.localeCompare(b.date));
  }, [bis, years]);

  if (usingMock) return <Empty>Yield curves and interest rates load from FRED, the ECB, the BIS and the OECD. Click REFRESH DATA.</Empty>;

  const table = BANKS.map((b) => {
    const pol = latest(bis[b.region]?.policy_rate_latest) || latest(bis[b.region]?.policy_rate);
    const r3 = b.region === "us" ? latest(fred.us_curve?.["3M"]) : latest(mkts[b.region]?.rate_3m);
    const r10 = b.region === "us" ? latest(fred.us_curve?.["10Y"]) : latest(mkts[b.region]?.rate_10y);
    const infl = scores?.[b.region]?.inflation;
    return { b, pol, r3, r10, slope: r3 && r10 ? r10.value - r3.value : null, real: pol && infl != null ? pol.value - infl : null };
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(380px, 100%), 1fr))", gap: 16 }}>
        <CurveChart title="US Treasury yield curve" curve={fred.us_curve} mats={US_MATS}
          sub="Yield by time to maturity (FRED, daily). A curve that slopes up is normal; an inverted curve (short rates above long) has preceded most US recessions." />
        <CurveChart title="Euro-area yield curve (AAA governments)" curve={raw?.ecb?.ea_curve} mats={EA_MATS}
          sub="ECB spot rates on AAA-rated euro-area government bonds (Svensson model, daily)." />
      </div>

      <Card>
        <Title sub="Monthly average spreads since 1980; shaded bands are NBER-dated US recessions. Note how inversions (below 0) came before them.">
          Does the curve predict recessions? US 10Y−2Y and 10Y−3M spreads</Title>
        {spreadRows.length ? (
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={spreadRows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={UI.grid} vertical={false} />
              <XAxis dataKey="date" tick={{ fill: UI.text4, fontSize: 11 }} tickLine={false} minTickGap={40} tickFormatter={(d) => d.slice(0, 4)} />
              <YAxis tick={{ fill: UI.text4, fontSize: 11 }} tickLine={false} axisLine={false} width={40} tickFormatter={(v) => `${v}`} />
              {recessions.map(([a, b]) => <ReferenceArea key={a} x1={a} x2={b} fill="#94a3b8" fillOpacity={0.15} strokeOpacity={0} />)}
              <ReferenceLine y={0} stroke={UI.text3} />
              <Tooltip content={<ChartTooltip unit="pp" nameOf={(k) => ({ s2: "10Y − 2Y", s3: "10Y − 3M", rec: "Recession (1 = yes)" }[k])} />} />
              <Line dataKey="s2" stroke={SERIES[0]} strokeWidth={1.6} dot={false} isAnimationActive={false} />
              <Line dataKey="s3" stroke={SERIES[1]} strokeWidth={1.6} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        ) : <Note>{WEB ? "Not available today." : "Needs FRED (add your key in backend/.env)."}</Note>}
        <div style={{ display: "flex", gap: 16, fontSize: 11, color: UI.text2 }}>
          <span><span style={{ display: "inline-block", width: 14, height: 3, background: SERIES[0], marginRight: 6, verticalAlign: "middle" }} />10Y − 2Y</span>
          <span><span style={{ display: "inline-block", width: 14, height: 3, background: SERIES[1], marginRight: 6, verticalAlign: "middle" }} />10Y − 3M</span>
          <span><span style={{ display: "inline-block", width: 14, height: 10, background: "#94a3b8", opacity: 0.3, marginRight: 6, verticalAlign: "middle" }} />US recession</span>
        </div>
      </Card>

      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <Title sub={BANKS.some((b) => bis[b.region]?.policy_rate?.proxy)
            ? "⚠ The BIS is unavailable, so these lines are the OECD overnight interbank rate (monthly average), which tracks policy rates closely."
            : "Policy rates set by each central bank (BIS, end of month). US = mid-point of the Fed's target range."}>Policy rates</Title>
          <div style={{ display: "flex", gap: 6 }}>{[5, 10, 25].map((y) => <Pill key={y} active={years === y} onClick={() => setYears(y)}>{y}Y</Pill>)}</div>
        </div>
        <ResponsiveContainer width="100%" height={280}>
          <LineChart data={policyRows} margin={{ top: 8, right: 22, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={UI.grid} vertical={false} />
            <XAxis dataKey="date" tick={{ fill: UI.text4, fontSize: 11 }} tickLine={false} minTickGap={40} />
            <YAxis tick={{ fill: UI.text4, fontSize: 11 }} tickLine={false} axisLine={false} width={40} tickFormatter={(v) => `${v}%`} />
            <ReferenceLine y={0} stroke={UI.text4} />
            <Tooltip content={<ChartTooltip unit="%" nameOf={(k) => BANKS.find((b) => b.region === k)?.short} />} />
            {BANKS.map((b) => <Line key={b.id} dataKey={b.region} stroke={b.color} strokeWidth={2} dot={false} type="stepAfter" isAnimationActive={false} connectNulls />)}
          </LineChart>
        </ResponsiveContainer>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 11, color: UI.text2 }}>
          {BANKS.map((b) => <span key={b.id}><span style={{ display: "inline-block", width: 14, height: 3, background: b.color, marginRight: 6, verticalAlign: "middle" }} />{b.short}</span>)}
        </div>
      </Card>

      <Card>
        <Title sub="Latest available values. Real policy rate = policy rate minus latest inflation (positive = restrictive). Slope = 10-year minus 3-month rate.">
          Interest rates across countries</Title>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: phone ? 11 : 12, whiteSpace: phone ? "nowrap" : undefined }}>
            <thead><tr>{(phone ? ["Bank", "Policy", "3M", "10Y", "Slope", "Real"]
              : ["Central bank", "Policy rate", "3-month rate", "10-year yield", "Curve slope", "Real policy rate"]).map((h, i) => (
              <th key={h} style={{ textAlign: i ? "right" : "left", color: phone ? UI.text3 : UI.text4, fontWeight: 500, padding: phone ? "6px 0 6px 6px" : "6px 8px", borderBottom: `1px solid ${UI.border}` }}>{h}</th>))}</tr></thead>
            <tbody>{table.map(({ b, pol, r3, r10, slope, real }) => (
              <tr key={b.id}>
                <td style={{ padding: phone ? "8px 0 8px 6px" : "7px 8px", color: "#cbd5e1" }}><span style={{ display: "inline-block",
                  width: 8, height: 8, borderRadius: 4, background: b.color, marginRight: phone ? 5 : 8 }} />{phone ? b.short : b.label}</td>
                {[pol, r3, r10].map((x, i) => (
                  <td key={i} style={{ textAlign: "right", paddingLeft: phone ? 6 : 0, fontFamily: UI.mono, color: UI.text }}>{x ? `${fmt(x.value, 2)}%` : "—"}
                    <div style={{ fontSize: 9, color: UI.text4 }}>{x?.date}</div></td>))}
                <td style={{ textAlign: "right", paddingLeft: phone ? 6 : 0, fontFamily: UI.mono, color: slope == null ? UI.text4 : slope < 0 ? "#f87171" : UI.text }}>{slope == null ? "—" : `${signed(slope, 2)}${phone ? "" : "pp"}`}</td>
                <td style={{ textAlign: "right", paddingLeft: phone ? 6 : 0, fontFamily: UI.mono, color: UI.text }}>{real == null ? "—" : `${signed(real, 2)}%`}</td>
              </tr>))}
            </tbody>
          </table>
        </div>
        <Note>US 3-month and 10-year from the daily Treasury curve; others from the OECD (monthly averages). A date months old means the source has stopped updating that series.</Note>
      </Card>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(380px, 100%), 1fr))", gap: 16 }}>
        {[["hy_spread", "US high-yield credit spread", "Extra yield on junk bonds over Treasuries. Spikes mark financial stress (2008, 2020)."],
          ["breakeven_10y", "US 10-year breakeven inflation", "The inflation rate bond markets expect over the next 10 years."]].filter(([k]) => !(WEB && PERSONAL_USE_ONLY.includes(k))).map(([k, t, s]) => (
          <Card key={k}>
            <Title sub={s}>{t}</Title>
            <ResponsiveContainer width="100%" height={180}>
              <LineChart data={[...(fred[k]?.data || [])].reverse().map((o) => ({ date: o.date.slice(0, 7), v: o.value }))} margin={{ top: 4, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={UI.grid} vertical={false} />
                <XAxis dataKey="date" tick={{ fill: UI.text4, fontSize: 10 }} tickLine={false} minTickGap={40} tickFormatter={(d) => d.slice(0, 4)} />
                <YAxis tick={{ fill: UI.text4, fontSize: 10 }} tickLine={false} axisLine={false} width={36} domain={["auto", "auto"]} />
                <Tooltip content={<ChartTooltip unit="%" nameOf={() => t} />} />
                <Line dataKey="v" stroke={SERIES[k === "hy_spread" ? 7 : 3]} strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </Card>
        ))}
      </div>
    </div>
  );
}
