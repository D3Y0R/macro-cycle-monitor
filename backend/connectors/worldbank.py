"""
World Bank API Connector: growth, prices, population ("census") and labour-market data

API: https://api.worldbank.org/v2/country/<codes>/indicator/<indicator>  (no key)
Several countries can be requested at once by joining codes with ";", so we make
ONE request per indicator for all 11 regions.

Population figures are the World Bank's compilation of national censuses and UN
population estimates. Verified against the live API on 20 Dec 2026.

Gotcha found while verifying: in multi-country answers the World Bank labels the
World aggregate "1W" and the Euro area "XC", not the codes we sent (WLD, EMU).

Government debt and current account come from the IMF instead (imf.py): the
World Bank doesn't publish them for most aggregates or for China/Japan.
"""
import asyncio
from typing import Optional

import httpx

from .common import BROWSER_HEADERS, error, get_with_retry, series

WB_BASE = "https://api.worldbank.org/v2"

WB_INDICATORS = {
    # Growth & prices
    "gdp_growth":           "NY.GDP.MKTP.KD.ZG",   # Real GDP growth, annual %
    "inflation_cpi":        "FP.CPI.TOTL.ZG",      # CPI inflation, annual %
    "gross_savings":        "NY.GNS.ICTR.ZS",      # Gross savings, % of GDP
    "fdi_inflows":          "BX.KLT.DINV.WD.GD.ZS",# FDI net inflows, % of GDP
    "private_credit_wb":    "FS.AST.PRVT.GD.ZS",   # Domestic credit to private sector, % of GDP
    # Population ("census")
    "population":           "SP.POP.TOTL",         # Total population (people)
    "population_growth":    "SP.POP.GROW",         # Population growth, annual %
    "population_65plus":    "SP.POP.65UP.TO.ZS",   # Share of population aged 65+, %
    "age_dependency":       "SP.POP.DPND",         # Dependants per 100 working-age people
    "urban_population":     "SP.URB.TOTL.IN.ZS",   # Urban population, % of total
    "life_expectancy":      "SP.DYN.LE00.IN",      # Life expectancy at birth, years
    # Labour market
    "unemployment":         "SL.UEM.TOTL.ZS",      # Unemployment, % of labour force (ILO estimate)
    "youth_unemployment":   "SL.UEM.1524.ZS",      # Unemployment, ages 15-24, %
    "female_unemployment":  "SL.UEM.TOTL.FE.ZS",   # Unemployment, female, %
    "male_unemployment":    "SL.UEM.TOTL.MA.ZS",   # Unemployment, male, %
    "labour_participation": "SL.TLF.CACT.ZS",      # Labour force participation rate, ages 15+, %
}

# Our region -> World Bank code we send
REGIONS = {
    "world": "WLD", "us": "US", "eurozone": "EMU", "china": "CN", "japan": "JP", "uk": "GB",
    "dm": "XD",        # High income (developed-market proxy)
    "em": "XO",        # Low & middle income (emerging-market proxy)
    "em_asia": "Z4",   # East Asia & Pacific (excl. high income)
    "em_latam": "ZJ",  # Latin America & Caribbean (excl. high income)
    "em_emea": "ZQ",   # Middle East & North Africa (excl. high income)
}
# The id the World Bank sends back -> our region (includes the two relabelled aggregates)
RESPONSE_IDS = {code: region for region, code in REGIONS.items()} | {"1W": "world", "XC": "eurozone"}

YEARS = 30


class WorldBankConnector:
    def __init__(self, transport: Optional[httpx.AsyncBaseTransport] = None):
        self.transport = transport

    async def _fetch_indicator(self, client: httpx.AsyncClient, indicator: str) -> dict:
        url = f"{WB_BASE}/country/{';'.join(REGIONS.values())}/indicator/{indicator}"
        r = await get_with_retry(client, url, params={"format": "json", "mrv": YEARS, "per_page": 2000})
        payload = r.json()
        rows = payload[1] if isinstance(payload, list) and len(payload) > 1 and payload[1] else []
        by_region: dict[str, list] = {}
        for item in rows:
            region = RESPONSE_IDS.get((item.get("country") or {}).get("id"))
            if region and item.get("value") is not None:
                by_region.setdefault(region, []).append((item["date"], item["value"]))
        return by_region

    async def fetch_all(self) -> dict:
        output: dict = {region: {} for region in REGIONS}
        async with httpx.AsyncClient(timeout=40, headers=BROWSER_HEADERS, transport=self.transport) as client:
            results = await asyncio.gather(
                *(self._fetch_indicator(client, code) for code in WB_INDICATORS.values()),
                return_exceptions=True,
            )
        for key, result in zip(WB_INDICATORS, results):
            if isinstance(result, Exception):
                for region in REGIONS:
                    output[region][key] = error(f"{type(result).__name__}: {result}")
                continue
            for region, pts in result.items():
                output[region][key] = series(pts)
        return output
