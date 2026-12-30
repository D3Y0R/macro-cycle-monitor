"""
Offline stand-ins for every data source, answering in the SAME formats the real APIs
use (captured from the live APIs on 20 Dec 2026). Lets you test the whole app, or
work on the frontend, without internet access or API keys.

Use:  from tests.fake_sources import install; install(main)   # patches the connectors
Or run the whole app on fake data:  python -m tests.fake_server   (from the backend folder)
"""
import json
import math
import zlib
from datetime import date, timedelta

import httpx

TODAY = date.today()


def wiggle(name: str, t: float, amp: float = 1.0, period: float = 18.0) -> float:
    """Deterministic, smooth pseudo-data: same inputs -> same numbers."""
    phase = (zlib.crc32(name.encode()) % 628) / 100
    return amp * math.sin(t / period + phase)


def months_back(n: int):
    y, m = TODAY.year, TODAY.month
    out = []
    for _ in range(n):
        m -= 1
        if m == 0:
            m, y = 12, y - 1
        out.append((y, m))
    return out[::-1]  # oldest first, ends last month


def business_days_back(n: int):
    d, out = TODAY - timedelta(days=1), []
    while len(out) < n:
        if d.weekday() < 5:
            out.append(d)
        d -= timedelta(days=1)
    return out[::-1]


# ── FRED ──────────────────────────────────────────────────────────────────────
FRED_LEVELS = {
    "T10Y2Y": 0.2, "T10Y3M": 0.5, "UNRATE": 4.3, "A191RL1Q225SBEA": 2.1, "CPIAUCSL": 320, "CPILFESL": 330,
    "PCEPI": 128, "PCEPILFE": 126, "M2SL": 22000, "FEDFUNDS": 4.1, "REAINTRATREARAT10Y": 1.9, "T10YIE": 2.3,
    "WALCL": 6.6e6, "GFDEGDQ188S": 121, "TOTALSL": 5100, "TDSP": 11.3, "BAMLH0A0HYM2": 3.4, "INDPRO": 103,
    "RSAFS": 740000, "HOUST": 1350, "ICSA": 225000, "PAYEMS": 160000, "UMCSENT": 64, "USREC": 0,
}
CURVE_LEVELS = {"DGS1MO": 4.31, "DGS3MO": 4.36, "DGS6MO": 4.60, "DGS1": 4.73, "DGS2": 4.70, "DGS3": 4.72,
                "DGS5": 4.80, "DGS7": 4.90, "DGS10": 4.99, "DGS20": 5.25, "DGS30": 5.20}


FRED_REFUSES: set = set()  # series ids that answer with an error


