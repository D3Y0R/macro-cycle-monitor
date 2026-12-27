import { useEffect, useMemo, useState } from "react";
import { ABBREVIATIONS, INDICATORS, PHASES, SOURCES_INFO, UI, WEB } from "../config";
import { Card, Label, Note, Select } from "../components/ui";
import { getJSON } from "../lib/data";
import { usePhone } from "../lib/media";

const SOURCE_NAMES = { wb: "World Bank", imf: "IMF", bis: "BIS", oecd_cli: "OECD", oecd_mkt: "OECD", fred: "FRED (US only)" };
const FREQ = { A: "Annual", Q: "Quarterly", M: "Monthly", W: "Weekly", D: "Daily" };

const P = ({ children }) => <p style={{ fontSize: 13, color: "#cbd5e1", lineHeight: 1.75, margin: "0 0 12px" }}>{children}</p>;
const H = ({ children }) => <div style={{ fontSize: 15, fontWeight: 700, color: "#f1f5f9", margin: "18px 0 8px" }}>{children}</div>;
const Formula = ({ children }) => (
  <div style={{ fontFamily: UI.mono, fontSize: 12, background: UI.bg, border: `1px solid ${UI.border}`, borderRadius: 8,
    padding: "10px 14px", margin: "8px 0 14px", color: "#7dd3fc", whiteSpace: "pre-wrap" }}>{children}</div>
);

const SECTIONS = [
  { id: "framework", title: "Dalio's framework" },
  { id: "short", title: "Short-term debt cycle" },
  { id: "long", title: "Long-term debt cycle" },
  { id: "empire", title: "The big cycle (world order)" },
  { id: "phases", title: "How phases are classified" },
  { id: "scores", title: "Scores & formulas" },
  { id: "rates", title: "Rates, curves & calendar" },
  { id: "glossary", title: "Indicator glossary" },
  { id: "abbr", title: "Abbreviations" },
  { id: "sources", title: "Data sources" },
  { id: "limits", title: "Limitations" },
];

