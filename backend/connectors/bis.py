"""
BIS (Bank for International Settlements) Connector

The BIS is the "central bank of central banks" and the best free source for the
CREDIT side of Dalio's long-term debt cycle, plus a clean set of policy rates.
Docs: https://stats.bis.org/api-doc/v2/   (no key, CSV output)

Three routes to the same data:
  1. API v2 (tried first; the BIS's current SDMX REST API)
       https://stats.bis.org/api/v2/data/dataflow/BIS/<FLOW>/<VERSION>/<KEY>?startPeriod=...&format=csv
     Each dataset has a VERSION, and it is not always 1.0: a wrong version returns
     "no data" (HTTP 404), not an error message. Versions below as published on v2.
     CSV is SDMX-CSV 2.0; columns are read by name, and "CODE: Label" cells are accepted.
  2. API v1 (automatic backup; verified live on 20 Dec 2026)
       https://stats.bis.org/api/v1/data/<FLOW>/<KEY>/all?startPeriod=...&detail=dataonly&format=csv
  3. Bulk download files (used for datasets that both APIs refuse; layout checked on 30 Dec 2026)
       https://data.bis.org/static/bulk/<FLOW>_csv_flat.zip
     The whole dataset in one zipped CSV, on another server than the API. Large once unpacked
     (policy rates: 480 MB), so it is read as a stream and only the rows we need are kept.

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
  * The API was down from 23 Dec 2026 (503 "Application is not available" on v1 AND v2) while
    the bulk files stayed online. If all three routes fail, main.py reuses the last successful
    download and, if there is none, takes policy rates from the OECD overnight interbank rate.
"""
import asyncio
import csv
import io
import re
import zipfile
from datetime import date, timedelta
from email.utils import parsedate_to_datetime
from typing import Optional

import httpx

from .common import BROWSER_HEADERS, error, get_with_retry, group_rows, read_sdmx_csv, series

BIS_V2 = "https://stats.bis.org/api/v2/data/dataflow/BIS/{flow}/{version}/{key}"
BIS_V1 = "https://stats.bis.org/api/v1/data/{flow}/{key}/all"
BIS_FILE = "https://data.bis.org/static/bulk/{flow}_csv_flat.zip"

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


def read_bulk_zip(content: bytes, wanted: dict[str, tuple[str, str]]) -> dict[str, list[dict]]:
    """Pick rows out of one bulk file. wanted = {job: (API key, first period)}; the parts of a key
    describe the columns after ACTION, in order ("+" means "or"): "Q.US+XM.P.A.C" on a file with
    FREQ, BORROWERS_CTY, TC_BORROWERS, TC_LENDERS, CG_DTYPE."""
    filters = {job: ([set(part.split("+")) for part in key.split(".")], start) for job, (key, start) in wanted.items()}
    out: dict[str, list[dict]] = {job: [] for job in wanted}
    with zipfile.ZipFile(io.BytesIO(content)) as zf, zf.open(zf.namelist()[0]) as f:
        reader = csv.reader(io.TextIOWrapper(f, encoding="utf-8-sig", newline=""))
        cols = [h.split(":")[0].strip().upper() for h in next(reader)]
        first, t, v = cols.index("ACTION") + 1, cols.index("TIME_PERIOD"), cols.index("OBS_VALUE")
        for cells in reader:
            period = cells[t]
            if not period:
                continue  # describes the series, holds no value
            codes = [c.split(":", 1)[0] for c in cells[first:t]]
            for job, (dims, start) in filters.items():
                if period >= start and all(code in dim for code, dim in zip(codes, dims)):
                    out[job].append({**dict(zip(cols[first:t], codes)), "TIME_PERIOD": period, "OBS_VALUE": cells[v]})
    return out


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
        self.routes: dict[str, str] = {}   # job -> "v2", "v1" or "file" (reported in /api/health notes)
        self.v2_errors: dict[str, str] = {}
        self.file_date = ""                # when the BIS last updated the bulk files we used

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

    async def _from_files(self, client, jobs: dict, got: dict) -> None:
        """Third route, for every job that both APIs refused: the BIS's bulk download files."""
        failed = {job: args for job, args in jobs.items() if isinstance(got[job], Exception)}
        for flow in dict.fromkeys(flow for flow, _, _ in failed.values()):
            wanted = {job: (key, start) for job, (f, key, start) in failed.items() if f == flow}
            try:
                r = await get_with_retry(client, BIS_FILE.format(flow=flow))
                rows = await asyncio.to_thread(read_bulk_zip, r.content, wanted)  # seconds of work: keep the app responsive
            except Exception as e:
                for job in wanted:
                    got[job] = RuntimeError(f"{got[job]}; download file: {_reason(e)}")
                continue
            if r.headers.get("last-modified"):
                self.file_date = max(self.file_date, parsedate_to_datetime(r.headers["last-modified"]).date().isoformat())
            for job in wanted:
                if rows[job]:
                    got[job], self.routes[job] = rows[job], "file"
                else:
                    got[job] = RuntimeError(f"{got[job]}; download file: no matching rows")

    def route_note(self) -> str:
        """One line for /api/health: which BIS route was used."""
        used = set(self.routes.values())
        if not used:
            return ""
        if used == {"v2"}:
            return "BIS data via API v2"
        names = {"policy_m": "monthly policy rates", "policy_d": "daily policy rates", "credit": "private credit",
                 "gap": "credit gaps", "dsr": "debt service ratios"}
        notes = []
        for route, instead in (("v1", "used API v1 instead"),
                               ("file", f"used the BIS download files of {self.file_date or 'unknown date'} instead")):
            jobs = sorted(names.get(j, j) for j, r in self.routes.items() if r == route)
            why = ", ".join(sorted({e for j, e in self.v2_errors.items() if self.routes.get(j) == route}))
            if jobs:
                notes.append(f"BIS: API v2 failed for {', '.join(jobs)} ({why}); {instead}")
        return " | ".join(notes)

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
            await self._from_files(client, jobs, got)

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
