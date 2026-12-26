"""
Dalio Cycle Dashboard: FastAPI backend
Run: uvicorn main:app --reload --port 8000

Flow: POST /api/refresh -> every connector downloads its data in parallel ->
cycle scores are computed -> everything is cached in memory for the frontend.

Resilience: each source's last successful download is saved in backend/data/last_good/.
If a source is down during a refresh (e.g. the BIS on 25 Dec 2026), its saved copy is
used instead and the status bar says so. Saved data is also loaded when the backend
starts, so the dashboard shows real data straight away after a restart.
"""
import asyncio
import json
import os
from contextlib import asynccontextmanager
from datetime import date, datetime
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv

# Read backend/.env (FRED_API_KEY lives there) BEFORE the connectors are used.
load_dotenv(Path(__file__).parent / ".env")

from fastapi import BackgroundTasks, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from calendar_data import BANKS, TAG_LABELS
from connectors.bis import BISConnector
from connectors.ecb import ECBConnector
from connectors.fred import FREDConnector
from connectors.imf import IMFConnector
from connectors.oecd import OECDConnector
from connectors.worldbank import WorldBankConnector
from cycle_engine import INFLATION_TARGET, INPUTS, WEIGHTS, score_region

DATA_DIR = Path(os.environ.get("DASHBOARD_DATA_DIR") or Path(__file__).parent / "data")
LAST_GOOD = DATA_DIR / "last_good"


@asynccontextmanager
async def lifespan(_app):
    _load_saved()  # show the last good data immediately after a restart
    yield


app = FastAPI(title="Dalio Cycle Dashboard API",
              description="Macro cycle data from FRED, World Bank, IMF, OECD, BIS and ECB",
              version="2.2.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

REGIONS = ["world", "us", "eurozone", "china", "japan", "uk", "dm", "em", "em_asia", "em_latam", "em_emea"]
SOURCES = {"fred": "FRED", "wb": "WorldBank", "imf": "IMF", "oecd": "OECD", "bis": "BIS", "ecb": "ECB"}

# ── Cache and refresh state (kept until the next refresh; saved copies live on disk) ─
cache: dict = {}
_refresh_lock = asyncio.Lock()
_last_refresh: Optional[datetime] = None
_is_refreshing = False
_last_error: Optional[str] = None
_warnings: list[str] = []
_notes: list[str] = []   # informational, not failures (e.g. which IMF route was used)


def _series_stats(node) -> tuple[int, int, Optional[str]]:
    """Walk a connector payload: (series with data, total series, first error).
    A "series" is any dict holding a list under "data"."""
    if isinstance(node, dict):
        if node.get("proxy"):
            return 0, 0, None  # a stand-in from another source: not counted as this source's data
        if isinstance(node.get("data"), list):
            err = node.get("error") if not node["data"] else None
            return (1 if node["data"] else 0), 1, err
        ok = tot = 0
        first_err = node.get("error") if isinstance(node.get("error"), str) else None
        for v in node.values():
            o, t, e = _series_stats(v)
            ok, tot, first_err = ok + o, tot + t, first_err or e
        return ok, tot, first_err
    return 0, 0, None


async def fetch_all_data() -> dict:
    """Download from all sources. One failing source never blocks the others:
    each failure becomes a warning (shown by /api/health and in the status bar)."""
    global _warnings, _notes
    _warnings, _notes = [], []

    async def _empty() -> dict:
        return {}

    try:
        fred_task = FREDConnector().fetch_all()
    except ValueError as e:  # no key: skip FRED only
        _warnings.append(f"FRED skipped: {e}")
        fred_task = _empty()

    imf = IMFConnector()
    bis = BISConnector()
    results = await asyncio.gather(
        fred_task,
        WorldBankConnector().fetch_all(),
        imf.fetch_all(),
        OECDConnector().fetch_all(),
        bis.fetch_all(),
        ECBConnector().fetch_all(),
        return_exceptions=True,
    )
    raw = {}
    for key, result in zip(SOURCES, results):
        if isinstance(result, Exception):
            print(f"[{SOURCES[key]}] ERROR: {result}")
            _warnings.append(f"{SOURCES[key]} failed: {type(result).__name__}: {str(result)[:150]}")
            raw[key] = {}
        else:
            raw[key] = result
    raw["geo"] = getattr(imf, "geo", {}) or {}
    _use_last_good(raw)          # a source that returned nothing -> its last good copy
    _policy_rate_proxy(raw)      # still no BIS policy rates -> OECD overnight rates
    if getattr(imf, "route", ""):
        _notes.append(f"IMF data via {'DataMapper' if imf.route == 'datamapper' else 'SDMX API (fallback)'}")
    if getattr(imf, "note", ""):
        _notes.append(imf.note)
    if hasattr(bis, "route_note") and bis.route_note():
        _notes.append(bis.route_note())

    for key, label in SOURCES.items():
        if raw.get("_stale", {}).get(key):
            continue  # already reported by _use_last_good
        ok, total, first_err = _series_stats(raw[key])
        if total and ok == 0:
            reason = f" ({first_err[:90]})" if first_err else ""
            _warnings.append(f"{label} unavailable this refresh{reason}: none of its {total} series "
                             "returned data and there is no saved copy yet")
        elif total and ok < total:
            hint = f" (e.g. {first_err[:90]})" if first_err else ""
            _warnings.append(f"{label}: {ok} of {total} series returned data{hint}")
    return raw


# ── Last good data on disk ────────────────────────────────────────────────────
def _save_json(path: Path, payload: dict):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload))
    tmp.replace(path)  # atomic: a crash mid-write never leaves a half file