export default function Theory() {
  const [section, setSection] = useState("framework");
  const [q, setQ] = useState("");
  const [method, setMethod] = useState(null);
  const phone = usePhone();
  useEffect(() => { getJSON("/methodology").then(setMethod); }, []);

  const query = q.trim().toLowerCase();
  const glossary = useMemo(() => Object.entries(INDICATORS).filter(([id, i]) => !query ||
    [i.label, i.abbr, i.def, i.why, i.group].join(" ").toLowerCase().includes(query)), [query]);
  const abbrs = useMemo(() => Object.entries(ABBREVIATIONS).filter(([k, v]) => !query ||
    (k + " " + v).toLowerCase().includes(query)), [query]);

  const count = (id) => (!query ? "" : id === "glossary" ? ` (${glossary.length})` : id === "abbr" ? ` (${abbrs.length})` : "");

  return (
    <div style={{ display: "grid", gridTemplateColumns: phone ? "minmax(0, 1fr)" : "210px 1fr", gap: phone ? 12 : 16, alignItems: "start" }}>
      <Card style={{ padding: 12, ...(!phone && { position: "sticky", top: 12 }) }}>
        <input value={q} onChange={(e) => { setQ(e.target.value); if (e.target.value) setSection(section === "abbr" ? "abbr" : "glossary"); }}
          placeholder="Search terms…" aria-label="Search glossary"
          style={{ width: "100%", background: UI.bg, color: UI.text, border: `1px solid ${UI.border}`, borderRadius: 6, padding: "7px 10px", fontSize: 12, marginBottom: 10 }} />
        {phone ? <Select value={section} onChange={setSection} style={{ width: "100%" }}
          options={SECTIONS.map((s) => ({ value: s.id, label: s.title + count(s.id) }))} /> : SECTIONS.map((s) => (
          <div key={s.id} onClick={() => setSection(s.id)} style={{ padding: "7px 10px", borderRadius: 6, cursor: "pointer", fontSize: 12,
            background: section === s.id ? "rgba(56,189,248,0.1)" : "transparent", color: section === s.id ? UI.accent : UI.text2 }}>
            {s.title}{count(s.id)}</div>
        ))}
      </Card>

      <Card style={{ padding: phone ? 16 : 28, maxWidth: 900, minWidth: 0 }}>
        {section === "framework" && <>
          <Label>Theory · the big picture</Label>
          <P>Ray Dalio describes the economy as a machine made of simple, repeating transactions: a buyer exchanges money or
            <b> credit</b> for goods, services or financial assets. Because one person's spending is another person's income,
            credit lets spending (and therefore income) grow faster than productivity for a while. But credit is borrowing from
            your future self: it must eventually be paid back, which then pulls spending below income. That push-and-pull creates cycles.</P>
          <H>Three forces</H>
          <P><b>1. Productivity growth</b>: the slow, steady rise in output per person from learning and innovation. Over decades it
            is what raises living standards (≈ 1-2% a year in developed economies).</P>
          <P><b>2. The short-term debt cycle</b> (≈ 5-10 years): the ordinary business cycle of expansion and recession, driven mainly
            by central banks making credit cheaper or dearer.</P>
          <P><b>3. The long-term debt cycle</b> (≈ 50-75 years): debts grow faster than incomes across many short cycles, until debt
            service becomes unbearable and the system must deleverage.</P>
          <P>Dalio's three rules of thumb: don't let debt rise faster than income; don't let income rise faster than productivity;
            do everything to raise productivity. This dashboard measures where each economy sits on forces 2 and 3, using indicators
            from forces 1-3, plus proxies for his fourth layer, the <b>big cycle of world order</b>.</P>
        </>}

        {section === "short" && <>
          <Label>Theory · short-term debt cycle</Label>
          <P><b>Expansion:</b> spending rises on easy credit; companies hire; incomes and asset prices rise.
            <b> Inflation</b> picks up when spending outruns the capacity to produce.</P>
          <P><b>Tightening:</b> the central bank raises interest rates to cool inflation. Borrowing becomes expensive, debt
            repayments eat into spending, and growth slows.</P>
          <P><b>Recession:</b> spending falls, unemployment rises, inflation falls. The central bank then cuts rates, credit becomes
            cheap again and the next expansion starts.</P>
          <H>What to watch</H>
          <P>Leading indicators (CLI, confidence, housing, jobless claims) turn first; GDP and unemployment confirm later. The yield
            curve compresses as the central bank tightens and has inverted before most US recessions. Real policy rates (policy rate
            minus inflation) show how hard the brake is pressed.</P>
        </>}

        {section === "long" && <>
          <Label>Theory · long-term debt cycle</Label>
          <P>Each short cycle tends to end with more debt than the last: policymakers prefer easing to pain, and people extrapolate
            good times. Over decades debt-to-income ratios climb, financed by falling interest rates. Eventually rates hit zero
            ("pushing on a string") and debt service ratios are too high: the <b>long-term debt cycle peaks</b>.</P>
          <H>Deleveraging and its four levers</H>
          <P><b>1. Austerity</b> (spending less) is deflationary and painful. <b>2. Debt defaults/restructuring</b> is deflationary.
            <b> 3. Redistribution</b> (taxing the haves) creates social tension. <b>4. Printing money</b> (QE, monetising debt) is
            inflationary. A <b>"beautiful deleveraging"</b> balances deflationary and inflationary levers so that nominal growth stays above
            nominal interest rates and debt burdens fall without depression or runaway inflation.</P>
          <H>How we measure it</H>
          <P>Private credit-to-GDP (BIS), the credit-to-GDP gap (deviation from trend: the BIS's crisis early-warning indicator), the debt
            service ratio, government debt and the fiscal balance. High readings mean the economy is late in its long-term cycle and more
            fragile to rate rises.</P>
        </>}

        {section === "empire" && <>
          <Label>Theory · the big cycle / changing world order</Label>
          <P>In <i>Principles for Dealing with the Changing World Order</i> (2021) Dalio traces the rise and decline of the Dutch, British
            and American empires. Rising powers excel at education, innovation, competitiveness and trade; at the peak they become the
            world's financial centre and their currency the reserve currency; decline follows from debt, internal conflict and a
            rising rival.</P>
          <P>Of his eight measures of power, this dashboard tracks the economic ones that public data covers: <b>share of world GDP
            (PPP)</b>, GDP per person, government and private debt, current-account balances and population/demographics
            (Geography and Indicators tabs). Reserve-currency shares (IMF COFER) are planned but not yet connected.</P>
        </>}

        {section === "phases" && <>
          <Label>Method · phase classification</Label>
          <P>We use the OECD's four-quadrant business-cycle method on the short-cycle score, plus two Dalio overlays:</P>
          <Formula>{`level     = short-cycle score (above or below 0)
direction = OECD CLI change over 6 months
            (if no CLI: change in GDP growth vs the previous year)

level ≥ 0 and rising   → Expansion   (→ Overheating if inflation ≥ target + 1.5pp and real policy rate < 1%)
level ≥ 0 and falling  → Slowdown
level < 0 and falling  → Contraction (→ Deleveraging if debt score ≥ 70)
level < 0 and rising   → Recovery`}</Formula>
          {Object.entries(PHASES).filter(([p]) => p !== "Insufficient data").map(([p, s]) => (
            <div key={p} style={{ display: "flex", gap: 12, padding: "8px 0", borderBottom: `1px solid ${UI.bg}` }}>
              <span style={{ width: 110, color: s.color, fontWeight: 700, fontSize: 13, flexShrink: 0 }}>{p}</span>
              <span style={{ fontSize: 12, color: "#cbd5e1", lineHeight: 1.6 }}>{s.desc}</span>
            </div>))}
          <H>Why this approach</H>
          <P>The quadrant method separates <i>where</i> activity is (above/below trend) from <i>where it is heading</i>, which is what
            matters for asset allocation. It is transparent (no black box), works the same for every region, and the OECD uses it to
            publish its own turning-point calls.</P>
        </>}

        {section === "scores" && <>
          <Label>Method · scores & formulas</Label>
          <P>Every input is scaled linearly between a "low" and a "high" reference value onto −100…+100 (and clipped), flipped
            if a higher value is worse, then combined with fixed weights:</P>
          <Formula>{`scaled_i = clip( (value_i − low_i) / (high_i − low_i) × 200 − 100 , −100, +100 )   (× −1 if inverted)
score    = Σ weight_i × scaled_i  /  Σ weight_i     (only over inputs that exist for the region)
debt score is then mapped to 0…100:  (score + 100) / 2
coverage = Σ weight of available inputs / Σ all weights`}</Formula>
          <P>Reference ranges are set to cover the normal range of each indicator across countries since 2000, so ±100 means "at the
            edge of normal". Missing inputs are skipped and the remaining weights re-normalised; the Region Detail tab shows exactly which
            inputs were used, their dates and their contribution.</P>
          {method ? Object.entries(method.weights).map(([kind, w]) => (
            <div key={kind}>
              <H>{{ short: "Short-term cycle score (-100 contracting … +100 expanding)", debt: "Debt score (0 light … 100 stretched)",
                monetary: "Monetary conditions score (-100 tight … +100 loose)" }[kind]}</H>
              <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: phone ? 11 : 12 }}>
                <thead><tr>{["Input", "Weight", "Low → High", ...(phone ? [] : ["Inverted", "Source"])].map((h, i) => (
                  <th key={h} style={{ textAlign: i ? "right" : "left", color: UI.text4, fontWeight: 500, padding: "5px 6px", borderBottom: `1px solid ${UI.border}` }}>{h}</th>))}</tr></thead>
                <tbody>{Object.entries(w).map(([k, wt]) => { const inp = method.inputs[k]; return (
                  <tr key={k}>
                    <td style={{ padding: "5px 6px", color: "#cbd5e1" }}>{inp.label}
                      {phone && <div style={{ color: UI.text3 }}>{inp.source}{inp.inverted && " · inverted"}</div>}</td>
                    <td style={{ textAlign: "right", fontFamily: UI.mono, color: UI.text }}>{Math.round(wt * 100)}%</td>
                    <td style={{ textAlign: "right", paddingLeft: phone ? 10 : 0, fontFamily: UI.mono, color: UI.text2 }}>{inp.low} → {inp.high} {inp.unit}</td>
                    {!phone && <><td style={{ textAlign: "right", color: UI.text2 }}>{inp.inverted ? "yes" : "no"}</td>
                      <td style={{ textAlign: "right", color: UI.text2 }}>{inp.source}</td></>}
                  </tr>); })}</tbody>
              </table></div>
              {WEB && kind === "monetary" && <Note>This public version leaves the US high-yield spread out, because that index is licensed for
                personal use only. The other weights fill the gap.</Note>}
            </div>)) : <P><i>{WEB ? "The weights table did not load. Reload the page to try again."
              : "Start the backend to see the live weights table (read from backend/cycle_engine.py)."}</i></P>}
          <H>Why these choices</H>
          <P><b>Short cycle:</b> the CLI is built to lead turning points, GDP vs its own 10-year average removes structural growth
            differences (China vs Japan), unemployment change captures the labour market, and the curve slope captures monetary
            pressure. <b>Debt:</b> the BIS measures are the best-tested crisis predictors; government debt and deficits capture the
            public side Dalio stresses late in the cycle. <b>Monetary:</b> real rates and the direction of policy matter more than the
            level of rates; money and credit-spread data add US financial conditions.</P>
        </>}

        {section === "rates" && <>
          <Label>Method · rates, curves and the calendar</Label>
          <H>Yield curve</H>
          <P>The curve plots government bond yields against maturity. Normally it slopes up (lenders want more to lock money away longer).
            When the central bank pushes short rates above long rates, the curve <b>inverts</b>: markets expect rates (and growth) to fall.
            The US 10Y−3M inversion has preceded every US recession since the late 1960s, with a lag of about 6-24 months.</P>
          <H>Policy and real rates</H>
          <Formula>{`real policy rate = policy rate − latest inflation     ( > 0 restrictive, < 0 stimulative )
curve slope      = 10-year yield − 3-month rate`}</Formula>
          <H>Market signal in the calendar</H>
          <Formula>{`gap = market rate − policy rate
gap ≤ −25bp → markets lean towards cuts     gap ≥ +25bp → hikes     otherwise → hold
market rate: US 2Y Treasury · euro area ECB 2Y AAA yield · others OECD 3M interbank (monthly)`}</Formula>
          <P>This is a simple, transparent proxy. Professional probabilities (CME FedWatch, OIS-implied paths) need paid market data. Meeting
            dates come from each central bank's own website and are updated once a year in <code>backend/calendar_data.py</code>.</P>
        </>}

        {section === "glossary" && <>
          <Label>Indicator glossary · {glossary.length} indicators{query && ` matching "${q}"`}</Label>
          {glossary.map(([id, i]) => (
            <div key={id} style={{ padding: "12px 0", borderBottom: `1px solid ${UI.bg}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <span style={{ fontSize: 14, fontWeight: 700, color: UI.text }}>{i.label}{i.abbr && <span style={{ color: UI.accent }}> · {i.abbr}</span>}</span>
                <span style={{ fontSize: 10, color: UI.text4, fontFamily: UI.mono }}>{i.group} · {i.unit} · {FREQ[i.freq]} · {SOURCE_NAMES[i.source]}</span>
              </div>
              <div style={{ fontSize: 12, color: "#cbd5e1", lineHeight: 1.6, marginTop: 4 }}>{i.def}</div>
              <div style={{ fontSize: 12, color: UI.text2, lineHeight: 1.6 }}><i>Why it matters:</i> {i.why}</div>
            </div>))}
        </>}

        {section === "abbr" && <>
          <Label>Abbreviations · {abbrs.length}</Label>
          {abbrs.map(([k, v]) => (
            <div key={k} style={{ display: "grid", gridTemplateColumns: "90px 1fr", gap: 12, padding: "6px 0", borderBottom: `1px solid ${UI.bg}`, fontSize: 12 }}>
              <span style={{ fontFamily: UI.mono, color: UI.accent, fontWeight: 700 }}>{k}</span><span style={{ color: "#cbd5e1" }}>{v}</span>
            </div>))}
        </>}

        {section === "sources" && <>
          <Label>Data sources</Label>
          <P>{WEB ? "All data comes from official public APIs and is downloaded once a day."
            : "All data comes from official public APIs. It is downloaded when you click REFRESH DATA, and a copy is saved, so the dashboard still works after a restart or while a source is down."}</P>
          {SOURCES_INFO.map((s) => (
            <div key={s.id} style={{ padding: "10px 0", borderBottom: `1px solid ${UI.bg}` }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: UI.text }}>{s.name}</div>
              <div style={{ fontSize: 11, color: UI.text4, fontFamily: UI.mono, margin: "2px 0 4px" }}>{s.freq}{!WEB && ` · key: ${s.key}`}</div>
              <div style={{ fontSize: 12, color: "#cbd5e1", lineHeight: 1.6 }}>{s.gives}</div>
            </div>))}
        </>}

        {section === "limits" && <>
          <Label>Limitations & caveats</Label>
          <P><b>Lags.</b> Annual data (IMF, World Bank) lags by months; the current year is an IMF estimate. BIS credit data lags about two quarters.
            Monthly OECD data lags about one month.</P>
          <P><b>Proxies.</b> There is no euro-area or emerging-market CLI; Eurozone uses "Big 4 Europe" and EM regions fall back to GDP-based momentum.
            Aggregates (World, DM, EM) have no single central bank, so they have no monetary score.</P>
          <P><b>Thresholds are judgement.</b> Reference ranges and weights are reasonable choices, documented above, not estimated
            from a model. Treat scores as a structured summary, not a forecast.</P>
          <P><b>Not investment advice.</b> This is a research and learning tool. Cycle phases describe conditions; markets often move ahead of them.</P>
        </>}
      </Card>
    </div>
  );
}
