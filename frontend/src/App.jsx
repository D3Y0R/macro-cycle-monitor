// App shell: header, status bar, tabs, and all data loading.
// Each tab lives in src/tabs/, shared pieces in src/components/ and src/lib/.
import { useCallback, useEffect, useRef, useState } from "react";
import { API_BASE, REGIONS, REPO_URL, UI, WEB } from "./config";
import { Empty, Label, RegionCard, RegionStrip, StatusBar } from "./components/ui";
import { getJSON, withToday } from "./lib/data";
import { PHONE, usePhone } from "./lib/media";
import { MOCK_SCORES } from "./lib/mock";
import Overview from "./tabs/Overview";
import Indicators from "./tabs/Indicators";
import Geography from "./tabs/Geography";
import Rates from "./tabs/Rates";
import Calendar from "./tabs/Calendar";
import Leading from "./tabs/Leading";
import RegionDetail from "./tabs/RegionDetail";
import Theory from "./tabs/Theory";

const TABS = [
  ["overview", "Overview"], ["indicators", "Indicators"], ["geography", "Geography"], ["rates", "Rates & Curves"],
  ["calendar", "Calendar"], ["leading", "Leading Indicators"], ["detail", "Region Detail"], ["theory", "Theory & Glossary"],
];
const WITH_SIDEBAR = new Set(["overview", "detail"]);
const SOURCES = ["fred", "wb", "imf", "oecd", "bis", "ecb"];
const loadRaw = () => Promise.all(SOURCES.map((k) => getJSON(`/raw/${k}`)));

// Every tab has its own link (…/#calendar), so it can be shared and the phone's Back gesture works
const tabFromLink = () => {
  const id = window.location.hash.slice(1);
  return TABS.some(([t]) => t === id) ? id : "overview";
};
const openTab = (id) => { window.location.hash = id; };

const CSS = `
  :root { --page: 24px; --card: 20px; --pill: 5px 11px; --pill-text: 11px; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html { background: ${UI.bg}; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
  ::-webkit-scrollbar { width: 6px; height: 6px; } ::-webkit-scrollbar-track { background: ${UI.card}; }
  ::-webkit-scrollbar-thumb { background: ${UI.border}; border-radius: 4px; }
  button, input, select { font-family: inherit; }
  button:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid ${UI.accent}; outline-offset: 2px; }
  @media ${PHONE} {
    :root { --page: 14px; --card: 14px; --pill: 8px 12px; --pill-text: 12px; }
    input, select { font-size: 16px !important; } /* any smaller and an iPhone zooms in when you tap the field */
    .swipe { scrollbar-width: none; } .swipe::-webkit-scrollbar { display: none; }
  }`;