def _read_json(path: Path) -> Optional[dict]:
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return None


def _use_last_good(raw: dict):
    """Per source: save a good download, or swap in the saved copy when nothing came back."""
    raw["_stale"] = {}
    now = datetime.utcnow().isoformat(timespec="seconds")
    for key, label in SOURCES.items():
        ok, total, first_err = _series_stats(raw[key])
        path = LAST_GOOD / f"{key}.json"
        saved = _read_json(path) if path.exists() else None
        if ok > 0:
            # Don't let a patchy download (much less data than last time) replace a better copy
            if not saved or ok >= 0.9 * saved.get("ok", 0):
                payload = {"saved_at": now, "ok": ok, "data": raw[key]}
                if key == "imf":
                    payload["geo"] = raw.get("geo", {})
                _save_json(path, payload)
            continue
        if not saved:
            continue  # nothing to fall back on: the "0 of N series" warning will show
        raw[key] = saved["data"]
        if key == "imf" and saved.get("geo"):
            raw["geo"] = saved["geo"]
        when = saved["saved_at"].replace("T", " ")[:16]
        raw["_stale"][key] = saved["saved_at"]
        reason = (first_err or "no data")[:90]
        _warnings.append(f"{label} unavailable this refresh ({reason}); showing its data from the "
                         f"last successful refresh ({when} UTC)")


def _policy_rate_proxy(raw: dict):
    """If the BIS gave no policy rates (and no saved copy exists), use the OECD overnight
    interbank rate, which tracks the policy rate closely, so rates and the calendar still work."""
    bis = raw.setdefault("bis", {})
    markets = (raw.get("oecd") or {}).get("markets") or {}
    used = []
    for region, fields in markets.items():
        on = (fields or {}).get("overnight_rate") or {}
        have = ((bis.get(region) or {}).get("policy_rate") or {}).get("data")
        if have or not on.get("data"):
            continue
        b = bis.setdefault(region, {})
        b["policy_rate"] = {"data": on["data"], "proxy": "OECD overnight interbank rate (monthly average)"}
        b["policy_rate_latest"] = {"data": on["data"][:1], "proxy": "OECD overnight interbank rate"}
        used.append(region)
    if used:
        _warnings.append("Policy rates: BIS data unavailable, so the OECD overnight interbank rate "
                         f"(monthly) is used as a stand-in for {len(used)} central banks")


