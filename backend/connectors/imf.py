"""
IMF Connector (World Economic Outlook, Fiscal Monitor, Global Debt Database)

Two official IMF routes to the same World Economic Outlook (WEO) data:

1. DataMapper API (tried first)
     https://www.imf.org/external/datamapper/api/v1/<INDICATOR>
     One request returns the indicator for every country and group:
     {"values": {"<INDICATOR>": {"<CODE>": {"<year>": value}}}}
     Also has the Global Debt Database (household / corporate / private debt).
   PROBLEM found in a real run (20 Dec 2026): www.imf.org answers Python with
   HTTP 403 even with browser-like headers (its bot filter looks at more than headers),
   while the same address works in a browser.

2. IMF SDMX 3.0 API (automatic fallback when route 1 is blocked)
     https://api.imf.org/external/sdmx/3.0/data/dataflow/IMF.RES/WEO/~/<COUNTRY>.<INDICATOR>.A
     The IMF's official machine-to-machine API (new IMF data portal). Same WEO indicator
     codes; key order COUNTRY.INDICATOR.FREQUENCY; "*" = all countries and groups;
     "Accept: text/csv" returns CSV with COUNTRY, INDICATOR, TIME_PERIOD, OBS_VALUE.
     Groups use "G" + the WEO group number (World G001, Advanced G110, Euro area G163...).
     Not available on this route: the Global Debt Database series (household, corporate
     and private debt), which then show as "not published".

Both routes produce the SAME output, so nothing else in the app changes:
  * regions -> our 11 dashboard regions (countries + IMF groups)
  * geo     -> every individual country, for the world map
WEO values run ~5 years ahead (projections): we drop years after the current one.
"""
import asyncio
import csv
import io
import re
from datetime import date
from typing import Optional

import httpx

from .common import BROWSER_HEADERS, error, get_with_retry

DATAMAPPER = "https://www.imf.org/external/datamapper/api/v1"
SDMX_WEO = "https://api.imf.org/external/sdmx/3.0/data/dataflow/IMF.RES/WEO/~/{key}"

DM_HEADERS = {
    **BROWSER_HEADERS,
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-GB,en;q=0.9",
    "Referer": "https://www.imf.org/external/datamapper/",
}

# ── Indicator catalog: our key -> IMF code (DataMapper code, SDMX code or None) ─
IMF_INDICATORS = {
    # World Economic Outlook (annual; current year = IMF estimate)
    "gdp_growth":        ("NGDP_RPCH", "NGDP_RPCH"),     # Real GDP growth, %
    "inflation":         ("PCPIPCH", "PCPIPCH"),         # CPI inflation (average), %
    "unemployment":      ("LUR", "LUR"),                 # Unemployment rate, % (countries only)
    "current_account":   ("BCA_NGDPD", "BCA_NGDPD"),     # Current account balance, % of GDP
    "population":        ("LP", "LP"),                   # Population, millions
    "gdp_usd":           ("NGDPD", "NGDPD"),             # GDP, current prices, USD billions
    "gdp_per_capita":    ("NGDPDPC", "NGDPDPC"),         # GDP per capita, current USD
    "world_gdp_share":   ("PPPSH", "PPPSH"),             # Share of world GDP at PPP, %
    # Fiscal (WEO / Fiscal Monitor)
    "govt_debt":         ("GGXWDG_NGDP", "GGXWDG_NGDP"), # General government gross debt, % of GDP
    "govt_balance":      ("GGXCNL_NGDP", "GGXCNL_NGDP"), # General government net lending/borrowing, % of GDP
    "govt_revenue":      ("rev", "GGR_NGDP"),            # Government revenue, % of GDP
    "govt_expenditure":  ("exp", "GGX_NGDP"),            # Government expenditure, % of GDP
    # Global Debt Database (annual, lags ~2 years) - DataMapper only
    "household_debt":    ("HH_LS", None),                # Household debt, % of GDP
    "corporate_debt":    ("NFC_LS", None),               # Non-financial corporate debt, % of GDP
    "private_debt":      ("PVD_LS", None),               # Private debt, % of GDP
}