export default function App() {
  const [scores, setScores] = useState(MOCK_SCORES);
  const [usingMock, setUsingMock] = useState(true);
  const [raw, setRaw] = useState(null);
  const [geo, setGeo] = useState(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [calendar, setCalendar] = useState(null);
  const [status, setStatus] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [tab, setTab] = useState(tabFromLink);
  const [region, setRegion] = useState("world");
  const [failed, setFailed] = useState(false); // web version only: the data files could not be read
  const phone = usePhone();
  const above = useRef(null);
  const tabBar = useRef(null);
  const loadedAt = useRef(0);

  const loadCalendar = useCallback(async () => setCalendar(withToday(await getJSON("/calendar"))), []);

  const loadAll = useCallback(async () => {
    const early = WEB ? loadRaw() : null; // plain files: start every download at once
    const [h, s] = await Promise.all([getJSON("/health"), getJSON("/cycle-scores")]);
    setFailed(!s?.scores);
    if (h || !WEB) setStatus(h);
    if (s?.scores) {
      const payloads = await (early || loadRaw());
      setRaw(Object.fromEntries(SOURCES.map((k, i) => [k, payloads[i] || {}])));
      setScores(s.scores);
      setUsingMock(false);
      setGeo(null); // reload lazily
      loadedAt.current = Date.now();
    }
    loadCalendar();
  }, [loadCalendar]);

  useEffect(() => { loadAll(); }, [loadAll]);

  // An app opened from the Home Screen can stay in memory for days: fetch the new day's data on return
  useEffect(() => {
    if (!WEB) return undefined;
    const onReturn = () => {
      if (document.visibilityState === "visible" && Date.now() - loadedAt.current > 3600e3) loadAll();
    };
    document.addEventListener("visibilitychange", onReturn);
    return () => document.removeEventListener("visibilitychange", onReturn);
  }, [loadAll]);

  useEffect(() => {
    const follow = () => setTab(tabFromLink());
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);

  // On a phone the tab bar stays on screen: centre the open tab in it and start the tab at its top
  useEffect(() => {
    if (!phone) return;
    const bar = tabBar.current, btn = bar?.querySelector('[aria-current="page"]');
    if (btn) bar.scrollTo({ left: btn.offsetLeft - (bar.clientWidth - btn.offsetWidth) / 2, behavior: "smooth" });
    const top = above.current?.offsetHeight || 0;
    if (window.scrollY > top) window.scrollTo(0, top);
  }, [tab, phone]);

  // The world-map data is large (~190 countries x 15 indicators): fetch only when the tab opens
  useEffect(() => {
    if (tab === "geography" && !usingMock && !geo && !geoLoading) {
      setGeoLoading(true);
      getJSON("/geo").then((g) => { setGeo(g); setGeoLoading(false); });
    }
  }, [tab, usingMock, geo, geoLoading]);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await fetch(`${API_BASE}/refresh`, { method: "POST" }).catch(() => null);
    let tries = 0;
    const poll = setInterval(async () => {
      tries++;
      const h = await getJSON("/health");
      setStatus(h);
      if (!h || !h.is_refreshing || tries > 90) {
        clearInterval(poll);
        await loadAll();
        setIsRefreshing(false);
      }
    }, 2000);
  }, [loadAll]);

  // The web version never shows demo numbers: it waits for the data, or says that it did not load
  const waiting = WEB && usingMock && tab !== "theory";
  const sidebar = WITH_SIDEBAR.has(tab) && !waiting;

  return (
    <div style={{ minHeight: "100vh", background: UI.bg, color: UI.text, fontFamily: "'DM Sans', sans-serif" }}>
      <style>{CSS}</style>

      <div ref={above}>
        <header style={{ padding: phone ? "14px var(--page) 10px" : "16px var(--page)", display: "flex", alignItems: "center",
          gap: phone ? 10 : 20, flexWrap: "wrap", borderBottom: `1px solid ${UI.card}` }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700, fontFamily: UI.mono, color: "#f1f5f9" }}>MACRO CYCLE MONITOR</div>
            <div style={{ fontSize: 10, color: UI.text4, letterSpacing: "0.15em", marginTop: 2 }}>
              DALIO FRAMEWORK · {new Date().toDateString().toUpperCase()}</div>
          </div>
          {usingMock && !WEB && <div style={{ marginLeft: "auto", fontSize: 10, background: "#431407", color: "#fb923c", padding: "4px 10px",
            borderRadius: 4, border: "1px solid #7c2d12", fontFamily: UI.mono }}>⚠ DEMO DATA · click REFRESH DATA for live data</div>}
          {WEB && REPO_URL && <a href={REPO_URL} target="_blank" rel="noreferrer" style={{ marginLeft: "auto", fontSize: 12, color: UI.accent }}>
            {phone ? "GitHub" : "Source code on GitHub"}</a>}
        </header>

        <StatusBar status={status} onRefresh={handleRefresh} isRefreshing={isRefreshing} usingMock={usingMock} phone={phone} />
      </div>

      <nav ref={tabBar} className="swipe" style={{ display: "flex", gap: 2, padding: "0 var(--page)", borderBottom: `1px solid ${UI.card}`,
        overflowX: "auto", flexWrap: phone ? "nowrap" : "wrap", ...(phone && { position: "sticky", top: 0, zIndex: 20, padding: "0 4px", background: UI.bg, borderBottomColor: UI.border }) }}>
        {TABS.map(([id, label]) => (
          <button key={id} onClick={() => openTab(id)} aria-current={tab === id ? "page" : undefined} style={{
            padding: phone ? "14px 10px" : "11px 14px", background: "none", border: "none", whiteSpace: "nowrap",
            borderBottom: `2px solid ${tab === id ? UI.accent : "transparent"}`, color: tab === id ? UI.accent : phone ? UI.text2 : UI.text4,
            cursor: "pointer", fontSize: 11, fontFamily: UI.mono, letterSpacing: "0.08em", textTransform: "uppercase" }}>{label}</button>
        ))}
      </nav>

      <main style={{ padding: phone ? "14px var(--page) 20px" : "20px var(--page)", display: "flex", gap: 20, maxWidth: 1680 }}>
        {sidebar && !phone && (
          <aside style={{ width: 240, flexShrink: 0 }}>
            {["Global", "Developed", "Emerging"].map((g) => (
              <div key={g} style={{ marginBottom: 16 }}>
                <Label>{g === "Global" ? "Global" : `${g} markets`}</Label>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {Object.keys(REGIONS).filter((r) => REGIONS[r].group === g).map((r) => (
                    <RegionCard key={r} region={r} data={scores[r]} onClick={setRegion} selected={region === r} />))}
                </div>
              </div>
            ))}
          </aside>
        )}
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: phone ? 12 : 16 }}>
          {sidebar && phone && <RegionStrip scores={scores} region={region} onPick={setRegion} />}
          {waiting && <Empty>{failed
            ? <>The data did not load. Check your connection, then <button onClick={loadAll} style={{ color: UI.accent, background: "none",
                border: "none", fontSize: "inherit", textDecoration: "underline", cursor: "pointer" }}>try again</button>.</>
            : "Loading the latest data…"}</Empty>}
          {!waiting && <>
            {tab === "overview" && <Overview region={region} data={scores[region]} usingMock={usingMock} onOpenDetail={() => openTab("detail")} />}
            {tab === "indicators" && <Indicators raw={raw} usingMock={usingMock} />}
            {tab === "geography" && <Geography geo={geo} raw={raw} usingMock={usingMock} loading={geoLoading} />}
            {tab === "rates" && <Rates raw={raw} scores={scores} usingMock={usingMock} />}
            {tab === "calendar" && <Calendar calendar={calendar} onRefreshCalendar={loadCalendar} />}
            {tab === "leading" && <Leading raw={raw} usingMock={usingMock} />}
            {tab === "detail" && <RegionDetail region={region} data={scores[region]} usingMock={usingMock} />}
            {tab === "theory" && <Theory />}
          </>}
        </div>
      </main>

      <Footer />
    </div>
  );
}

