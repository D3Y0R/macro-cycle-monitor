// App shell: header, status bar, tabs, and all data loading.
// Each tab lives in src/tabs/, shared pieces in src/components/ and src/lib/.
import { useCallback, useEffect, useState } from "react";
import { API_BASE, REGIONS, UI } from "./config";
import { Label, RegionCard, StatusBar } from "./components/ui";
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

const getJSON = (path) => fetch(`${API_BASE}${path}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);

export default function App() {
  const [scores, setScores] = useState(MOCK_SCORES);
  const [usingMock, setUsingMock] = useState(true);
  const [raw, setRaw] = useState(null);
  const [geo, setGeo] = useState(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [calendar, setCalendar] = useState(null);
  const [status, setStatus] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [tab, setTab] = useState("overview");
  const [region, setRegion] = useState("world");

  const loadCalendar = useCallback(async () => setCalendar(await getJSON("/calendar")), []);

  const loadAll = useCallback(async () => {
    const [h, s] = await Promise.all([getJSON("/health"), getJSON("/cycle-scores")]);
    setStatus(h);
    if (s?.scores) {
      const payloads = await Promise.all(SOURCES.map((k) => getJSON(`/raw/${k}`)));
      setRaw(Object.fromEntries(SOURCES.map((k, i) => [k, payloads[i] || {}])));
      setScores(s.scores);
      setUsingMock(false);
      setGeo(null); // reload lazily
    }
    loadCalendar();
  }, [loadCalendar]);

  useEffect(() => { loadAll(); }, [loadAll]);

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

  return (
    <div style={{ minHeight: "100vh", background: UI.bg, color: UI.text, fontFamily: "'DM Sans', sans-serif" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&family=Space+Mono:wght@400;700&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 6px; height: 6px; } ::-webkit-scrollbar-track { background: ${UI.card}; }
        ::-webkit-scrollbar-thumb { background: ${UI.border}; border-radius: 4px; }
        button:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid ${UI.accent}; outline-offset: 2px; }
      `}</style>

      <header style={{ padding: "16px 24px", display: "flex", alignItems: "center", gap: 20, borderBottom: `1px solid ${UI.card}` }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 700, fontFamily: UI.mono, color: "#f1f5f9" }}>MACRO CYCLE MONITOR</div>
          <div style={{ fontSize: 10, color: UI.text4, letterSpacing: "0.15em", marginTop: 2 }}>
            DALIO FRAMEWORK · {new Date().toDateString().toUpperCase()}</div>
        </div>
        {usingMock && <div style={{ marginLeft: "auto", fontSize: 10, background: "#431407", color: "#fb923c", padding: "4px 10px",
          borderRadius: 4, border: "1px solid #7c2d12", fontFamily: UI.mono }}>⚠ DEMO DATA · click REFRESH DATA for live data</div>}
      </header>

      <StatusBar status={status} onRefresh={handleRefresh} isRefreshing={isRefreshing} usingMock={usingMock} />

      <nav style={{ display: "flex", gap: 2, padding: "0 24px", borderBottom: `1px solid ${UI.card}`, overflowX: "auto" }}>
        {TABS.map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)} style={{
            padding: "11px 14px", background: "none", border: "none", whiteSpace: "nowrap",
            borderBottom: `2px solid ${tab === id ? UI.accent : "transparent"}`, color: tab === id ? UI.accent : UI.text4,
            cursor: "pointer", fontSize: 11, fontFamily: UI.mono, letterSpacing: "0.08em", textTransform: "uppercase" }}>{label}</button>
        ))}
      </nav>

      <main style={{ padding: "20px 24px", display: "flex", gap: 20, maxWidth: 1680 }}>
        {WITH_SIDEBAR.has(tab) && (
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
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }}>
          {tab === "overview" && <Overview region={region} data={scores[region]} usingMock={usingMock} onOpenDetail={() => setTab("detail")} />}
          {tab === "indicators" && <Indicators raw={raw} usingMock={usingMock} />}
          {tab === "geography" && <Geography geo={geo} raw={raw} usingMock={usingMock} loading={geoLoading} />}
          {tab === "rates" && <Rates raw={raw} scores={scores} usingMock={usingMock} />}
          {tab === "calendar" && <Calendar calendar={calendar} onRefreshCalendar={loadCalendar} />}
          {tab === "leading" && <Leading raw={raw} usingMock={usingMock} />}
          {tab === "detail" && <RegionDetail region={region} data={scores[region]} usingMock={usingMock} />}
          {tab === "theory" && <Theory />}
        </div>
      </main>

      <footer style={{ padding: "14px 24px 22px", borderTop: `1px solid ${UI.card}`, color: UI.text4, fontSize: 11, lineHeight: 1.6 }}>
        Data: FRED, World Bank, IMF, OECD, BIS and ECB, fetched live from their public APIs; each source's own terms apply.{" "}
        This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis.{" "}
        Users of FRED data are bound by the{" "}
        <a href="https://fred.stlouisfed.org/docs/api/terms_of_use.html" target="_blank" rel="noreferrer" style={{ color: UI.text4 }}>FRED® API Terms of Use</a>.{" "}
        For education and research only; not investment advice.
      </footer>
    </div>
  );
}
