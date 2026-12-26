"""
BIS (Bank for International Settlements) Connector

The BIS is the "central bank of central banks" and the best free source for the
CREDIT side of Dalio's long-term debt cycle, plus a clean set of policy rates.
Docs: https://stats.bis.org/api-doc/v2/   (no key, CSV output)

Two routes to the same data:
  1. API v2 (tried first; the BIS's current SDMX REST API)
       https://stats.bis.org/api/v2/data/dataflow/BIS/<FLOW>/<VERSION>/<KEY>?startPeriod=...&format=csv
     Each dataset has a VERSION, and it is not always 1.0: a wrong version returns
     "no data" (HTTP 404), not an error message. Versions below as published on v2.
     CSV is SDMX-CSV 2.0; columns are read by name, and "CODE: Label" cells are accepted.
  2. API v1 (automatic backup; verified live on 20 Dec 2026)
       https://stats.bis.org/api/v1/data/<FLOW>/<KEY>/all?startPeriod=...&detail=dataonly&format=csv

Datasets:
  WS_CBPOL       Central bank policy rates          key FREQ.REF_AREA
  WS_TC          Total credit to the private         key FREQ.BORROWERS_CTY.TC_BORROWERS.TC_LENDERS
                 non-financial sector, % of GDP          .VALUATION.UNIT_TYPE.TC_ADJUST
                                                       (P = private non-fin, A = all lenders,
                                                        M = market value, 770 = % of GDP, A = break-adjusted)
  WS_CREDIT_GAP  Credit-to-GDP gap (deviation of     key FREQ.BORROWERS_CTY.TC_BORROWERS.TC_LENDERS.CG_DTYPE
                 the credit ratio from its long-run     (C = the gap itself)
                 trend, percentage points)
  WS_DSR         Debt service ratio, private         key FREQ.BORROWERS_CTY.DSR_BORROWERS
                 non-financial sector (% of income)

Coverage notes:
  * The euro area (XM) has no debt service ratio at the BIS.
  * World / advanced / emerging aggregates exist only for total credit (G2, 5R, 4T).
  * US policy rate = mid-point of the Fed's target range.
  * If the BIS is down on both routes (as from 23-24 Dec 2026: 503 "Application is not
    available" on v1 AND v2), main.py reuses the last successful download and, if there
    is none, takes policy rates from the OECD overnight interbank rate.
"""
import asyncio
import csv
import io
import re
from datetime import date, timedelta
from typing import Optional

import httpx

from .common import BROWSER_HEADERS, error, get_with_retry, group_rows, read_sdmx_csv, series

BIS_V2 = "https://stats.bis.org/api/v2/data/dataflow/BIS/{flow}/{version}/{key}"
BIS_V1 = "https://stats.bis.org/api/v1/data/{flow}/{key}/all"

# Dataset versions on API v2 (WS_TC was re-versioned to 2.0; the rest are 1.0)
FLOW_VERSIONS = {"WS_CBPOL": "1.0", "WS_TC": "2.0", "WS_CREDIT_GAP": "1.0", "WS_DSR": "1.0"}

# BIS area code -> our region key. The calendar needs Canada, Australia, Switzerland too.
AREAS = {
    "US": "us", "XM": "eurozone", "GB": "uk", "JP": "japan", "CN": "china",
    "CA": "canada", "AU": "australia", "CH": "switzerland",
    "G2": "world", "5R": "dm", "4T": "em",
}
POLICY_AREAS = ["US", "XM", "GB", "JP", "CN", "CA", "AU", "CH"]
CREDIT_AREAS = ["US", "XM", "GB", "JP", "CN", "G2", "5R", "4T"]
GAP_AREAS    = ["US", "XM", "GB", "JP", "CN"]
DSR_AREAS    = ["US", "GB", "JP", "CN"]

_CODE_LABEL = re.compile(r"^([^:]+):\s")  # "US: United States" -> "US"


def read_v2_csv(text: str) -> list[dict]:
    """Parse API v2 SDMX-CSV leniently into rows keyed by plain column IDs.
    Handles headers like "REF_AREA: Reference area", an extra label column per code
    (the first column with a given ID wins), "CODE: Label" cells, a byte-order mark,
    and attribute-only rows with no TIME_PERIOD (skipped)."""
    reader = csv.reader(io.StringIO(text.lstrip("\ufeff")))
    header = next(reader, None)
    if not header:
        return []
    index: dict[str, int] = {}
    for i, h in enumerate(header):
        key = h.split(":")[0].strip().upper()
        index.setdefault(key, i)
    if "TIME_PERIOD" not in index or "OBS_VALUE" not in index:
        raise ValueError(f"BIS v2 CSV is missing TIME_PERIOD/OBS_VALUE; columns: {header[:10]}")
    rows = []
    for cells in reader:
        row = {}
        for key, i in index.items():
            v = cells[i].strip() if i < len(cells) else ""
            m = _CODE_LABEL.match(v)
            row[key] = m.group(1).strip() if m and key not in ("OBS_VALUE",) else v
        if row.get("TIME_PERIOD"):
            rows.append(row)
    return rows


def rate_changes(daily: list[tuple[str, float]], max_changes: int = 12) -> list[dict]:
    """Turn a daily policy-rate series into a list of decisions that changed the rate."""
    daily = sorted(daily)
    changes = []
    for (_, prev), (d, cur) in zip(daily, daily[1:]):
        if abs(cur - prev) > 1e-9:
            changes.append({"date": d, "from": prev, "to": cur, "bps": round((cur - prev) * 100)})
    return changes[-max_changes:][::-1]  # newest first


