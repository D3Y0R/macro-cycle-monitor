"""
OECD Connector: leading indicators, confidence surveys and market rates

Two requests per refresh (the OECD rate-limits its API, so we batch everything):

1. Composite Leading Indicators dataflow  OECD.SDD.STES,DSD_STES@DF_CLI (v4.1)
     LI    Composite leading indicator  AA = amplitude-adjusted (cycles around 100: used for scoring)
                                        TR = trend-restored (includes the long-run growth trend)
     BCICP Business confidence (composite, amplitude-adjusted, 100 = long-run average)
     CCICP Consumer confidence (composite, amplitude-adjusted, 100 = long-run average)

2. Financial markets dataflow  OECD.SDD.STES,DSD_STES@DF_FINMARK (v4.0)
     IR3TIB 3-month interbank rate (%)       IRLT  long-term (10-year) government bond yield (%)
     SHARE  share price index                CCRE  real effective exchange rate index
     IRSTCI overnight interbank rate (%): stands in for the policy rate if the BIS is down

Series key = REF_AREA.FREQ.MEASURE.UNIT.ACTIVITY.ADJUSTMENT.TRANSFORMATION.TIME_HORIZ.METHODOLOGY
("+" joins values, an empty position means "all"). Verified against the live API on 20 Dec 2026.

Coverage notes: the OECD publishes no euro-area or emerging-market *leading indicator*.
For the Eurozone we use the euro area (EA20) wherever a series exists and fall back to
"Big 4 Europe" (G4E: Germany, France, Italy, UK) for the CLI. World -> G20, DM -> G7.
The UK 3-month interbank series stopped in early 2026 (shown with its date).
"""
import asyncio
from datetime import date
from typing import Optional

import httpx

from .common import BROWSER_HEADERS, error, get_with_retry, group_rows, read_sdmx_csv, series

OECD_DATA = "https://sdmx.oecd.org/public/rest/data/{flow}/{key}"
CLI_FLOW = "OECD.SDD.STES,DSD_STES@DF_CLI,"
FIN_FLOW = "OECD.SDD.STES,DSD_STES@DF_FINMARK,"

# Our region -> OECD areas in order of preference (first one that has the series wins)
CLI_AREAS = {
    "world":    ["G20"],
    "us":       ["USA"],
    "eurozone": ["EA20", "G4E"],
    "china":    ["CHN"],
    "japan":    ["JPN"],
    "uk":       ["GBR"],
    "dm":       ["G7"],
}
FIN_AREAS = {
    "us": "USA", "eurozone": "EA20", "uk": "GBR", "japan": "JPN", "china": "CHN",
    "canada": "CAN", "australia": "AUS", "switzerland": "CHE",
}

# (MEASURE, ADJUSTMENT) -> our field name
CLI_FIELDS = {
    ("LI", "AA"):    "cli_amplitude_adjusted",
    ("LI", "TR"):    "cli_trend_restored",
    ("BCICP", "AA"): "business_confidence",
    ("CCICP", "AA"): "consumer_confidence",
}
FIN_FIELDS = {"IR3TIB": "rate_3m", "IRLT": "rate_10y", "SHARE": "share_prices", "CCRE": "reer",
              "IRSTCI": "overnight_rate"}  # overnight interbank rate: tracks the policy rate closely

HEADERS = {**BROWSER_HEADERS, "Accept": "text/csv"}
YEARS_OF_HISTORY = 12


def parse_cli(rows: list[dict]) -> dict:
    grouped = group_rows(rows, ["REF_AREA", "MEASURE", "ADJUSTMENT"])
    out: dict = {}
    for region, areas in CLI_AREAS.items():
        fields = {}
        for (measure, adj), field in CLI_FIELDS.items():
            for area in areas:
                pts = grouped.get((area, measure, adj))
                if pts:
                    fields[field] = {**series(pts), "area": area}
                    break
        # The headline CLI must exist for every region: record its absence as a failure
        fields.setdefault("cli_amplitude_adjusted", error("no rows returned"))
        out[region] = fields
    return out


def parse_markets(rows: list[dict]) -> dict:
    grouped = group_rows(rows, ["REF_AREA", "MEASURE"])
    out: dict = {}
    for region, area in FIN_AREAS.items():
        out[region] = {field: series(grouped[(area, measure)])
                       for measure, field in FIN_FIELDS.items() if (area, measure) in grouped}
    return out


class OECDConnector:
    def __init__(self, transport: Optional[httpx.AsyncBaseTransport] = None):
        self.transport = transport

    async def _get(self, client, flow: str, key: str) -> list[dict]:
        params = {"startPeriod": f"{date.today().year - YEARS_OF_HISTORY}-01", "format": "csvfile"}
        r = await get_with_retry(client, OECD_DATA.format(flow=flow, key=key), params=params)
        return read_sdmx_csv(r.text)

    async def fetch_all(self) -> dict:
        cli_areas = sorted({a for areas in CLI_AREAS.values() for a in areas})
        cli_key = f"{'+'.join(cli_areas)}.M.LI+BCICP+CCICP.IX._Z.AA+TR.IX._Z.H"
        fin_key = f"{'+'.join(FIN_AREAS.values())}.M.{'+'.join(FIN_FIELDS)}......"
        async with httpx.AsyncClient(timeout=60, headers=HEADERS, transport=self.transport) as client:
            cli_rows, fin_rows = await asyncio.gather(
                self._get(client, CLI_FLOW, cli_key),
                self._get(client, FIN_FLOW, fin_key),
                return_exceptions=True,
            )
        if isinstance(cli_rows, Exception):
            cli = {r: {"cli_amplitude_adjusted": error(f"{type(cli_rows).__name__}: {cli_rows}")} for r in CLI_AREAS}
        else:
            cli = parse_cli(cli_rows)
        if isinstance(fin_rows, Exception):
            markets = {r: {"rate_10y": error(f"{type(fin_rows).__name__}: {fin_rows}")} for r in FIN_AREAS}
        else:
            markets = parse_markets(fin_rows)
        return {"cli": cli, "markets": markets}
