import { useEffect, useRef, useState } from "react";
import { PHASES, REGIONS, UI, WEB, regionName } from "../config";
import { fmt } from "../lib/data";

export const Card = ({ children, style, ...rest }) => (
  <div style={{ background: UI.card, border: `1px solid ${UI.border}`, borderRadius: 12, padding: "var(--card)", ...style }} {...rest}>
    {children}
  </div>
);

export const Label = ({ children, style }) => (
  <div style={{ fontSize: 10, color: UI.text4, letterSpacing: "0.12em", fontFamily: UI.mono,
    textTransform: "uppercase", marginBottom: 10, ...style }}>{children}</div>
);

export const Title = ({ children, sub }) => (
  <div style={{ marginBottom: 12 }}>
    <div style={{ fontSize: 16, fontWeight: 700, color: "#f1f5f9" }}>{children}</div>
    {sub && <div style={{ fontSize: 12, color: UI.text3, marginTop: 3, lineHeight: 1.5 }}>{sub}</div>}
  </div>
);

export const Note = ({ children, color = UI.text3 }) => (
  <div style={{ fontSize: 11, color, lineHeight: 1.6, marginTop: 8 }}>{children}</div>
);

export const Empty = ({ children }) => (
  <Card style={{ textAlign: "center", padding: 40, color: UI.text3, fontSize: 13 }}>{children}</Card>
);

export function Pill({ active, onClick, children, color, title }) {
  return (
    <button onClick={onClick} title={title} style={{
      display: "inline-flex", alignItems: "center", gap: 6, padding: "var(--pill)", borderRadius: 6,
      fontSize: "var(--pill-text)", cursor: "pointer", transition: "all 0.15s", textAlign: "left",
      background: active ? "rgba(56,189,248,0.10)" : UI.bg,
      color: active ? UI.text : UI.text3,
      border: `1px solid ${active ? (color || UI.accent) : UI.border}`,
    }}>
      {color !== undefined && <span style={{ width: 8, height: 8, borderRadius: 4, flexShrink: 0, background: active ? color : UI.border }} />}
      {children}
    </button>
  );
}

export function Select({ value, onChange, options, style }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} style={{
      background: UI.bg, color: UI.text, border: `1px solid ${UI.border}`, borderRadius: 6,
      padding: "6px 10px", fontSize: 12, ...style }}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function PhaseOrb({ phase, size = 12 }) {
  const c = (PHASES[phase] || PHASES["Insufficient data"]).color;
  return <span style={{ display: "inline-block", width: size, height: size, borderRadius: "50%",
    background: c, boxShadow: `0 0 ${size * 0.8}px ${c}`, flexShrink: 0 }} />;
}

export function Minibar({ label, value, range, invert }) {
  const [lo, hi] = range;
  if (value == null) {
    return (
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 9, color: UI.text3, marginBottom: 3 }}>{label}</div>
        <div style={{ fontSize: 9, color: UI.text4, lineHeight: "4px" }}>n/a</div>
      </div>
    );
  }
  const pct = ((value - lo) / (hi - lo)) * 100;
  const c = invert ? (value > 70 ? UI.bad : value > 50 ? UI.warn : UI.good)
                   : (value > 30 ? UI.good : value > -20 ? UI.warn : UI.bad);
  return (
    <div style={{ flex: 1 }}>
      <div style={{ fontSize: 9, color: UI.text3, letterSpacing: "0.06em", marginBottom: 3 }}>{label}</div>
      <div style={{ height: 4, borderRadius: 2, background: UI.border, overflow: "hidden" }}>
        <div style={{ width: `${Math.max(2, pct)}%`, height: "100%", background: c, borderRadius: 2 }} />
      </div>
    </div>
  );
}

export function RegionCard({ region, data, onClick, selected, style }) {
  if (!data) return null;
  const p = PHASES[data.cycle_phase] || PHASES["Insufficient data"];
  return (
    <button onClick={() => onClick(region)} aria-pressed={selected} style={{
      display: "block", width: "100%", textAlign: "left", color: "inherit", fontSize: "inherit",
      background: selected ? `${p.color}22` : "rgba(15,23,42,0.8)",
      border: `1px solid ${selected ? p.color : UI.border}`,
      borderRadius: 12, padding: "12px 14px", cursor: "pointer", transition: "all 0.2s", ...style,
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 6 }}>
        <span style={{ fontSize: 12, color: "#cbd5e1", fontFamily: UI.mono }}>{regionName(region)}</span>
        <PhaseOrb phase={data.cycle_phase} />
      </div>
      <div style={{ color: p.color, fontWeight: 700, fontSize: 13, marginBottom: 6 }}>{data.cycle_phase}</div>
      <div style={{ display: "flex", gap: 10 }}>
        <Minibar label="Cycle" value={data.short_cycle_score} range={[-100, 100]} />
        <Minibar label="Debt" value={data.long_debt_score} range={[0, 100]} invert />
        <Minibar label="Money" value={data.monetary_score} range={[-100, 100]} />
      </div>
    </button>
  );
}