# ── Our region key -> IMF codes to look for (DataMapper code first, then SDMX codes) ─
IMF_REGIONS = {
    "world":    ["WEOWORLD", "G001", "WLD"],   # World
    "us":       ["USA"],
    "eurozone": ["EURO", "G163", "EA"],        # Euro area
    "china":    ["CHN"],
    "japan":    ["JPN"],
    "uk":       ["GBR"],
    "dm":       ["ADVEC", "G110", "ADV"],      # Advanced economies
    "em":       ["OEMDC", "G200", "EMDE"],     # Emerging market and developing economies
    "em_asia":  ["DA", "G505"],                # Emerging and Developing Asia
    "em_latam": ["WE", "G205"],                # Latin America and the Caribbean
    "em_emea":  ["MECA", "G406"],              # Middle East and Central Asia
}

REGION_YEARS = 30   # history kept for dashboard regions
GEO_FIRST_YEAR = 2000
ISO3 = re.compile(r"^[A-Z]{3}$")
NOT_COUNTRIES = {"WLD", "ADV", "EMU", "EUU"}


def year_points(years: dict, first: int, last: int) -> list[dict]:
    pts = []
    for y, v in years.items():
        y4 = str(y)[:4]
        if v is not None and y4.isdigit() and first <= int(y4) <= last:
            pts.append({"date": y4, "value": round(float(v), 3)})
    pts.sort(key=lambda o: o["date"], reverse=True)
    return pts


def parse_indicator(by_code: dict, last_year: int) -> dict[str, list[dict]]:
    """{CODE: {year: value}} -> {region_key: [{date, value}, ...] newest first}.
    Regions the IMF doesn't publish for this indicator are left out (not a failure)."""
    out = {}
    for region, codes in IMF_REGIONS.items():
        for code in codes:
            pts = year_points(by_code.get(code) or {}, last_year - REGION_YEARS, last_year)
            if pts:
                out[region] = pts
                break
    return out


def parse_countries(by_code: dict, last_year: int, countries: set) -> dict:
    """{CODE: {year: value}} -> {ISO3: {"data": [...]}} for individual countries only."""
    out = {}
    for code, years in by_code.items():
        if countries:
            if code not in countries:
                continue
        elif not ISO3.match(code) or code in NOT_COUNTRIES:
            continue  # skip groups (EURO, G001, ADVEC...)
        pts = year_points(years or {}, GEO_FIRST_YEAR, last_year)
        if pts:
            out[code] = {"data": pts}
    return out


def parse_sdmx_csv(text: str) -> dict[str, dict[str, dict[str, float]]]:
    """SDMX CSV -> {INDICATOR: {COUNTRY: {year: value}}}. Column names are matched
    loosely (e.g. "COUNTRY" or "COUNTRY: Country") so small format differences don't break it."""
    text = text.lstrip("\ufeff")
    if not text.lstrip().startswith(("STRUCTURE", "DATAFLOW", "KEY", "COUNTRY", '"')) and "OBS_VALUE" not in text[:2000]:
        raise ValueError(f"IMF SDMX API did not return CSV; it started with: {text[:120]!r}")
    reader = csv.DictReader(io.StringIO(text))
    cols = {c.split(":")[0].strip().upper(): c for c in (reader.fieldnames or [])}
    country_col = cols.get("COUNTRY") or cols.get("REF_AREA")
    ind_col, time_col, val_col = cols.get("INDICATOR"), cols.get("TIME_PERIOD"), cols.get("OBS_VALUE")
    if not all([country_col, ind_col, time_col, val_col]):
        raise ValueError(f"IMF SDMX CSV is missing expected columns; got {list(cols)[:12]}")
    out: dict = {}
    for row in reader:
        raw = (row.get(val_col) or "").strip()
        if not raw or raw.upper() == "NAN":
            continue
        try:
            value = float(raw)
        except ValueError:
            continue
        country = row[country_col].split(":")[0].strip()
        indicator = row[ind_col].split(":")[0].strip()
        out.setdefault(indicator, {}).setdefault(country, {})[row[time_col][:4]] = value
    if not out:
        raise ValueError("IMF SDMX API returned no observations")
    return out


