"""
End-to-end offline test: full refresh on fake data, then check every endpoint.

    cd backend
    python -m tests.test_offline
"""
import json
import os
import sys
import tempfile
from pathlib import Path

os.environ.setdefault("FRED_API_KEY", "offline-test")
os.environ["DASHBOARD_DATA_DIR"] = tempfile.mkdtemp(prefix="dashboard-test-")  # never touch real saved data

from fastapi.testclient import TestClient

import main
from connectors import common
from tests import fake_sources
from tests.fake_sources import install

common.RETRY_BASE_DELAY = 0  # no real waiting between retries in tests


def run() -> int:
    install(main)
    c = TestClient(main.app)
    failures = []

    def check(cond, msg):
        print(("  ok   " if cond else "  FAIL ") + msg)
        if not cond:
            failures.append(msg)

    print("calendar before refresh")
    cal = c.get("/api/calendar").json()
    fed27 = [e["date"] for e in cal["events"] if e["bank_id"] == "fed" and e["date"].startswith("2027")]
    check(len(fed27) == 7 and "2027-10-27" not in fed27, "Fed: seven 2027 decisions, no strategy-only October meeting")
    check(len(cal["banks"]) == 8 and not cal["live"], "8 banks listed, not live yet")

    print("refresh")
    c.post("/api/refresh")
    h = c.get("/api/health").json()
    check(h["last_error"] is None, f"no refresh error ({h['last_error']})")
    print("  warnings:", h["warnings"] or "none")

    scores = c.get("/api/cycle-scores").json()["scores"]
    check(len(scores) == 11, "11 regions scored")
    for region, s in scores.items():
        cov = s["coverage"]
        print(f"  {region:9s} {s['cycle_phase']:13s} short={s['short_cycle_score']} debt={s['long_debt_score']} "
              f"mon={s['monetary_score']}  coverage s/d/m={cov['short']}/{cov['debt']}/{cov['monetary']}")
        check(s["short_cycle_score"] is not None, f"{region}: short score exists")
        check(s["long_debt_score"] is not None, f"{region}: debt score exists (was 0 for non-US before)")

    raw = {k: c.get(f"/api/raw/{k}").json() for k in main.SOURCES}
    check("2027" not in max(o["date"] for o in raw["imf"]["us"]["gdp_growth"]["data"]), "IMF forecasts beyond this year dropped")
    check("world" in raw["wb"] and raw["wb"]["world"]["population"]["data"], "World Bank 1W relabel mapped to world")
    check(raw["wb"]["eurozone"]["youth_unemployment"]["data"], "World Bank XC relabel mapped to eurozone")
    check(raw["oecd"]["cli"]["eurozone"]["cli_amplitude_adjusted"]["area"] == "G4E", "Eurozone CLI falls back to G4E")
    check(raw["oecd"]["cli"]["eurozone"]["business_confidence"]["area"] == "EA20", "Eurozone confidence uses EA20")
    check(len(raw["fred"]["us_curve"]) == 11 and raw["fred"]["us_curve"]["10Y"]["data"], "US curve has 11 maturities")
    check(raw["ecb"]["ea_curve"]["10Y"]["data"], "ECB curve parsed (quoted commas in CSV ok)")
    check(raw["bis"]["us"]["policy_rate_changes"], "BIS rate decisions detected")
    check(raw["fred"]["releases"]["events"] and all("H.4.1" not in e["official_name"] for e in raw["fred"]["releases"]["events"]),
          "US release calendar filtered to watched releases")
    check(len({e["label"] for e in raw["fred"]["releases"]["events"]}) == 5, "watched releases found beyond FRED's 1000-row limit")

    geo = c.get("/api/geo").json()
    check(len(geo["indicators"]) >= 10 and "EURO" not in geo["indicators"]["gdp_growth"], "geo: countries only, no groups")
    check("UZB" in geo["indicators"]["govt_debt"], "geo: all countries present")

    cal = c.get("/api/calendar").json()
    fed = next(b for b in cal["banks"] if b["id"] == "fed")
    check(cal["live"] and fed["policy_rate"] and fed["market_signal"], "calendar enriched with live rate + signal")
    print("  Fed:", fed["next_meeting"], "| rate", fed["policy_rate"], "| signal", fed["market_signal"])
    boe = next(b for b in cal["banks"] if b["id"] == "boe")
    check(boe["market_signal"] is None or boe["market_signal"]["stale"], "UK stale 3M rate flagged as stale")

    region = c.get("/api/region/eurozone").json()
    check(region["cycle_scores"]["inputs"]["debt"], "region detail lists debt inputs")
    check(any("DataMapper" in n for n in h.get("notes", [])), "health notes say which IMF route was used")

    print("IMF blocked (what happened on 20 Dec 2026) -> SDMX fallback")
    from tests import fake_sources
    fake_sources.IMF_BLOCKED = True
    c.post("/api/refresh")
    h = c.get("/api/health").json()
    print("  warnings:", h["warnings"] or "none", "| notes:", h["notes"])
    check(not any(w.startswith("IMF") for w in h["warnings"]), "no IMF warning when DataMapper is blocked")
    check(any("SDMX" in n for n in h["notes"]), "health notes report the SDMX fallback")
    imf = c.get("/api/raw/imf").json()
    check(imf["world"]["govt_debt"]["data"] and imf["dm"]["gdp_growth"]["data"], "aggregates mapped from G001 / G110 codes")
    check(imf["us"]["govt_revenue"]["data"], "revenue mapped from GGR_NGDP")
    check("household_debt" not in imf["us"], "debt-database series simply absent (not an error)")
    check(max(o["date"] for o in imf["us"]["gdp_growth"]["data"]) <= str(__import__("datetime").date.today().year), "forecast years dropped on SDMX route")
    geo = c.get("/api/geo").json()
    check("USA" in geo["indicators"]["gdp_growth"] and "G001" not in geo["indicators"]["gdp_growth"], "geo has countries, not groups")
    scores = c.get("/api/cycle-scores").json()["scores"]
    check(all(s["long_debt_score"] is not None for s in scores.values()), "every region still gets a debt score")
    fake_sources.IMF_BLOCKED = False

    print("BIS API v2 is the main route")
    fake_sources.BIS_REQUESTS.clear()
    c.post("/api/refresh")
    h = c.get("/api/health").json()
    check("BIS data via API v2" in h["notes"], f"health note says BIS came via API v2 ({h['notes']})")
    check(set(fake_sources.BIS_REQUESTS) == {"v2"}, "no API v1 requests when v2 works")
    v2 = c.get("/api/raw/bis").json()
    check(v2["us"]["private_credit_gdp"]["data"] and v2["switzerland"]["policy_rate"]["data"]
          and v2["us"]["policy_rate_changes"], "v2 CSV (labels, BOM, attribute rows) parsed: credit, rates, decisions")

    print("BIS API v2 down, v1 up -> automatic switch to v1")
    fake_sources.BIS_V2_DOWN = True
    fake_sources.BIS_REQUESTS.clear()
    c.post("/api/refresh")
    h = c.get("/api/health").json()
    print("  notes:", h["notes"])
    check(not any(w.startswith("BIS") for w in h["warnings"]), "no BIS warning when v1 covers for v2")
    check(any("used API v1 instead" in n for n in h["notes"]), "health note explains the v1 fallback")
    v1 = c.get("/api/raw/bis").json()
    same = all(v1[r][f]["data"][:5] == v2[r][f]["data"][:5]
               for r, f in [("us", "private_credit_gdp"), ("uk", "credit_gap"), ("japan", "dsr"), ("eurozone", "policy_rate")])
    check(same, "v1 and v2 give identical numbers")
    fake_sources.BIS_V2_DOWN = False

    print("BIS blip: one 503, then fine -> retry should hide it")
    c.post("/api/refresh")  # a clean refresh first, so a complete BIS copy is saved
    fake_sources.BIS_FLAKY = 1
    c.post("/api/refresh")
    h = c.get("/api/health").json()
    check(not any(w.startswith("BIS") for w in h["warnings"]), f"retry absorbed a single 503 ({h['warnings']})")
    check((main.LAST_GOOD / "bis.json").exists(), "last good BIS copy saved to disk")

    print("BIS down (what happened on 25 Dec 2026), saved copy available")
    fake_sources.BIS_DOWN = True
    c.post("/api/refresh")
    h = c.get("/api/health").json()
    print("  warnings:", h["warnings"])
    check(any("BIS unavailable this refresh" in w and "last successful refresh" in w for w in h["warnings"]),
          "warning says BIS data comes from the last successful refresh")
    check(not any("0 of" in w for w in h["warnings"]), "no '0 of N series' warning when a saved copy is used")
    bis = c.get("/api/raw/bis").json()
    check(bis["us"]["private_credit_gdp"]["data"] and not bis["us"]["policy_rate"].get("proxy"), "saved BIS credit + real policy rates used")
    scores = c.get("/api/cycle-scores").json()["scores"]
    check(any(i["key"] == "credit_gap" for i in scores["us"]["inputs"]["debt"]), "debt score still uses BIS credit gap")

    print("BIS API down, its download files online (30 Dec 2026)")
    fake_sources.BIS_FILES = True
    c.post("/api/refresh")
    h = c.get("/api/health").json()
    print("  notes:", h["notes"])
    check(not any("BIS" in w for w in h["warnings"]), "no BIS warning when the files cover for the API")
    check(any("used the BIS download files of 2026-12-22" in n for n in h["notes"]), "health note names the files and their date")
    check(c.get("/api/raw/bis").json() == v2, "files and API v2 give identical data, in every series")
    fake_sources.BIS_FILES = False

    print("BIS down and nothing saved -> OECD overnight rate stands in for policy rates")
    (main.LAST_GOOD / "bis.json").unlink()
    c.post("/api/refresh")
    h = c.get("/api/health").json()
    print("  warnings:", h["warnings"])
    check(any("stand-in" in w for w in h["warnings"]), "warning explains the policy-rate stand-in")
    bis = c.get("/api/raw/bis").json()
    check(bis["us"]["policy_rate"].get("proxy") and bis["switzerland"]["policy_rate"]["data"], "policy rates filled from OECD")
    cal = c.get("/api/calendar").json()
    fed = next(b for b in cal["banks"] if b["id"] == "fed")
    check(fed["policy_rate"] and fed["policy_rate_proxy"], "calendar shows the stand-in rate and flags it")
    scores = c.get("/api/cycle-scores").json()["scores"]
    check(any(i["key"] == "real_policy_rate" for i in scores["eurozone"]["inputs"]["monetary"]), "monetary score still has a real policy rate")
    check(not (main.LAST_GOOD / "bis.json").exists(), "stand-in rates are never saved as BIS data")
    fake_sources.BIS_DOWN = False

    print("US data releases: official 2027 schedule where FRED has no dates yet")
    from datetime import date
    from calendar_data import US_RELEASES, us_releases
    from connectors.fred import WATCHED_RELEASES
    check(len(US_RELEASES) == 9 * 12 and all(date.fromisoformat(e["date"]).weekday() < 5 for e in US_RELEASES),
          "nine releases, twelve dates each, all on weekdays")
    check({e["label"] for e in US_RELEASES} <= set(WATCHED_RELEASES.values()), "labels match the ones used for FRED")
    day = date(2026, 12, 30)
    plan = [(e["date"], e["label"]) for e in us_releases([], day)]
    check(plan[0] == ("2027-01-05", "Job openings (JOLTS)") and ("2027-01-08", "Jobs report (payrolls, unemployment)") in plan
          and ("2027-01-13", "CPI inflation") in plan and plan[-1][0] <= "2027-03-30", "next 90 days, in date order")
    moved = [(e["date"], e["label"]) for e in us_releases([{"date": "2027-01-20", "label": "CPI inflation"}], day)]
    check(("2027-01-20", "CPI inflation") in moved and ("2027-01-13", "CPI inflation") not in moved
          and ("2027-02-11", "CPI inflation") in moved, "a date moved in FRED replaces the planned one; later months stay")

    print("Restart: saved data is loaded at startup")
    c.post("/api/refresh")
    main.cache.clear(); main._notes.clear()
    main._load_saved()
    s2 = c.get("/api/cycle-scores")
    check(s2.status_code == 200 and len(s2.json()["scores"]) == 11, "scores available right after restart, before any refresh")
    check(any("Showing data saved" in n for n in c.get("/api/health").json()["notes"]), "health note says data is from the saved copy")

    print("FRED refuses one series: the error is reported without the API key")
    fake_sources.FRED_REFUSES = {"UNRATE"}
    c.post("/api/refresh")
    text = c.get("/api/raw/fred").text
    check("HTTPStatusError" in text and "api_key=***" in text, "the refused series says why")
    check("offline-test" not in text + c.get("/api/health").text, "the key appears nowhere in the answers")
    check("offline-test" not in (main.LAST_GOOD / "fred.json").read_text(), "nor in the saved copy")
    fake_sources.FRED_REFUSES = set()

    print("Public web version: data files")
    import export_site
    from connectors.fred import PERSONAL_USE_ONLY
    site = Path(tempfile.mkdtemp(prefix="dashboard-site-")) / "data"
    check(export_site.build(site) == 0, "export succeeds")
    files = {p.stem: p.read_text() for p in site.glob("*.json")}
    check(set(files) == {"health", "cycle-scores", "calendar", "methodology", "geo", *(f"raw-{k}" for k in main.SOURCES)},
          "one file for every endpoint the frontend reads")
    fred, scores = json.loads(files["raw-fred"]), json.loads(files["cycle-scores"])["scores"]
    used = {i["key"] for s in scores.values() for kind in s["inputs"].values() for i in kind}
    check(not set(PERSONAL_USE_ONLY) & set(fred) and not set(PERSONAL_USE_ONLY) & used,
          "series licensed for personal use are absent from the data and from the scores")
    check(fred["cpi_yoy"]["data"] and scores["us"]["monetary_score"] is not None, "all other US data is there")
    check(not any("offline-test" in t for t in files.values()), "the FRED key is in none of the files")

    print("Public web version: every source down -> yesterday's site must survive")
    for p in main.LAST_GOOD.glob("*.json"):
        p.unlink()
    main.cache.clear()
    before = {p: p.stat().st_mtime_ns for p in site.glob("*.json")}
    fake_sources.ALL_DOWN = True
    check(export_site.build(site) == 1, "export stops with an error")
    check(before == {p: p.stat().st_mtime_ns for p in site.glob("*.json")}, "no file was touched")
    fake_sources.ALL_DOWN = False
    print("\nRESULT:", "ALL PASSED" if not failures else f"{len(failures)} FAILED")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(run())