/** Phones: the region cards as one row to swipe through; the chosen one slides into view. */
export function RegionStrip({ scores, region, onPick }) {
  const box = useRef(null);
  useEffect(() => {
    const card = box.current?.querySelector('[aria-pressed="true"]');
    if (card) box.current.scrollTo({ left: card.offsetLeft - (box.current.clientWidth - card.offsetWidth) / 2, behavior: "smooth" });
  }, [region]);
  return (
    <div ref={box} className="swipe" role="group" aria-label="Choose a region" style={{ display: "flex", gap: 8, overflowX: "auto",
      position: "relative", margin: "0 calc(-1 * var(--page))", padding: "0 var(--page) 2px" }}>
      {Object.keys(REGIONS).map((r) => (
        <RegionCard key={r} region={r} data={scores[r]} onClick={onPick} selected={region === r}
          style={{ width: "auto", minWidth: 158, flexShrink: 0, padding: "11px 12px", whiteSpace: "nowrap" }} />))}
    </div>
  );
}

export function GaugeMeter({ value, min = -100, max = 100, color }) {
  const cx = 60, cy = 60, r = 45;
  const toRad = (a) => (a * Math.PI) / 180;
  const pt = (a, rr = r) => [cx + rr * Math.cos(toRad(a)), cy + rr * Math.sin(toRad(a))];
  const [sx, sy] = pt(-180);
  const [ex, ey] = pt(0);
  const has = value != null;
  const pct = has ? (value - min) / (max - min) : 0;
  const a = -180 + pct * 180;
  const [nx, ny] = pt(a);
  const [tx, ty] = pt(a, r - 10);
  return (
    <svg viewBox="0 0 120 78" style={{ width: "100%", maxWidth: 120 }} role="img" aria-label={has ? `score ${Math.round(value)}` : "not available"}>
      <path d={`M ${sx} ${sy} A ${r} ${r} 0 0 1 ${ex} ${ey}`} fill="none" stroke={UI.border} strokeWidth="10" strokeLinecap="round" />
      {has && <path d={`M ${sx} ${sy} A ${r} ${r} 0 0 1 ${nx} ${ny}`} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" />}
      {has && <line x1={cx} y1={cy} x2={tx} y2={ty} stroke="#f1f5f9" strokeWidth="2" strokeLinecap="round" />}
      <circle cx={cx} cy={cy} r="4" fill="#f1f5f9" />
      <text x={cx} y={cy + 18} textAnchor="middle" fill="#f1f5f9" fontSize="13" fontWeight="700">
        {has ? `${value > 0 && min < 0 ? "+" : ""}${Math.round(value)}` : "n/a"}
      </text>
    </svg>
  );
}

export function StatusBar({ status, onRefresh, isRefreshing, usingMock, phone }) {
  const [open, setOpen] = useState(false);
  const problems = [status?.last_error, ...(status?.warnings || [])].filter(Boolean);
  const when = status?.last_refresh ? new Date(status.last_refresh + "Z") : null;
  const time = when ? when.toLocaleString([], phone ? { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" } : undefined) : "—";
  // The web version updates by itself every day: say so when that has stopped working
  const late = WEB && when && Date.now() - when > 3 * 86400e3;
  const noteColor = WEB ? UI.warn : "#f87171";
  return (
    <div style={{ padding: "8px var(--page)", background: UI.bg, borderBottom: `1px solid ${UI.card}`, fontSize: 11, fontFamily: UI.mono }}>
      <div style={{ display: "flex", alignItems: "center", gap: phone ? "6px 10px" : 16, flexWrap: "wrap" }}>
        {WEB ? <span style={{ color: late ? UI.warn : "#22c55e" }}>● {late ? "UPDATES PAUSED" : "UPDATED DAILY"}</span>
          : usingMock ? <span style={{ color: "#fb923c" }}>● DEMO</span> : <span style={{ color: "#22c55e" }}>● LIVE</span>}
        <span style={{ color: phone ? UI.text3 : UI.text4 }}>{phone ? time : `Last updated: ${time}`}</span>
        {!phone && <span style={{ color: UI.text4 }}>FRED · IMF · World Bank · OECD · BIS · ECB</span>}
        {problems.length > 0 && (
          <button onClick={() => setOpen(!open)} aria-expanded={open} title={problems.join("\n")} style={{ background: "none", border: "none",
            color: noteColor, fontSize: 11, fontFamily: UI.mono, cursor: "pointer", maxWidth: 460, overflow: "hidden",
            textOverflow: "ellipsis", whiteSpace: "nowrap", padding: phone ? "7px 0" : 0, textAlign: "left" }}>
            {phone || WEB ? `⚠ ${problems.length}${phone ? "" : " data"} note${problems.length > 1 ? "s" : ""} ${open ? "▴" : "▾"}`
              : `⚠ ${problems[0]}${problems.length > 1 ? ` (+${problems.length - 1} more, click)` : ""}`}
          </button>
        )}
        {!WEB && (
          <button onClick={onRefresh} disabled={isRefreshing} style={{
            marginLeft: "auto", background: isRefreshing ? UI.border : UI.card, color: isRefreshing ? UI.text4 : UI.accent,
            border: `1px solid ${UI.border}`, borderRadius: 6, padding: phone ? "8px 12px" : "5px 14px", fontSize: 11,
            cursor: isRefreshing ? "not-allowed" : "pointer", fontFamily: UI.mono }}>
            {isRefreshing ? "⟳ REFRESHING… (30-60s)" : phone ? "⟳ REFRESH" : "⟳ REFRESH DATA"}
          </button>
        )}
      </div>
      {open && problems.length > 0 && (
        <ul style={{ margin: "6px 0 4px", padding: "0 0 0 16px", color: UI.text2, fontFamily: "'DM Sans', sans-serif", fontSize: 12, lineHeight: 1.6 }}>
          {problems.map((p) => <li key={p} style={{ overflowWrap: "anywhere" }}>{p}</li>)}
        </ul>
      )}
    </div>
  );
}

/** Tooltip for Recharts line charts: values in text colour, a coloured swatch for identity. */
export function ChartTooltip({ active, payload, label, unit = "", digits = 2, nameOf = regionName }) {
  if (!active || !payload?.length) return null;
  const rows = payload.filter((p) => p.value != null).sort((a, b) => b.value - a.value);
  return (
    <div style={{ background: UI.card, border: `1px solid ${UI.border}`, borderRadius: 10, padding: "10px 14px", fontSize: 12 }}>
      <div style={{ color: UI.text2, marginBottom: 6, fontFamily: UI.mono, fontSize: 11 }}>{label}</div>
      {rows.map((p) => (
        <div key={p.dataKey} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 3 }}>
          <span style={{ width: 10, height: 3, borderRadius: 2, background: p.stroke || p.color, display: "inline-block" }} />
          <span style={{ color: "#cbd5e1", minWidth: 110 }}>{nameOf(p.dataKey)}</span>
          <span style={{ color: UI.text, fontWeight: 700, fontFamily: UI.mono }}>{fmt(p.value, digits)} {unit}</span>
        </div>
      ))}
    </div>
  );
}

/** Plain data table: the accessible "table view" of a chart. */
export function DataTable({ rows, columns, max = 40 }) {
  const shown = rows.slice(-max).reverse();
  return (
    <div style={{ overflowX: "auto", maxHeight: 360, overflowY: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
        <thead>
          <tr>{columns.map((c) => (
            <th key={c.key} style={{ textAlign: c.key === "date" ? "left" : "right", color: UI.text4, fontWeight: 500,
              padding: "6px 8px", borderBottom: `1px solid ${UI.border}`, position: "sticky", top: 0, background: UI.card }}>{c.label}</th>
          ))}</tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.date}>{columns.map((c) => (
              <td key={c.key} style={{ textAlign: c.key === "date" ? "left" : "right", padding: "5px 8px",
                color: c.key === "date" ? UI.text2 : UI.text, fontFamily: UI.mono, borderBottom: `1px solid ${UI.bg}` }}>
                {c.key === "date" ? r.date : fmt(r[c.key], 2)}
              </td>
            ))}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export { REGIONS };