class IMFConnector:
    def __init__(self, transport: Optional[httpx.AsyncBaseTransport] = None):
        self.transport = transport
        self.geo: dict = {}      # filled by fetch_all; main.py stores it as raw["geo"]
        self.route: str = ""     # "datamapper" or "sdmx": reported in /api/health
        self.note: str = ""

    # ── route 1: DataMapper ──
    async def _datamapper(self, client: httpx.AsyncClient):
        sem = asyncio.Semaphore(5)

        async def get(path):
            async with sem:
                r = await client.get(f"{DATAMAPPER}/{path}", headers=DM_HEADERS)
                r.raise_for_status()
                return r.json()

        names_payload = await get("countries")  # quick probe: raises on 403 before the big requests
        names = {code: (v or {}).get("label", code) for code, v in (names_payload.get("countries") or {}).items()}
        results = await asyncio.gather(*(get(dm) for dm, _ in IMF_INDICATORS.values()), return_exceptions=True)
        by_key = {}
        for (key, (dm, _)), res in zip(IMF_INDICATORS.items(), results):
            by_key[key] = res if isinstance(res, Exception) else ((res.get("values") or {}).get(dm) or {})
        return names, by_key

    # ── route 2: SDMX 3.0 ──
    async def _sdmx(self, client: httpx.AsyncClient):
        codes = sorted({sd for _, sd in IMF_INDICATORS.values() if sd})
        r = await get_with_retry(client, SDMX_WEO.format(key=f"*.{'+'.join(codes)}.A"),
                                 headers={**BROWSER_HEADERS, "Accept": "text/csv"}, timeout=180)
        table = parse_sdmx_csv(r.text)
        by_key = {}
        for key, (_, sd) in IMF_INDICATORS.items():
            by_key[key] = table.get(sd, {}) if sd else None  # None = not available on this route
        return {}, by_key

    async def fetch_all(self) -> dict:
        """Return {region_key: {indicator_key: {"data": [...]}}}; country data goes to self.geo."""
        last_year = date.today().year
        output: dict = {region: {} for region in IMF_REGIONS}

        async with httpx.AsyncClient(timeout=60, transport=self.transport, follow_redirects=True) as client:
            try:
                names, by_key = await self._datamapper(client)
                self.route = "datamapper"
            except Exception as dm_err:
                dm_reason = (f"HTTP {dm_err.response.status_code}" if isinstance(dm_err, httpx.HTTPStatusError)
                             else type(dm_err).__name__)
                try:
                    names, by_key = await self._sdmx(client)
                    self.route = "sdmx"
                    self.note = (f"IMF DataMapper refused the request ({dm_reason}); used the IMF SDMX API "
                                 "instead (household/corporate/private debt not available on that route).")
                except Exception as sd_err:
                    msg = (f"DataMapper: {dm_reason}; SDMX fallback: {type(sd_err).__name__}: "
                           f"{str(sd_err).splitlines()[0][:150] if str(sd_err) else ''}")
                    for region in IMF_REGIONS:
                        for key in IMF_INDICATORS:
                            output[region][key] = error(msg)
                    self.geo = {"names": {}, "indicators": {}}
                    return output

        geo_indicators = {}
        for key, by_code in by_key.items():
            if by_code is None:
                continue  # indicator not offered by the route used: leave it out, not a failure
            if isinstance(by_code, Exception):
                for region in IMF_REGIONS:
                    output[region][key] = error(f"{type(by_code).__name__}: {by_code}")
                continue
            for region, pts in parse_indicator(by_code, last_year).items():
                output[region][key] = {"data": pts}
            geo_indicators[key] = parse_countries(by_code, last_year, set(names))

        self.geo = {"names": names, "indicators": geo_indicators}
        return output