def _load_saved():
    """At startup: rebuild the cache from saved downloads so the dashboard is live at once."""
    global _last_refresh
    if not LAST_GOOD.exists():
        return
    raw, times = {}, []
    for key in SOURCES:
        saved = _read_json(LAST_GOOD / f"{key}.json")
        raw[key] = saved["data"] if saved else {}
        if saved:
            times.append(saved["saved_at"])
            if key == "imf":
                raw["geo"] = saved.get("geo", {})
    if not times:
        return
    raw.setdefault("geo", {})
    _policy_rate_proxy(raw)
    cache["raw"] = raw
    cache["scores"] = compute_cycle_scores(raw)
    cache["timestamp"] = max(times)
    _last_refresh = datetime.fromisoformat(max(times))
    _notes.append(f"Showing data saved at the last refresh ({min(times)[:16].replace('T', ' ')} UTC); "
                  "click REFRESH DATA for the latest")


def compute_cycle_scores(raw: dict) -> dict:
    return {region: score_region(region, raw) for region in REGIONS}


# ── Refresh ───────────────────────────────────────────────────────────────────
@app.post("/api/refresh")
async def trigger_refresh(background_tasks: BackgroundTasks):
    """Start a background refresh. Returns immediately; poll /api/health."""
    if _is_refreshing:
        return {"status": "already_refreshing"}
    background_tasks.add_task(_do_refresh)
    return {"status": "started"}


async def _do_refresh():
    global _is_refreshing, _last_refresh, _last_error
    async with _refresh_lock:
        _is_refreshing = True
        _last_error = None
        try:
            raw = await fetch_all_data()
            if sum(_series_stats(raw[k])[0] for k in SOURCES) == 0:
                raise RuntimeError("No source returned any data. Check your internet connection "
                                   "and the warnings; the dashboard keeps showing demo data.")
            cache["raw"] = raw
            cache["scores"] = compute_cycle_scores(raw)
            cache["timestamp"] = datetime.utcnow().isoformat()
            _last_refresh = datetime.utcnow()
            print(f"[Refresh] Complete at {_last_refresh} | warnings: {_warnings or 'none'}")
        except Exception as e:
            _last_error = f"{type(e).__name__}: {e}"
            print(f"[Refresh] FAILED: {_last_error}")
        finally:
            _is_refreshing = False


# ── Read endpoints ────────────────────────────────────────────────────────────
@app.get("/api/health")
async def health():
    return {"status": "ok",
            "last_refresh": _last_refresh.isoformat() if _last_refresh else None,
            "is_refreshing": _is_refreshing, "cache_size": len(cache),
            "last_error": _last_error, "warnings": _warnings, "notes": _notes}


def _raw() -> dict:
    if "raw" not in cache:
        raise HTTPException(503, "No data yet: trigger /api/refresh first")
    return cache["raw"]


@app.get("/api/cycle-scores")
async def get_cycle_scores():
    _raw()
    return {"scores": cache["scores"], "last_updated": cache.get("timestamp")}


@app.get("/api/raw/{source}")
async def get_raw_data(source: str):
    """Raw data from one source: fred | wb | imf | oecd | bis | ecb."""
    if source not in SOURCES:
        raise HTTPException(400, f"source must be one of: {', '.join(SOURCES)}")
    return _raw().get(source, {})


@app.get("/api/geo")
async def get_geo():
    """Every country's IMF data, for the world map: {names, indicators: {key: {ISO3: series}}}."""
    return _raw().get("geo", {})


@app.get("/api/region/{region}")
async def get_region_data(region: str):
    raw = _raw()
    return {"region": region, "cycle_scores": cache.get("scores", {}).get(region),
            **{f"{k}_data": (raw.get(k) or {}).get(region) for k in ("wb", "imf", "bis")},
            "oecd_data": {k: (raw.get("oecd", {}).get(k) or {}).get(region) for k in ("cli", "markets")},
            "fred_data": raw.get("fred") if region == "us" else None,
            "last_updated": cache.get("timestamp")}


