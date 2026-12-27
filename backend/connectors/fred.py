"""
FRED (Federal Reserve Bank of St. Louis) Connector: the deepest US data set

Fetches, all from https://api.stlouisfed.org/fred (free key in backend/.env):
  * US macro, monetary and debt indicators (used by the cycle scores)
  * The full US Treasury yield curve, 1 month to 30 years (daily)
  * Long histories of curve spreads + NBER recession flags (for the "does the curve
    predict recessions?" chart)
  * High-frequency activity data: industrial production, retail sales, housing,
    jobless claims, payrolls, consumer sentiment, credit spreads, breakevens
  * Upcoming official US data release dates (FRED release calendar)

Transforms: "yoy" = % change vs the same month a year earlier, "diff" = change vs the
previous observation (used for payrolls: jobs added per month).
"""
import asyncio
import os
from datetime import date, timedelta
from typing import Optional

import httpx

from .common import error, get_with_retry

FRED_BASE = "https://api.stlouisfed.org/fred"

# key: (FRED id, transform, years of history, frequency or None, what it is)
FRED_SERIES = {
    # ── Short-term cycle ──
    "yield_curve":        ("T10Y2Y", "level", 3, None, "10Y minus 2Y Treasury spread, daily"),
    "spread_10y3m":       ("T10Y3M", "level", 3, None, "10Y minus 3M Treasury spread, daily"),
    "unemployment":       ("UNRATE", "level", 25, None, "Unemployment rate, %"),
    "gdp_growth":         ("A191RL1Q225SBEA", "level", 25, None, "Real GDP growth, q/q annualised %"),
    # ── Prices & money ──
    "cpi_yoy":            ("CPIAUCSL", "yoy", 25, None, "CPI inflation, % y/y"),
    "core_cpi_yoy":       ("CPILFESL", "yoy", 25, None, "Core CPI (ex food & energy), % y/y"),
    "pce_yoy":            ("PCEPI", "yoy", 25, None, "PCE price index, % y/y"),
    "core_pce_yoy":       ("PCEPILFE", "yoy", 25, None, "Core PCE (the Fed's target measure), % y/y"),
    "m2_growth":          ("M2SL", "yoy", 25, None, "M2 money supply, % y/y"),
    "fed_funds":          ("FEDFUNDS", "level", 25, None, "Effective federal funds rate, %"),
    "real_rate_10y":      ("REAINTRATREARAT10Y", "level", 25, None, "10Y real interest rate (Cleveland Fed), %"),
    "breakeven_10y":      ("T10YIE", "level", 20, "m", "10Y breakeven inflation (market expectation), %"),
    "fed_assets":         ("WALCL", "level", 20, "m", "Fed balance sheet, total assets, $ millions"),
    # ── Debt cycle ──
    "total_debt_gdp":     ("GFDEGDQ188S", "level", 25, None, "Federal debt, % of GDP"),
    "consumer_credit":    ("TOTALSL", "level", 25, None, "Consumer credit outstanding, $ billions"),
    "debt_service":       ("TDSP", "level", 25, None, "Household debt service, % of disposable income"),
    "hy_spread":          ("BAMLH0A0HYM2", "level", 25, "m", "High-yield bond spread over Treasuries (OAS), %"),
    # ── Activity ("micro" / high-frequency) ──
    "industrial_production_yoy": ("INDPRO", "yoy", 25, None, "Industrial production, % y/y"),
    "retail_sales_yoy":   ("RSAFS", "yoy", 25, None, "Retail & food services sales, % y/y"),
    "housing_starts":     ("HOUST", "level", 25, None, "Housing starts, thousands (annual rate)"),
    "jobless_claims":     ("ICSA", "level", 3, None, "Initial jobless claims, weekly"),
    "payrolls_change":    ("PAYEMS", "diff", 10, None, "Non-farm payrolls, jobs added per month (thousands)"),
    "consumer_sentiment": ("UMCSENT", "level", 25, None, "University of Michigan consumer sentiment"),
    # ── Long histories for the recession chart ──
    "spread_10y2y_m":     ("T10Y2Y", "level", 46, "m", "10Y-2Y spread, monthly average"),
    "spread_10y3m_m":     ("T10Y3M", "level", 44, "m", "10Y-3M spread, monthly average"),
    "recession":          ("USREC", "level", 46, None, "NBER recession indicator (1 = recession)"),
}

# Treasury constant-maturity yields: maturity label -> FRED id (daily)
CURVE = {"1M": "DGS1MO", "3M": "DGS3MO", "6M": "DGS6MO", "1Y": "DGS1", "2Y": "DGS2", "3Y": "DGS3",
         "5Y": "DGS5", "7Y": "DGS7", "10Y": "DGS10", "20Y": "DGS20", "30Y": "DGS30"}

# Owned by third parties whose terms allow personal use only: fine in your own copy of the
# dashboard, never part of the public web version (see export_site.py).
PERSONAL_USE_ONLY = {"hy_spread": "ICE BofA index", "consumer_sentiment": "University of Michigan"}

