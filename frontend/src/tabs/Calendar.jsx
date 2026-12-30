import { useMemo, useRef, useState } from "react";
import { BANKS, UI } from "../config";
import { Card, Empty, Label, Note, Pill, Title } from "../components/ui";
import { fmt, signed } from "../lib/data";
import { usePhone } from "../lib/media";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const colorOf = (id) => BANKS.find((b) => b.id === id)?.color || UI.text3;
const nice = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const dayMonth = (iso) => (iso.length > 7 ? nice(iso).replace(/^\w+, | \d{4}$/g, "") : iso); // "13 Jan"; monthly dates stay "2027-01"

function Lean({ signal }) {
  if (!signal) return <span style={{ color: UI.text4 }}>No market signal available</span>;
  if (signal.stale) return <span style={{ color: UI.text4 }}>Market rate stale ({signal.market_as_of})</span>;
  const cut = signal.gap_bp <= -25, hike = signal.gap_bp >= 25;
  const [icon, text, color] = cut ? ["▼", "Markets lean towards cuts", "#7dd3fc"] : hike ? ["▲", "Markets lean towards hikes", "#fca5a5"] : ["●", "No strong lean: hold", UI.text2];
  return (
    <span title={`${signal.instrument}: ${fmt(signal.market_rate, 2)}% (${signal.market_as_of}), ${signed(signal.gap_bp, 0)}bp vs policy rate`} style={{ color }}>
      {icon} {text} <span style={{ color: UI.text4 }}>({signed(signal.gap_bp, 0)}bp)</span>
    </span>
  );
}