@app.get("/api/methodology")
async def get_methodology():
    """The exact scoring rules in use, so the Theory tab never drifts from the code."""
    return {
        "inputs": {k: {"label": v[0], "unit": v[1], "low": v[2], "high": v[3], "inverted": v[4], "source": v[5]}
                   for k, v in INPUTS.items()},
        "weights": WEIGHTS,
        "inflation_target": INFLATION_TARGET,
    }


# ── Central bank calendar ─────────────────────────────────────────────────────
def _latest(node):
    d = (node or {}).get("data") or [] if isinstance(node, dict) else []
    return d[0] if d else None


def _market_signal(bank: dict, raw: dict) -> Optional[dict]:
    """A deliberately simple market read: where short-term market rates sit relative to
    the policy rate. Below it -> markets expect cuts; above it -> hikes. US uses the 2-year
    Treasury yield, the euro area the ECB 2-year AAA yield, others the 3-month interbank rate."""
    region = bank["region"]
    policy = _latest((raw.get("bis") or {}).get(region, {}).get("policy_rate_latest"))
    if not policy:
        return None
    if region == "us":
        market, instrument = _latest(((raw.get("fred") or {}).get("us_curve") or {}).get("2Y")), "2-year Treasury yield"
    elif region == "eurozone":
        market, instrument = _latest(((raw.get("ecb") or {}).get("ea_curve") or {}).get("2Y")), "2-year euro-area AAA yield (ECB)"
    else:
        market, instrument = _latest(((raw.get("oecd") or {}).get("markets") or {}).get(region, {}).get("rate_3m")), "3-month interbank rate (OECD, monthly)"
    if not market:
        return None
    y, m = int(market["date"][:4]), int(market["date"][5:7])
    stale = (date.today().year * 12 + date.today().month) - (y * 12 + m) > 3  # older than ~3 months
    gap_bp = round((market["value"] - policy["value"]) * 100)
    lean = ("leans towards CUTS" if gap_bp <= -25 else "leans towards HIKES" if gap_bp >= 25 else "no strong lean (hold)")
    return {"instrument": instrument, "market_rate": market["value"], "market_as_of": market["date"],
            "gap_bp": gap_bp, "lean": "stale data" if stale else lean, "stale": stale}


@app.get("/api/calendar")
async def get_calendar():
    """Central bank meetings (works before any refresh) enriched with live rates once data exists."""
    raw = cache.get("raw") or {}
    scores = cache.get("scores") or {}
    today = date.today().isoformat()
    banks, events = [], []
    for b in BANKS:
        bis = (raw.get("bis") or {}).get(b["region"], {})
        upcoming = [m for m in b["meetings"] if m["date"] >= today]
        nxt = upcoming[0] if upcoming else None
        # Canada / Australia / Switzerland are not dashboard regions, so they show no inflation
        inflation = (scores.get(b["region"]) or {}).get("inflation")
        banks.append({
            **{k: b[k] for k in ("id", "name", "short", "region", "rate_name", "inflation_target",
                                 "inflation_measure", "announce", "after", "source_url", "note")},
            "next_meeting": nxt,
            "days_until": (date.fromisoformat(nxt["date"]) - date.today()).days if nxt else None,
            "meetings": b["meetings"],
            "policy_rate": _latest(bis.get("policy_rate_latest")) or _latest(bis.get("policy_rate")),
            "policy_rate_proxy": (bis.get("policy_rate") or {}).get("proxy"),
            "recent_changes": bis.get("policy_rate_changes", [])[:6],
            "policy_history": (bis.get("policy_rate") or {}).get("data", [])[:60],
            "inflation": inflation,
            "market_signal": _market_signal(b, raw) if raw else None,
        })
        for m in b["meetings"]:
            events.append({"date": m["date"], "bank": b["short"], "bank_id": b["id"], "days": m["days"],
                           "tags": m["tags"], "upcoming": m["date"] >= today})
    releases = ((raw.get("fred") or {}).get("releases") or {})
    return {"today": today, "banks": banks, "events": sorted(events, key=lambda e: e["date"]),
            "tag_labels": TAG_LABELS, "us_releases": releases.get("events", []),
            "us_releases_error": releases.get("error"), "live": bool(raw)}