// Each source asks to be named; the links lead to its own terms.
const CREDITS = [
  ["FRED®, Federal Reserve Bank of St. Louis", "https://fred.stlouisfed.org/docs/api/terms_of_use.html"],
  ["International Monetary Fund (World Economic Outlook, Fiscal Monitor, Global Debt Database)", "https://www.imf.org/en/About/copyright-and-terms"],
  ["The World Bank (World Development Indicators, CC BY 4.0)", "https://data.worldbank.org/summary-terms-of-use"],
  ["OECD Data Explorer (CC BY 4.0)", "https://www.oecd.org/en/about/terms-conditions.html"],
  ["BIS Data Portal", "https://www.bis.org/terms_statistics.htm"],
  ["ECB statistics", "https://www.ecb.europa.eu/stats/ecb_statistics/governance_and_quality_framework/html/usage_policy.en.html"],
];

function Footer() {
  const link = { color: UI.text2 };
  return (
    <footer style={{ padding: "14px var(--page) 22px", borderTop: `1px solid ${UI.card}`, color: UI.text3, fontSize: 11, lineHeight: 1.7 }}>
      Sources: {CREDITS.map(([name, url], i) => (
        <span key={url}>{i ? " · " : ""}<a href={url} target="_blank" rel="noreferrer" style={link}>{name}</a></span>))}.{" "}
      {WEB ? "Downloaded once a day from their public APIs." : "Fetched live from their public APIs; each source's own terms apply."}{" "}
      Scores, phases and rates of change are this project's own calculations from that data, and none of the sources endorses it.<br />
      This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis.{" "}
      Users of FRED data are bound by the{" "}
      <a href="https://fred.stlouisfed.org/docs/api/terms_of_use.html" target="_blank" rel="noreferrer" style={link}>FRED® API Terms of Use</a>.{" "}
      For education and research only; not investment advice.
    </footer>
  );
}