# Official releases worth watching: substring of FRED's release name -> friendly label
WATCHED_RELEASES = {
    "Consumer Price Index": "CPI inflation",
    "Employment Situation": "Jobs report (payrolls, unemployment)",
    "Gross Domestic Product": "GDP",
    "Personal Income and Outlays": "PCE inflation, income & spending",
    "Advance Monthly Sales for Retail": "Retail sales",
    "Producer Price Index": "Producer prices (PPI)",
    "Job Openings and Labor Turnover": "Job openings (JOLTS)",
    "Industrial Production": "Industrial production",
    "New Residential Construction": "Housing starts",
    "Surveys of Consumers": "Consumer sentiment (UMich)",
}


def transform(obs: list[tuple[str, float]], how: str) -> list[tuple[str, float]]:
    """obs is oldest-first. Returns transformed (date, value) pairs."""
    if how == "level":
        return obs
    if how == "diff":
        return [(d, v - pv) for (_, pv), (d, v) in zip(obs, obs[1:])]
    if how == "yoy":  # match the same month one year earlier: "2026-11-01" vs "2025-11-01"
        by_date = dict(obs)
        out = []
        for d, v in obs:
            prior = by_date.get(f"{int(d[:4]) - 1}{d[4:]}")
            if prior:
                out.append((d, (v / prior - 1) * 100))
        return out
    raise ValueError(how)


class FREDConnector:
    def __init__(self, api_key: Optional[str] = None, transport: Optional[httpx.AsyncBaseTransport] = None):
        self.api_key = api_key or os.getenv("FRED_API_KEY", "")
        if not self.api_key:
            raise ValueError("FRED_API_KEY not set. Get a free key at https://fred.stlouisfed.org/docs/api/api_key.html")
        self.transport = transport

    def _error(self, e: Exception) -> dict:
        """Error texts contain the full request URL, key included: remove the key before storing them."""
        return error(f"{type(e).__name__}: {e}".replace(self.api_key, "***"))

    async def _observations(self, client, series_id: str, start: str, frequency: Optional[str]) -> list[tuple]:
        params = {"series_id": series_id, "api_key": self.api_key, "file_type": "json",
                  "observation_start": start, "sort_order": "asc"}
        if frequency:
            params.update({"frequency": frequency, "aggregation_method": "avg"})
        r = await get_with_retry(client, f"{FRED_BASE}/series/observations", params=params)
        return [(o["date"], float(o["value"])) for o in r.json().get("observations", [])
                if o.get("value") not in (".", "", None)]

    async def _releases(self, client) -> list[dict]:
        today = date.today()
        params = {"api_key": self.api_key, "file_type": "json",
                  "realtime_start": today.isoformat(),
                  "realtime_end": (today + timedelta(days=90)).isoformat(),
                  "include_release_dates_with_no_data": "true",
                  "order_by": "release_date", "sort_order": "asc", "limit": 1000}
        events, offset = [], 0
        while offset < 10_000:  # 1000 rows per answer, sorted by date: read on until the 90 days are complete
            r = await get_with_retry(client, f"{FRED_BASE}/releases/dates", params={**params, "offset": offset})
            page = r.json()
            rows = page.get("release_dates", [])
            for item in rows:
                name = item.get("release_name", "")
                label = next((lab for key, lab in WATCHED_RELEASES.items() if key in name), None)
                if label and item.get("date", "") >= today.isoformat():
                    events.append({"date": item["date"], "label": label, "official_name": name,
                                   "release_id": item.get("release_id")})
            offset += len(rows)
            if not rows or offset >= int(page.get("count") or 0):
                break
        return events

    async def fetch_all(self) -> dict:
        today = date.today()
        out: dict = {}
        async with httpx.AsyncClient(timeout=30, transport=self.transport) as client:
            sem = asyncio.Semaphore(5)  # FRED allows ~120 requests/minute: stay well below

            async def one(series_id, start, freq):
                async with sem:
                    return await self._observations(client, series_id, start, freq)

            series_jobs = {key: one(sid, f"{today.year - yrs}-01-01", freq)
                           for key, (sid, _, yrs, freq, _) in FRED_SERIES.items()}
            curve_start = (today - timedelta(days=420)).isoformat()
            curve_jobs = {mat: one(sid, curve_start, None) for mat, sid in CURVE.items()}

            async def releases():
                async with sem:
                    return await self._releases(client)

            results = await asyncio.gather(*series_jobs.values(), *curve_jobs.values(), releases(),
                                           return_exceptions=True)

        n = len(series_jobs)
        for (key, (_, how, *_rest)), res in zip(FRED_SERIES.items(), results[:n]):
            if isinstance(res, Exception):
                out[key] = self._error(res)
            else:
                pts = transform(res, how)
                out[key] = {"data": [{"date": d, "value": round(v, 4)} for d, v in reversed(pts)]}

        curve = {}
        for mat, res in zip(curve_jobs, results[n:n + len(curve_jobs)]):
            curve[mat] = (self._error(res) if isinstance(res, Exception)
                          else {"data": [{"date": d, "value": v} for d, v in reversed(res)]})
        out["us_curve"] = curve

        rel = results[-1]
        out["releases"] = (self._error(rel) if isinstance(rel, Exception)
                           else {"events": rel})
        return out