def _reason(e: Exception) -> str:
    if isinstance(e, httpx.HTTPStatusError):
        return f"HTTP {e.response.status_code}"
    text = str(e).splitlines()[0] if str(e) else ""
    return f"{type(e).__name__}{': ' + text[:80] if text else ''}"


class BISConnector:
    def __init__(self, transport: Optional[httpx.AsyncBaseTransport] = None):
        self.transport = transport
        self.routes: dict[str, str] = {}   # job -> "v2" or "v1" (reported in /api/health notes)
        self.v2_errors: dict[str, str] = {}

    async def _v2(self, client, flow: str, key: str, start: str) -> list[dict]:
        url = BIS_V2.format(flow=flow, version=FLOW_VERSIONS[flow], key=key)
        r = await get_with_retry(client, url, params={"startPeriod": start, "format": "csv"})
        rows = read_v2_csv(r.text)
        if not rows:
            raise ValueError("API v2 returned no observations")
        return rows

    async def _v1(self, client, flow: str, key: str, start: str) -> list[dict]:
        r = await get_with_retry(client, BIS_V1.format(flow=flow, key=key),
                                 params={"startPeriod": start, "detail": "dataonly", "format": "csv"})
        return read_sdmx_csv(r.text)

    async def _get(self, client, job: str, flow: str, key: str, start: str) -> list[dict]:
        async with self._sem:  # at most 2 BIS requests at a time: gentler on a busy server
            try:
                rows = await self._v2(client, flow, key, start)
                self.routes[job] = "v2"
                return rows
            except Exception as v2_err:
                self.v2_errors[job] = _reason(v2_err)
                try:
                    rows = await self._v1(client, flow, key, start)
                except Exception as v1_err:
                    raise RuntimeError(f"API v2: {_reason(v2_err)}; API v1: {_reason(v1_err)}") from None
                self.routes[job] = "v1"
                return rows

    def route_note(self) -> str:
        """One line for /api/health: which BIS API was used."""
        used = set(self.routes.values())
        if not used:
            return ""
        if used == {"v2"}:
            return "BIS data via API v2"
        names = {"policy_m": "monthly policy rates", "policy_d": "daily policy rates", "credit": "private credit",
                 "gap": "credit gaps", "dsr": "debt service ratios"}
        fell_back = sorted(names.get(j, j) for j, r in self.routes.items() if r == "v1")
        why = ", ".join(sorted(set(e for j, e in self.v2_errors.items() if self.routes.get(j) == "v1")))
        return f"BIS: API v2 failed for {', '.join(fell_back)} ({why}); used API v1 instead"

    async def fetch_all(self) -> dict:
        today = date.today()
        start_long = f"{today.year - 26}"
        start_daily = (today - timedelta(days=3 * 365)).isoformat()
        jobs = {
            "policy_m": ("WS_CBPOL", f"M.{'+'.join(POLICY_AREAS)}", start_long),
            "policy_d": ("WS_CBPOL", f"D.{'+'.join(POLICY_AREAS)}", start_daily),
            "credit":   ("WS_TC", f"Q.{'+'.join(CREDIT_AREAS)}.P.A.M.770.A", start_long),
            "gap":      ("WS_CREDIT_GAP", f"Q.{'+'.join(GAP_AREAS)}.P.A.C", start_long),
            "dsr":      ("WS_DSR", f"Q.{'+'.join(DSR_AREAS)}.P", start_long),
        }
        self._sem = asyncio.Semaphore(2)
        async with httpx.AsyncClient(timeout=60, headers=BROWSER_HEADERS, transport=self.transport) as client:
            results = await asyncio.gather(*(self._get(client, job, *args) for job, args in jobs.items()),
                                           return_exceptions=True)
        got = dict(zip(jobs, results))

        out: dict = {region: {} for region in AREAS.values()}

        def fill(job: str, area_col: str, field: str, areas: list[str], limit: int):
            res = got[job]
            if isinstance(res, Exception):
                for a in areas:
                    out[AREAS[a]][field] = error(str(res))
                return
            grouped = group_rows(res, [area_col])
            for a in areas:
                pts = grouped.get((a,))
                out[AREAS[a]][field] = series(pts, limit) if pts else error("no rows returned")

        fill("policy_m", "REF_AREA", "policy_rate", POLICY_AREAS, 320)
        fill("credit", "BORROWERS_CTY", "private_credit_gdp", CREDIT_AREAS, 110)
        fill("gap", "BORROWERS_CTY", "credit_gap", GAP_AREAS, 110)
        fill("dsr", "BORROWERS_CTY", "dsr", DSR_AREAS, 110)

        # Daily rates -> latest exact value + list of recent decisions that moved the rate
        daily = got["policy_d"]
        if not isinstance(daily, Exception):
            grouped = group_rows(daily, ["REF_AREA"])
            for a in POLICY_AREAS:
                pts = grouped.get((a,))
                if pts:
                    latest_date, latest_val = max(pts)
                    out[AREAS[a]]["policy_rate_latest"] = {"data": [{"date": latest_date, "value": latest_val}]}
                    out[AREAS[a]]["policy_rate_changes"] = rate_changes(pts)
        return out
