import { UI, regionName } from "../config";
import { Card, Empty, Label, Note } from "../components/ui";
import { fmt } from "../lib/data";

const SECTIONS = [
  { key: "short", title: "Short-term business cycle", score: "short_cycle_score", scale: "-100 contracting … +100 expanding" },
  { key: "debt", title: "Long-term debt cycle", score: "long_debt_score", scale: "0 light … 100 stretched" },
  { key: "monetary", title: "Monetary conditions", score: "monetary_score", scale: "-100 tight … +100 loose" },
];

export default function RegionDetail({ region, data, usingMock }) {
  if (usingMock || !data?.inputs) return <Empty>Click REFRESH DATA to see which real inputs drive each score.</Empty>;
  return SECTIONS.map(({ key, title, score, scale }) => {
    const rows = data.inputs[key] || [];
    return (
      <Card key={key}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
          <Label style={{ marginBottom: 4 }}>{regionName(region)} · {title}</Label>
          <span style={{ fontFamily: UI.mono, fontSize: 18, color: UI.text }}>
            {data[score] == null ? "n/a" : fmt(data[score], 0)} <span style={{ fontSize: 10, color: UI.text4 }}>{scale}</span>
          </span>
        </div>
        {rows.length === 0 ? <Note>No inputs are published for this region.</Note> : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, marginTop: 8 }}>
              <thead><tr>{["Input", "Value", "As of", "Source", "Scaled (-100..100)", "Weight"].map((h) => (
                <th key={h} style={{ textAlign: h === "Input" ? "left" : "right", color: UI.text4, fontWeight: 500,
                  padding: "6px 8px", borderBottom: `1px solid ${UI.border}` }}>{h}</th>))}</tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.key}>
                  <td style={{ padding: "7px 8px", color: "#cbd5e1" }}>{r.label}
                    <div style={{ fontSize: 10, color: UI.text4 }}>
                      {r.range[0]} → {r.range[1]} {r.unit} maps to -100 → +100{r.inverted ? " (inverted)" : ""}{r.note ? ` · ${r.note}` : ""}
                    </div></td>
                  <td style={{ textAlign: "right", fontFamily: UI.mono, color: UI.text }}>{fmt(r.value, 2)} {r.unit}</td>
                  <td style={{ textAlign: "right", color: UI.text2 }}>{r.as_of}</td>
                  <td style={{ textAlign: "right", color: UI.text2 }}>{r.source}</td>
                  <td style={{ textAlign: "right", fontFamily: UI.mono, color: r.normalised >= 0 ? "#7dd3fc" : "#fca5a5" }}>
                    {r.normalised > 0 ? "+" : ""}{r.normalised}</td>
                  <td style={{ textAlign: "right", fontFamily: UI.mono, color: UI.text2 }}>{Math.round(r.weight * 100)}%</td>
                </tr>))}
              </tbody>
            </table>
          </div>
        )}
        <Note>Coverage: {Math.round((data.coverage?.[key] || 0) * 100)}% of this score's intended weight is available here;
          missing inputs are skipped and the rest re-weighted.</Note>
      </Card>
    );
  });
}
