"""
ECB Connector: euro-area government bond yield curve

Source: ECB Data Portal API (no key), dataset YC.
Key B.U2.EUR.4F.G_N_A.SV_C_YM.SR_<maturity>
    U2 = euro area, G_N_A = AAA-rated central government bonds,
    SV_C_YM = Svensson model, continuous compounding, SR_ = spot rate for that maturity.
Daily data. Verified against the live API on 20 Dec 2026.
"""
from datetime import date, timedelta
from typing import Optional

import httpx

from .common import BROWSER_HEADERS, error, get_with_retry, group_rows, read_sdmx_csv, series

ECB_URL = "https://data-api.ecb.europa.eu/service/data/YC/B.U2.EUR.4F.G_N_A.SV_C_YM.{maturities}"
MATURITIES = ["3M", "6M", "1Y", "2Y", "3Y", "5Y", "7Y", "10Y", "15Y", "20Y", "30Y"]


class ECBConnector:
    def __init__(self, transport: Optional[httpx.AsyncBaseTransport] = None):
        self.transport = transport

    async def fetch_all(self) -> dict:
        start = (date.today() - timedelta(days=420)).isoformat()  # enough for "1 year ago"
        url = ECB_URL.format(maturities="+".join(f"SR_{m}" for m in MATURITIES))
        async with httpx.AsyncClient(timeout=60, headers=BROWSER_HEADERS, transport=self.transport) as client:
            r = await get_with_retry(client, url, params={"startPeriod": start, "format": "csvdata"})
        grouped = group_rows(read_sdmx_csv(r.text), ["DATA_TYPE_FM"])
        curve = {m: (series(grouped[(f"SR_{m}",)]) if (f"SR_{m}",) in grouped else error("no rows returned"))
                 for m in MATURITIES}
        return {"ea_curve": curve}
