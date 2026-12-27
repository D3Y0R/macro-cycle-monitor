import { PHASES, UI, regionName } from "../config";
import { Card, GaugeMeter, Label, Note, PhaseOrb } from "../components/ui";
import { fmt, signed } from "../lib/data";
import { usePhone } from "../lib/media";

const GAUGES = [
  { key: "short_cycle_score", label: "Business cycle", range: [-100, 100], hint: "-100 contracting · +100 expanding",
    color: (v) => (v > 20 ? UI.good : v > -20 ? UI.warn : UI.bad) },
  { key: "long_debt_score", label: "Debt burden", range: [0, 100], hint: "0 light · 100 stretched",
    color: (v) => (v > 70 ? UI.bad : v > 50 ? UI.warn : UI.good) },
  { key: "monetary_score", label: "Monetary conditions", range: [-100, 100], hint: "-100 tight · +100 loose",
    color: (v) => (v > 20 ? UI.good : v > -20 ? UI.warn : UI.bad) },
];

export default function Overview({ region, data, usingMock, onOpenDetail }) {
  const phone = usePhone();
  if (!data) return null;
  const phase = PHASES[data.cycle_phase] || PHASES["Insufficient data"];
  const drivers = Object.values(data.inputs || {}).flat()
    .sort((a, b) => Math.abs(b.normalised * b.weight) - Math.abs(a.normalised * a.weight)).slice(0, 4);

  return (
    <>
      <div style={{ borderRadius: 16, padding: phone ? 16 : 24, background: `${phase.color}1f`, border: `1px solid ${phase.color}` }}>
        <Label>{regionName(region)} · current phase {usingMock && "· DEMO"}</Label>
        <div style={{ fontSize: phone ? 30 : 36, fontWeight: 700, color: phase.color, letterSpacing: "-0.03em" }}>{data.cycle_phase}</div>
        <div style={{ fontSize: 13, color: UI.text2, marginTop: 8, maxWidth: 620, lineHeight: 1.6 }}>{phase.desc}</div>
        {!usingMock && (
          <div style={{ display: "flex", gap: phone ? "6px 18px" : 24, marginTop: 14, fontSize: 12, color: UI.text2, flexWrap: "wrap" }}>
            <span>Momentum: <b style={{ color: UI.text }}>{data.direction == null ? "n/a" : data.direction >= 0 ? "▲ improving" : "▼ weakening"}</b></span>
            <span>Inflation: <b style={{ color: UI.text }}>{fmt(data.inflation)}%</b>
              {data.inflation_gap != null && <> ({signed(data.inflation_gap)}pp vs 2% target)</>}</span>
            {data.policy_rate && <span>Policy rate: <b style={{ color: UI.text }}>{fmt(data.policy_rate.value, 2)}%</b></span>}
          </div>
        )}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: phone ? "repeat(3, minmax(0, 1fr))" : "repeat(auto-fit, minmax(220px, 1fr))", gap: phone ? 8 : 12 }}>
        {GAUGES.map(({ key, label, range, hint, color }) => {
          const v = data[key];
          const cov = data.coverage?.[{ short_cycle_score: "short", long_debt_score: "debt", monetary_score: "monetary" }[key]];
          return (
            <Card key={key} style={{ textAlign: "center", padding: phone ? "12px 7px" : 16 }}>
              <Label style={{ marginBottom: 4, ...(phone && { letterSpacing: "0.02em", lineHeight: 1.4, minHeight: "2.8em" }) }}>{label}</Label>
              <GaugeMeter value={v} min={range[0]} max={range[1]} color={v == null ? UI.border : color(v)} />
              <div style={{ fontSize: 10, color: phone ? UI.text3 : UI.text4, marginTop: phone ? 4 : 0 }}>{hint}</div>
              {cov != null && !usingMock && (
                <div style={{ fontSize: 10, color: cov < 0.5 ? "#fb923c" : phone ? UI.text3 : UI.text4, marginTop: 4 }}>
                  {v == null ? "No inputs available for this region" : `Based on ${Math.round(cov * 100)}% of the intended inputs`}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {drivers.length > 0 && (
        <Card>
          <Label>Biggest drivers of these readings</Label>
          {drivers.map((d) => (
            <div key={d.key + d.label} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "6px 0",
              borderBottom: `1px solid ${UI.bg}`, fontSize: 12 }}>
              <span style={{ color: "#cbd5e1" }}>{d.label}
                {phone && <div style={{ color: UI.text3, fontSize: 11, marginTop: 1 }}>{d.as_of}, {d.source}</div>}</span>
              <span style={{ fontFamily: UI.mono, color: UI.text, whiteSpace: phone ? "nowrap" : undefined }}>
                {fmt(d.value, 2)} {d.unit} {!phone && <span style={{ color: UI.text4 }}>({d.as_of}, {d.source})</span>}
              </span>
            </div>
          ))}
          <Note>Full breakdown, with weights and how each input is scaled, in <a href="#" onClick={(e) => { e.preventDefault(); onOpenDetail(); }}
            style={{ color: UI.accent }}>Region Detail</a>. Method explained in Theory & Glossary.</Note>
        </Card>
      )}

      <Card style={{ padding: 16 }}>
        <Label>Cycle phases</Label>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {Object.entries(PHASES).filter(([p]) => p !== "Insufficient data").map(([p, s]) => (
            <div key={p} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 12px", borderRadius: 8,
              background: `${s.color}1f`, border: `1px solid ${s.color}`, opacity: data.cycle_phase === p ? 1 : 0.4 }}>
              <PhaseOrb phase={p} size={9} /><span style={{ fontSize: 11, color: UI.text }}>{p}</span>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