def fred(request: httpx.Request) -> httpx.Response:
    q = request.url.params
    if request.url.path.endswith("/releases/dates"):
        names = ["Consumer Price Index", "Employment Situation", "Gross Domestic Product",
                 "Personal Income and Outlays", "Advance Monthly Sales for Retail and Food Services",
                 "H.4.1 Factors Affecting Reserve Balances"]
        rel = [{"release_id": i, "release_name": n, "date": (TODAY + timedelta(days=5 + 9 * i)).isoformat()}
               for i, n in enumerate(names)]
        # FRED also lists hundreds of small releases per week, which come first in date order
        filler = [{"release_id": 500 + i, "release_name": f"Small daily release {i % 60}",
                   "date": (TODAY + timedelta(days=i // 300)).isoformat()} for i in range(1200)]
        rows, offset = filler + rel, int(q.get("offset", 0))
        return httpx.Response(200, json={"count": len(rows), "offset": offset, "limit": 1000,
                                         "release_dates": rows[offset:offset + min(int(q["limit"]), 1000)]})
    sid = q["series_id"]
    if sid in FRED_REFUSES:
        return httpx.Response(400, json={"error_message": "Bad Request."})
    start = date.fromisoformat(q["observation_start"])
    obs = []
    if sid in CURVE_LEVELS:
        for i, d in enumerate(business_days_back(300)):
            if d >= start:
                obs.append({"date": d.isoformat(), "value": f"{CURVE_LEVELS[sid] + wiggle(sid, i, 0.25, 40) - (300 - i) * 0.0008:.2f}"})
    else:
        base = FRED_LEVELS.get(sid, 1.0)
        monthly = [(y, m) for (y, m) in months_back(12 * (TODAY.year - start.year + 1)) if date(y, m, 1) >= start]
        for i, (y, m) in enumerate(monthly):
            if sid == "USREC":
                v = 1.0 if (y, m) in {(2001, 6), (2008, 11), (2009, 3), (2020, 4)} or (y == 2008 and m > 6) else 0.0
            elif base > 50:  # index/level series: steady growth so y/y works
                v = base * (1 + 0.025 * (i - len(monthly)) / 12) * (1 + wiggle(sid, i, 0.01))
            else:
                v = base + wiggle(sid, i, max(0.3, base * 0.15))
            obs.append({"date": f"{y:04d}-{m:02d}-01", "value": f"{v:.4f}"})
        obs.append({"date": f"{TODAY.year}-{TODAY.month:02d}-01", "value": "."})  # FRED's "missing" marker
    return httpx.Response(200, json={"observations": obs})


# ── World Bank ────────────────────────────────────────────────────────────────
WB_BASE = {"NY.GDP.MKTP.KD.ZG": 2.5, "FP.CPI.TOTL.ZG": 3.5, "NY.GNS.ICTR.ZS": 25, "BX.KLT.DINV.WD.GD.ZS": 2,
           "FS.AST.PRVT.GD.ZS": 110, "SP.POP.TOTL": 3e8, "SP.POP.GROW": 0.7, "SP.POP.65UP.TO.ZS": 14,
           "SP.POP.DPND": 52, "SP.URB.TOTL.IN.ZS": 65, "SP.DYN.LE00.IN": 75, "SL.UEM.TOTL.ZS": 5.5,
           "SL.UEM.1524.ZS": 13, "SL.UEM.TOTL.FE.ZS": 5.8, "SL.UEM.TOTL.MA.ZS": 5.2, "SL.TLF.CACT.ZS": 61}
WB_RESPONSE_ID = {"WLD": "1W", "EMU": "XC"}  # the live API relabels these two


def worldbank(request: httpx.Request) -> httpx.Response:
    parts = request.url.path.split("/")
    codes, ind = parts[parts.index("country") + 1].split(";"), parts[-1]
    base = WB_BASE.get(ind, 1.0)
    rows = []
    for code in codes:
        for y in range(TODAY.year - 1, TODAY.year - 31, -1):
            if ind == "FS.AST.PRVT.GD.ZS" and code == "ZQ" and y > 2020:
                continue
            k = (zlib.crc32(code.encode()) % 7) / 7 + 0.6
            rows.append({"country": {"id": WB_RESPONSE_ID.get(code, code), "value": code},
                         "date": str(y), "value": round(base * k + wiggle(code + ind, y, base * 0.08, 2.5), 3)})
    return httpx.Response(200, json=[{"page": 1, "pages": 1, "total": len(rows)}, rows])


# ── IMF ───────────────────────────────────────────────────────────────────────
IMF_GROUPS = ["WEOWORLD", "EURO", "ADVEC", "OEMDC", "DA", "WE", "MECA"]
IMF_COUNTRIES = {"USA": "United States", "CHN": "China", "JPN": "Japan", "GBR": "United Kingdom",
                 "DEU": "Germany", "FRA": "France", "ITA": "Italy", "ESP": "Spain", "NLD": "Netherlands",
                 "CAN": "Canada", "AUS": "Australia", "BRA": "Brazil", "IND": "India", "RUS": "Russia",
                 "ZAF": "South Africa", "MEX": "Mexico", "IDN": "Indonesia", "TUR": "Türkiye",
                 "SAU": "Saudi Arabia", "ARG": "Argentina", "NGA": "Nigeria", "EGY": "Egypt",
                 "UZB": "Uzbekistan", "KAZ": "Kazakhstan", "POL": "Poland", "SWE": "Sweden",
                 "NOR": "Norway", "CHE": "Switzerland", "KOR": "Korea", "VNM": "Vietnam"}
IMF_BASE = {"NGDP_RPCH": 3.0, "PCPIPCH": 3.5, "LUR": 6.0, "BCA_NGDPD": 0.0, "LP": 80, "NGDPD": 900,
            "NGDPDPC": 18000, "PPPSH": 1.2, "GGXWDG_NGDP": 75, "GGXCNL_NGDP": -3.5, "rev": 33, "exp": 37,
            "HH_LS": 55, "NFC_LS": 85, "PVD_LS": 140}


# Set to True to reproduce what a real run saw on 20 Dec 2026: www.imf.org -> HTTP 403
IMF_BLOCKED = False
SDMX_GROUPS = {"WEOWORLD": "G001", "EURO": "G163", "ADVEC": "G110", "OEMDC": "G200", "DA": "G505", "WE": "G205", "MECA": "G406"}


def imf(request: httpx.Request) -> httpx.Response:
    if IMF_BLOCKED:
        return httpx.Response(403, text="<html>Access Denied</html>")
    code = request.url.path.rsplit("/", 1)[-1]
    if code == "countries":
        return httpx.Response(200, json={"countries": {c: {"label": n} for c, n in IMF_COUNTRIES.items()}})
    base = IMF_BASE[code]
    areas = list(IMF_COUNTRIES) + IMF_GROUPS
    if code == "LUR":
        areas = list(IMF_COUNTRIES)  # live API: no aggregates for unemployment
    last = TODAY.year - 2 if code in ("HH_LS", "NFC_LS", "PVD_LS") else TODAY.year + 5  # WEO runs ahead
    vals = {}
    for a in areas:
        k = (zlib.crc32(a.encode()) % 9) / 6 + 0.5
        vals[a] = {str(y): round(base * k + wiggle(a + code, y, abs(base) * 0.1 + 0.8, 2.2), 2)
                   for y in range(1990, last + 1)}
    return httpx.Response(200, json={"values": {code: vals}})


def imf_sdmx(request: httpx.Request) -> httpx.Response:
    """IMF SDMX 3.0 API: key COUNTRY.INDICATOR.FREQUENCY, CSV with SDMX-CSV 2.0 columns."""
    key = request.url.path.rsplit("/", 1)[-1]
    countries, indicators, _ = key.split(".")
    lines = ["STRUCTURE,STRUCTURE_ID,ACTION,COUNTRY,INDICATOR,FREQUENCY,TIME_PERIOD,OBS_VALUE,SCALE"]
    dm_code = {"GGR_NGDP": "rev", "GGX_NGDP": "exp"}
    for ind in indicators.split("+"):
        payload = imf(httpx.Request("GET", f"https://x/{dm_code.get(ind, ind)}")) if not IMF_BLOCKED else None
        if payload is None:  # build values directly (same generator as the DataMapper fake)
            global_flag = globals()
            was = global_flag["IMF_BLOCKED"]; global_flag["IMF_BLOCKED"] = False
            payload = imf(httpx.Request("GET", f"https://x/{dm_code.get(ind, ind)}"))
            global_flag["IMF_BLOCKED"] = was
        vals = payload.json()["values"][dm_code.get(ind, ind)]
        for area, years in vals.items():
            code = SDMX_GROUPS.get(area, area)
            for y, v in years.items():
                lines.append(f"dataflow,IMF.RES:WEO(9.0.0),I,{code},{ind},A,{y},{v},")
    return httpx.Response(200, text="\ufeff" + "\n".join(lines))


# ── OECD ──────────────────────────────────────────────────────────────────────
OECD_HDR = ("DATAFLOW,REF_AREA,FREQ,MEASURE,UNIT_MEASURE,ACTIVITY,ADJUSTMENT,TRANSFORMATION,"
            "TIME_HORIZ,METHODOLOGY,TIME_PERIOD,OBS_VALUE,OBS_STATUS,UNIT_MULT,DECIMALS,BASE_PER")
FIN_LEVELS = {"USA": (4.2, 4.97), "EA20": (2.79, 4.01), "GBR": (3.62, 5.20), "JPN": (1.85, 2.64),
              "CHN": (1.5, 1.65), "CAN": (2.63, 3.72), "AUS": (4.93, 4.99), "CHE": (-0.05, 0.58)}


def oecd(request: httpx.Request) -> httpx.Response:
    path = request.url.path
    key = path.rsplit("/", 1)[-1]
    areas, _, measures, *_ = key.split(".")
    rows = [OECD_HDR]
    months = months_back(12 * 12)
    if "DF_CLI" in path:
        for area in areas.split("+"):
            for meas in measures.split("+"):
                adjs = ["AA", "TR"] if meas == "LI" else ["AA"]
                if area == "G4E" and meas != "LI" or area == "EA20" and meas == "LI":
                    continue  # live: no euro-area CLI; G4E has no confidence series
                for adj in adjs:
                    for i, (y, m) in enumerate(months[:-1] if adj == "AA" else months[:-3]):
                        v = 100 + wiggle(area + meas, i, 1.6, 9) if adj == "AA" else 100 + i * 0.2
                        rows.append(f"X,{area},M,{meas},IX,_Z,{adj},IX,_Z,H,{y}-{m:02d},{v:.4f},A,0,2,")
    else:  # DF_FINMARK
        for area in areas.split("+"):
            s3, l10 = FIN_LEVELS[area]
            for i, (y, m) in enumerate(months):
                if area == "GBR" and (y, m) > (2026, 2):
                    pass  # UK 3M interbank stops early 2026 in the live data
                else:
                    rows.append(f"X,{area},M,IR3TIB,PA,_Z,_Z,_Z,_Z,_Z,{y}-{m:02d},{s3 + wiggle(area, i, 0.6, 20) * (len(months) - i) / len(months):.3f},A,0,2,")
                rows.append(f"X,{area},M,IRLT,PA,_Z,_Z,_Z,_Z,_Z,{y}-{m:02d},{l10 + wiggle(area + 'L', i, 0.5, 25) * (len(months) - i) / len(months):.3f},A,0,2,")
                rows.append(f"X,{area},M,IRSTCI,PA,_Z,_Z,_Z,_Z,_Z,{y}-{m:02d},{s3 - 0.15 + wiggle(area, i, 0.6, 20) * (len(months) - i) / len(months):.3f},A,0,2,")
                rows.append(f"X,{area},M,SHARE,IX,_Z,_Z,_Z,_Z,_Z,{y}-{m:02d},{100 + i * 0.6 + wiggle(area + 'S', i, 8):.2f},A,0,2,")
                rows.append(f"X,{area},M,CCRE,IX,_Z,_Z,_Z,_Z,_Z,{y}-{m:02d},{100 + wiggle(area + 'R', i, 5):.2f},A,0,2,")
    return httpx.Response(200, text="\r\n".join(rows))


# ── BIS ───────────────────────────────────────────────────────────────────────
POLICY = {"US": 4.125, "XM": 2.5, "GB": 4.0, "JP": 1.25, "CN": 3.0, "CA": 2.75, "AU": 4.85, "CH": 0.0}
CREDIT = {"US": 142.5, "XM": 153.6, "GB": 130, "JP": 173.5, "CN": 202.1, "G2": 149.6, "5R": 153.9, "4T": 145.1}
GAP = {"US": -9.4, "XM": -15.7, "GB": -16.2, "JP": 5.0, "CN": -7.7}
DSR = {"US": 14.2, "GB": 13.0, "JP": 15.6, "CN": 19.0}


# BIS_DOWN reproduces 25 Dec 2026: every request answered 503 with the server's
# "Application is not available" page. BIS_FLAKY = n fails the next n requests only.
BIS_DOWN = False
BIS_FLAKY = 0
BIS_503 = ("<html><body><h1>Application is not available</h1><p>The application is currently not "
           "serving requests at this endpoint.</p></body></html>")


# BIS_V2_DOWN: only API v2 fails (to test the automatic switch to API v1)
BIS_V2_DOWN = False
BIS_V2_VERSIONS = {"WS_CBPOL": "1.0", "WS_TC": "2.0", "WS_CREDIT_GAP": "1.0", "WS_DSR": "1.0"}
BIS_LABELS = {"FREQ": "Frequency", "REF_AREA": "Reference area", "BORROWERS_CTY": "Borrowers' country",
              "US": "United States", "XM": "Euro area", "GB": "United Kingdom", "JP": "Japan",
              "CN": "China", "CA": "Canada", "AU": "Australia", "CH": "Switzerland",
              "G2": "All reporting economies", "5R": "Advanced economies", "4T": "Emerging market economies",
              "Q": "Quarterly", "M": "Monthly", "D": "Daily", "P": "Private non-financial sector"}
BIS_REQUESTS: list[str] = []   # which API each request went to, for tests


def bis(request: httpx.Request) -> httpx.Response:
    global BIS_FLAKY
    if BIS_DOWN:
        return httpx.Response(503, text=BIS_503)
    if BIS_FLAKY > 0:
        BIS_FLAKY -= 1
        return httpx.Response(503, text=BIS_503)
    parts = request.url.path.split("/")
    if "v2" in parts:
        BIS_REQUESTS.append("v2")
        if BIS_V2_DOWN:
            return httpx.Response(503, text=BIS_503)
        i = parts.index("dataflow")
        flow, version, key = parts[i + 2], parts[i + 3], parts[i + 4]
        if BIS_V2_VERSIONS.get(flow) != version:
            return httpx.Response(404, text="No Results Found")  # live v2: wrong version = 404
        return httpx.Response(200, text=bis_v2_csv(bis_v1_lines(flow, key)))
    BIS_REQUESTS.append("v1")
    flow, key = parts[parts.index("data") + 1], parts[parts.index("data") + 2]
    return httpx.Response(200, text="\n".join(bis_v1_lines(flow, key)))


# BIS_FILES: the bulk download files, which stayed online while the API was down in December 2026
BIS_FILES = False


def bis_file(request: httpx.Request) -> httpx.Response:
    """One zipped CSV per dataset, laid out like the real files (read on 30 Dec 2026): headers
    'FREQ:Frequency', cells 'Q: Quarterly', other sectors and countries mixed in, rows without a
    period, and 'NaN' on days without a rate."""
    import csv as _csv, io as _io, zipfile
    from connectors import bis as real
    if not BIS_FILES:
        return httpx.Response(503, text=BIS_503)
    flow = request.url.path.split("/")[-1].removesuffix("_csv_flat.zip")
    join = "+".join
    keys = {"WS_CBPOL": [f"D.{join(real.POLICY_AREAS)}", f"M.{join(real.POLICY_AREAS)}"],
            "WS_TC": [f"Q.{join(real.CREDIT_AREAS)}.P.A.M.770.A"], "WS_CREDIT_GAP": [f"Q.{join(real.GAP_AREAS)}.P.A.C"],
            "WS_DSR": [f"Q.{join(real.DSR_AREAS)}.P"]}[flow]
    lab = lambda c: f"{c}: {BIS_LABELS.get(c, 'Label ' + c)}"
    text = _io.StringIO()
    w = _csv.writer(text)
    for n, key in enumerate(keys):
        head, *body = [line.split(",") for line in bis_v1_lines(flow, key)]
        ti = head.index("TIME_PERIOD")
        if n == 0:
            w.writerow(["STRUCTURE", "STRUCTURE_ID", "ACTION"] + [f"{h}:{BIS_LABELS.get(h, h.title())}" for h in head[:ti]]
                       + ["TIME_PERIOD:Time period or range", "OBS_VALUE:Observation Value", "TITLE:Title"])
        start = ["dataflow", f"BIS:{flow}(1.0): Some title", "I"]
        w.writerow(start + [lab(c) for c in body[0][:ti]] + ["", "", "Describes the series, no value"])
        for r in body:
            dims = [lab(c) for c in r[:ti]]
            w.writerow(start + dims + [r[ti], r[ti + 1], "Title, with a comma"])
            w.writerow(start + [dims[0], "BR: Brazil"] + dims[2:] + [r[ti], "999", "Another country"])
            if ti > 2:
                w.writerow(start + dims[:2] + ["G: General government"] + dims[3:] + [r[ti], "999", "Another sector"])
        if key[0] == "D":
            w.writerow(start + [lab("D"), lab("US"), (TODAY - timedelta(days=1)).isoformat() + "x", "NaN", "No rate that day"])
    packed = _io.BytesIO()
    with zipfile.ZipFile(packed, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(f"{flow}_csv_flat.csv", text.getvalue())
    return httpx.Response(200, content=packed.getvalue(), headers={"Last-Modified": "Tue, 22 Dec 2026 16:12:41 GMT"})


def bis_v2_csv(v1_lines: list[str]) -> str:
    """Re-shape v1-style CSV into the messiest plausible SDMX-CSV 2.0 (labels=both):
    'ID: Label' headers and cells, a TITLE column with commas placed before TIME_PERIOD,
    attribute-only rows with no TIME_PERIOD, and a byte-order mark."""
    import csv as _csv, io as _io
    rows = [l.split(",") for l in v1_lines]
    head, body = rows[0], rows[1:]
    ti = head.index("TIME_PERIOD")
    lab = lambda c: f"{c}: {BIS_LABELS[c]}" if c in BIS_LABELS else c
    out = _io.StringIO()
    w = _csv.writer(out)
    w.writerow(["STRUCTURE", "STRUCTURE_ID", "ACTION"] + [lab(h) for h in head[:ti]] + ["TITLE", "TIME_PERIOD", "OBS_VALUE"])
    seen = set()
    for r in body:
        dims = [lab(c) for c in r[:ti]]
        if tuple(r[:ti]) not in seen:  # one attribute-only row per series
            seen.add(tuple(r[:ti]))
            w.writerow(["dataflow", "BIS:FLOW(1.0)", "I"] + dims + ["Series title, with a comma", "", ""])
        w.writerow(["dataflow", "BIS:FLOW(1.0)", "I"] + dims + ["Series title, with a comma", r[ti], r[ti + 1]])
    return "\ufeff" + out.getvalue()


def bis_v1_lines(flow: str, key: str) -> list[str]:
    freq, areas = key.split(".")[0], key.split(".")[1].split("+")
    quarters = [(y, q) for y in range(TODAY.year - 26, TODAY.year + 1) for q in range(1, 5)
                if (y, q) <= (TODAY.year, 2)]
    if flow == "WS_CBPOL":
        lines = ["FREQ,REF_AREA,TIME_PERIOD,OBS_VALUE"]
        if freq == "M":
            ms = months_back(12 * 26)
            for a in areas:
                for i, (y, m) in enumerate(ms):
                    # step pattern ending at today's level, last move ~3 months ago
                    v = POLICY[a] + (0.25 if i >= len(ms) - 3 else 0) * (0 if a in ("CH", "CN") else 1) * 0 \
                        + (0.5 if i < len(ms) - 4 else 0) * (1 if a in ("US", "XM", "GB", "CA") else 0)
                    lines.append(f"M,{a},{y}-{m:02d},{max(v, 0)}")
        else:
            days = [TODAY - timedelta(days=i) for i in range(3 * 365, 0, -1)]
            for a in areas:
                for d in days:
                    cut = (TODAY - d).days < 100
                    v = POLICY[a] + (0 if cut or a in ("CH", "CN", "JP", "AU") else 0.25)
                    lines.append(f"D,{a},{d.isoformat()},{v}")
    elif flow == "WS_TC":
        lines = ["FREQ,BORROWERS_CTY,TC_BORROWERS,TC_LENDERS,VALUATION,UNIT_TYPE,TC_ADJUST,TIME_PERIOD,OBS_VALUE"]
        for a in areas:
            for i, (y, q) in enumerate(quarters):
                lines.append(f"Q,{a},P,A,M,770,A,{y}-Q{q},{CREDIT[a] + (i - len(quarters)) * 0.2 + wiggle(a, i, 4, 8):.1f}")
    elif flow == "WS_CREDIT_GAP":
        lines = ["FREQ,BORROWERS_CTY,TC_BORROWERS,TC_LENDERS,CG_DTYPE,TIME_PERIOD,OBS_VALUE"]
        for a in areas:
            for i, (y, q) in enumerate(quarters):
                lines.append(f"Q,{a},P,A,C,{y}-Q{q},{GAP[a] + wiggle(a, i, 6, 10) * (len(quarters) - i) / len(quarters):.2f}")
    else:  # WS_DSR
        lines = ["FREQ,BORROWERS_CTY,DSR_BORROWERS,TIME_PERIOD,OBS_VALUE"]
        for a in areas:
            if a not in DSR:
                continue
            for i, (y, q) in enumerate(quarters):
                lines.append(f"Q,{a},P,{y}-Q{q},{DSR[a] + wiggle(a, i, 1.5, 10) * (len(quarters) - i) / len(quarters):.1f}")
    return lines


# ── ECB ───────────────────────────────────────────────────────────────────────
EA = {"3M": 2.80, "6M": 2.89, "1Y": 2.97, "2Y": 2.97, "3Y": 2.94, "5Y": 2.96, "7Y": 3.05,
      "10Y": 3.21, "15Y": 3.43, "20Y": 3.56, "30Y": 3.60}


def ecb(request: httpx.Request) -> httpx.Response:
    mats = request.url.path.rsplit(".", 1)[-1].split("+")
    lines = ["KEY,FREQ,REF_AREA,DATA_TYPE_FM,TIME_PERIOD,OBS_VALUE,TITLE"]
    for sr in mats:
        m = sr.replace("SR_", "")
        for i, d in enumerate(business_days_back(290)):
            v = EA[m] + wiggle(m, i, 0.2, 50) * (290 - i) / 290
            lines.append(f'YC.B.U2.{sr},B,U2,{sr},{d.isoformat()},{v:.6f},"Yield curve spot rate, {m}"')
    return httpx.Response(200, text="\n".join(lines))


ALL_DOWN = False  # every source answers "service unavailable"


def router(request: httpx.Request) -> httpx.Response:
    host = request.url.host
    if ALL_DOWN:
        return httpx.Response(503)
    if "stlouisfed" in host:
        return fred(request)
    if "worldbank" in host:
        return worldbank(request)
    if host == "api.imf.org":
        return imf_sdmx(request)
    if "imf.org" in host:
        return imf(request)
    if "oecd.org" in host:
        return oecd(request)
    if host == "data.bis.org":
        return bis_file(request)
    if "bis.org" in host:
        return bis(request)
    if "ecb.europa.eu" in host:
        return ecb(request)
    return httpx.Response(404, text="unknown host " + host)


def install(main_module):
    """Point every connector in main.py at the fake sources."""
    from connectors.bis import BISConnector
    from connectors.ecb import ECBConnector
    from connectors.fred import FREDConnector
    from connectors.imf import IMFConnector
    from connectors.oecd import OECDConnector
    from connectors.worldbank import WorldBankConnector
    t = httpx.MockTransport(router)
    main_module.FREDConnector = lambda: FREDConnector(api_key="offline-test", transport=t)
    main_module.WorldBankConnector = lambda: WorldBankConnector(transport=t)
    main_module.IMFConnector = lambda: IMFConnector(transport=t)
    main_module.OECDConnector = lambda: OECDConnector(transport=t)
    main_module.BISConnector = lambda: BISConnector(transport=t)
    main_module.ECBConnector = lambda: ECBConnector(transport=t)