function BankCard({ b, tagLabels, onPick, phone }) {
  const last = b.recent_changes?.[0];
  const nm = b.next_meeting;
  return (
    <Card style={{ padding: phone ? 12 : 16, borderTop: `3px solid ${colorOf(b.id)}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <span style={{ fontWeight: 700, color: UI.text }}>{b.short}</span>
        {!phone && <span style={{ fontSize: 10, color: UI.text4 }}>{b.name}</span>}
      </div>
      {nm ? (
        <div onClick={() => onPick({ bank: b, meeting: nm })} style={{ cursor: "pointer", margin: "10px 0" }}>
          <div style={{ fontSize: 22, fontWeight: 700, fontFamily: UI.mono, color: UI.text }}>
            {b.days_until === 0 ? "TODAY" : `${b.days_until} days`}</div>
          <div style={{ fontSize: 12, color: UI.text2 }}>{nice(nm.date)} {nm.days.includes("-") && `(meeting ${nm.days})`}</div>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 6 }}>
            {nm.tags.map((t) => <span key={t} title={tagLabels[t]} style={{ fontSize: 9, padding: "2px 6px", borderRadius: 4,
              border: `1px solid ${UI.border}`, color: UI.text2 }}>{t}</span>)}
          </div>
        </div>
      ) : <div style={{ fontSize: 12, color: UI.text3, margin: "10px 0" }}>No pre-announced meeting dates</div>}
      <div style={{ fontSize: 12, color: UI.text2, lineHeight: 1.8 }}>
        Rate: <b style={{ color: UI.text, fontFamily: UI.mono }}>{b.policy_rate ? `${fmt(b.policy_rate.value, 2)}%` : "—"}</b>
        {b.policy_rate_proxy && <span title={`BIS data unavailable: ${b.policy_rate_proxy}, ${b.policy_rate?.date}`}
          style={{ color: "#fb923c" }}> (stand-in)</span>}
        {b.policy_rate && !b.policy_rate_proxy && <span style={{ color: UI.text3 }}> ({dayMonth(b.policy_rate.date)})</span>}
        {last && <> · last move <b style={{ color: last.bps < 0 ? "#7dd3fc" : "#fca5a5" }}>{signed(last.bps, 0)}bp</b> on {nice(last.date).replace(/^\w+, /, "")}</>}
        <br /><Lean signal={b.market_signal} />
        {b.inflation != null && <><br />Inflation {fmt(b.inflation, 1)}% vs target {b.inflation_target}%</>}
      </div>
    </Card>
  );
}

export default function Calendar({ calendar, onRefreshCalendar }) {
  const [hidden, setHidden] = useState({});
  const [pick, setPick] = useState(null);
  const phone = usePhone();
  const details = useRef(null);
  const choose = (p) => {
    setPick(p);
    if (phone) details.current?.scrollIntoView({ behavior: "smooth", block: "center" }); // the details sit further down
  };
  const releases = useMemo(() => {
    const by = {};
    (calendar?.us_releases || []).forEach((r) => (by[r.label] ||= []).push(r.date));
    return Object.entries(by).map(([label, dates]) => ({ label, dates })).sort((a, b) => a.dates[0].localeCompare(b.dates[0]));
  }, [calendar]);
  const today = calendar?.today;

  const months = useMemo(() => {
    if (!today) return [];
    const d = new Date(today + "T12:00:00");
    return Array.from({ length: 13 }, (_, i) => {
      const x = new Date(d.getFullYear(), d.getMonth() + i, 1);
      return { y: x.getFullYear(), m: x.getMonth(), key: `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}` };
    });
  }, [today]);

  if (!calendar) return <Empty>Calendar not loaded: is the backend running? <button onClick={onRefreshCalendar}
    style={{ marginLeft: 8, color: UI.accent, background: "none", border: "none", cursor: "pointer" }}>Retry</button></Empty>;

  const banks = [...calendar.banks].sort((a, b) => (a.days_until ?? 9999) - (b.days_until ?? 9999));
  const upcoming = calendar.events.filter((e) => e.upcoming && !hidden[e.bank_id]).slice(0, 12);
  const sel = pick || (upcoming[0] && { bank: calendar.banks.find((b) => b.id === upcoming[0].bank_id), meeting: upcoming[0] });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {!calendar.live && <Card style={{ padding: 12, fontSize: 12, color: "#fb923c" }}>
        Meeting dates are shown; current rates and market signals appear after REFRESH DATA.</Card>}

      <div style={{ display: "grid", gridTemplateColumns: phone ? "repeat(2, minmax(0, 1fr))" : "repeat(auto-fill, minmax(230px, 1fr))", gap: phone ? 8 : 12 }}>
        {banks.map((b) => <BankCard key={b.id} b={b} tagLabels={calendar.tag_labels} onPick={choose} phone={phone} />)}
      </div>

      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <Title sub="Decision announcement days for the next 12 months. Choose a date for details.">Decision timeline</Title>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {BANKS.filter((b) => b.id !== "pboc").map((b) => <Pill key={b.id} active={!hidden[b.id]} color={b.color}
              onClick={() => setHidden({ ...hidden, [b.id]: !hidden[b.id] })}>{b.short}</Pill>)}
          </div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <div style={{ display: "grid", gridTemplateColumns: `${phone ? 58 : 70}px repeat(${months.length}, minmax(52px, 1fr))`, minWidth: 760, fontSize: 11 }}>
            <div style={PINNED} />
            {months.map((mo, i) => <div key={mo.key} style={{ textAlign: "center", color: i === 0 ? UI.accent : UI.text3,
              padding: "4px 0", borderBottom: `1px solid ${UI.border}`, fontFamily: UI.mono }}>{MONTHS[mo.m]}{mo.m === 0 || i === 0 ? ` '${String(mo.y).slice(2)}` : ""}</div>)}
            {BANKS.filter((b) => b.id !== "pboc" && !hidden[b.id]).map((b) => (
              <Row key={b.id} b={b} months={months} events={calendar.events.filter((e) => e.bank_id === b.id)}
                today={today} sel={sel} onPick={(m) => choose({ bank: calendar.banks.find((x) => x.id === b.id), meeting: m })} />
            ))}
          </div>
        </div>
        <Note>Filled box = new forecasts/projections published at that meeting; outline = regular decision.
          Faded = already happened. Tags: {Object.entries(calendar.tag_labels).map(([k, v]) => `${k} = ${v}`).join(" · ")}</Note>
      </Card>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(360px, 100%), 1fr))", gap: 16 }}>
        {sel?.bank && (
          <div ref={details}><Card style={{ borderLeft: `3px solid ${colorOf(sel.bank.id)}` }}>
            <Label>Selected decision</Label>
            <div style={{ fontSize: 18, fontWeight: 700, color: UI.text }}>{sel.bank.name}</div>
            <div style={{ fontSize: 14, color: UI.text2, marginBottom: 12 }}>{nice(sel.meeting.date)} · meeting {sel.meeting.days}</div>
            {[["When", sel.bank.announce],
              ["Published", sel.meeting.tags.map((t) => calendar.tag_labels[t]).join(", ") || "Statement only"],
              ["Afterwards", sel.bank.after],
              ["Rate decided", sel.bank.rate_name],
              ["Inflation target", `${sel.bank.inflation_target}% (${sel.bank.inflation_measure})`],
              ["Note", sel.bank.note]].filter(([, v]) => v).map(([k, v]) => (
              <div key={k} style={{ display: "grid", gridTemplateColumns: "110px 1fr", gap: 8, fontSize: 12, padding: "5px 0", borderBottom: `1px solid ${UI.bg}` }}>
                <span style={{ color: UI.text4 }}>{k}</span><span style={{ color: "#cbd5e1", lineHeight: 1.5 }}>{v}</span>
              </div>))}
            <div style={{ fontSize: 12, marginTop: 10, color: UI.text2 }}><Lean signal={sel.bank.market_signal} /></div>
            {sel.bank.market_signal && <div style={{ fontSize: 11, color: UI.text3, marginTop: 4 }}>{sel.bank.market_signal.instrument}:{" "}
              {fmt(sel.bank.market_signal.market_rate, 2)}% ({sel.bank.market_signal.market_as_of})
              {sel.bank.policy_rate && <> vs {sel.bank.policy_rate_proxy ? "stand-in" : "policy"} rate {fmt(sel.bank.policy_rate.value, 2)}%</>}</div>}
            {sel.bank.recent_changes?.length > 0 && (
              <div style={{ fontSize: 11, color: UI.text3, marginTop: 8 }}>Recent moves: {sel.bank.recent_changes.slice(0, 4)
                .map((c) => `${c.date} ${signed(c.bps, 0)}bp → ${fmt(c.to, 2)}%`).join(" · ")}</div>)}
            {sel.bank.source_url && <Note>Official schedule: <a href={sel.bank.source_url} target="_blank" rel="noreferrer" style={{ color: UI.accent }}>{new URL(sel.bank.source_url).hostname}</a></Note>}
          </Card></div>
        )}
        <Card>
          <Title sub="Next 90 days, soonest first, from the agencies' 2027 schedules and FRED. These are the numbers that move rate expectations.">Upcoming US data releases</Title>
          {releases.length ? releases.map(({ label, dates }) => (
            <div key={label} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, fontSize: 12, padding: "6px 0", borderBottom: `1px solid ${UI.bg}` }}>
              <span style={{ color: UI.text }}>{label}</span>
              <span style={{ whiteSpace: "nowrap", color: UI.text3 }}><b style={{ color: UI.text, fontWeight: 600 }}>{nice(dates[0]).replace(/ \d{4}$/, "")}</b>
                {dates.slice(1, 3).map((d) => ` · ${dayMonth(d)}`)}</span>
            </div>)) : <Note>No dates known for the next 90 days.</Note>}
        </Card>
      </div>

      <Card>
        <Label>How to read the market signal</Label>
        <div style={{ fontSize: 12, color: UI.text2, lineHeight: 1.7 }}>
          It compares a short-term market interest rate with the current policy rate. Markets price expected policy moves into
          these rates, so a market rate clearly <b>below</b> the policy rate (−25bp or more) means investors expect <b>cuts</b>,
          clearly <b>above</b> means <b>hikes</b>. US: 2-year Treasury yield. Euro area: ECB 2-year AAA yield. Others: OECD 3-month
          interbank rate (monthly). It's a rough read: term and credit premia also move these rates, and official
          probabilities (like CME FedWatch) need paid data. Treat it as a direction, not a forecast.
        </div>
      </Card>
    </div>
  );
}

// The bank names stay in view while the timeline is swiped sideways
const PINNED = { position: "sticky", left: 0, zIndex: 1, background: UI.card };

function Row({ b, months, events, today, sel, onPick }) {
  return (
    <>
      <div style={{ ...PINNED, display: "flex", alignItems: "center", gap: 6, padding: "8px 0", color: UI.text, fontWeight: 600 }}>
        <span style={{ width: 8, height: 8, borderRadius: 4, background: b.color }} />{b.short}
      </div>
      {months.map((mo) => {
        const evs = events.filter((e) => e.date.startsWith(mo.key));
        return (
          <div key={mo.key} style={{ display: "flex", gap: 3, justifyContent: "center", alignItems: "center",
            borderBottom: `1px solid ${UI.bg}`, borderLeft: `1px solid ${UI.bg}` }}>
            {evs.map((e) => {
              const past = e.date < today, active = sel?.meeting?.date === e.date && sel?.bank?.id === b.id;
              return (
                <button key={e.date} onClick={() => onPick(e)} title={`${b.short} ${e.date} ${e.tags.join(" ")}`} style={{
                  minWidth: 26, height: 24, borderRadius: 5, fontSize: 11, cursor: "pointer", fontFamily: UI.mono,
                  border: `1px solid ${active ? "#f8fafc" : b.color}`, opacity: past ? 0.35 : 1,
                  background: e.tags.some((t) => t !== "PC") ? b.color : "transparent",
                  color: e.tags.some((t) => t !== "PC") ? "#0b1220" : UI.text,
                }}>{+e.date.slice(8)}</button>
              );
            })}
          </div>
        );
      })}
    </>
  );
}
