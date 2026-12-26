"""
Cycle Scoring Engine: turns raw data into Dalio-style cycle readings for every region

The same rules apply to every region; each region simply uses whichever inputs exist
for it, and the result reports exactly which inputs were used (so nothing is hidden).

Three scores
  short_cycle_score  -100 .. +100  Business-cycle momentum (contraction -> expansion)
  long_debt_score       0 .. 100   How stretched the long-term debt cycle is
  monetary_score     -100 .. +100  Monetary conditions (tight -> loose)

How an input becomes a score: each input is mapped linearly from a "low" to a "high"
reference value onto -100..+100 (clipped), optionally inverted, then weighted. Weights
are re-normalised over the inputs that exist, and `coverage` says what share of the
intended weight was available.

Phase (the OECD's four-quadrant business-cycle method, plus two Dalio overlays)
  level = short-cycle score above / below 0; direction = momentum rising / falling
  above & rising  -> Expansion      (Overheating if inflation is >=1.5pp above target
                                      and real policy rates are still low)
  above & falling -> Slowdown
  below & falling -> Contraction    (Deleveraging if the debt score is >= 70)
  below & rising  -> Recovery
"""
from typing import Optional

PHASE_COLORS = {
    "Recovery":     "#38bdf8",
    "Expansion":    "#22c55e",
    "Overheating":  "#f97316",
    "Slowdown":     "#eab308",
    "Contraction":  "#ef4444",
    "Deleveraging": "#a855f7",
}

# Input catalogue: key -> (label, unit, low, high, invert, source)
INPUTS = {
    # short cycle
    "cli_level":        ("OECD leading indicator (CLI)", "index", 97.0, 103.0, False, "OECD"),
    "cli_momentum":     ("CLI change over 6 months", "pts", -1.5, 1.5, False, "OECD"),
    "gdp_vs_trend":     ("GDP growth vs its 10-year average", "pp", -3.0, 3.0, False, "IMF"),
    "unemp_change":     ("Unemployment change over 2 years", "pp", -1.5, 1.5, True, "IMF / World Bank / FRED"),
    "curve_slope":      ("Yield curve slope (10Y minus 3M)", "pp", -1.0, 2.5, False, "OECD / FRED"),
    "business_conf":    ("Business confidence", "index", 97.0, 103.0, False, "OECD"),
    # debt cycle (higher = more stretched)
    "private_credit":   ("Private credit, % of GDP", "% GDP", 80.0, 220.0, False, "BIS"),
    "credit_gap":       ("Credit-to-GDP gap", "pp", -20.0, 15.0, False, "BIS"),
    "dsr":              ("Debt service ratio (private sector)", "% income", 10.0, 22.0, False, "BIS"),
    "govt_debt":        ("Government debt, % of GDP", "% GDP", 40.0, 140.0, False, "IMF"),
    "fiscal_balance":   ("Government budget balance, % of GDP", "% GDP", -8.0, 1.0, True, "IMF"),
    # monetary (higher = looser)
    "real_policy_rate": ("Real policy rate (policy rate minus inflation)", "%", -2.0, 4.0, True, "BIS + IMF/FRED"),
    "policy_change_12m": ("Policy rate change over 12 months", "pp", -1.5, 1.5, True, "BIS"),
    "curve_slope_mon":  ("Yield curve slope (10Y minus 3M)", "pp", -1.0, 2.5, False, "OECD / FRED"),
    "m2_growth":        ("Money supply (M2) growth", "% y/y", -2.0, 12.0, False, "FRED"),
    "hy_spread":        ("High-yield credit spread", "%", 2.5, 8.0, True, "FRED"),
}

WEIGHTS = {
    "short":    {"cli_level": 0.25, "cli_momentum": 0.20, "gdp_vs_trend": 0.20,
                 "unemp_change": 0.15, "curve_slope": 0.10, "business_conf": 0.10},
    "debt":     {"private_credit": 0.25, "credit_gap": 0.20, "dsr": 0.20,
                 "govt_debt": 0.20, "fiscal_balance": 0.15},
    "monetary": {"real_policy_rate": 0.35, "policy_change_12m": 0.25, "curve_slope_mon": 0.20,
                 "m2_growth": 0.10, "hy_spread": 0.10},
}
INFLATION_TARGET = 2.0


# ── small helpers ──────────────────────────────────────────────────────────────
def _data(node) -> list[dict]:
    return (node or {}).get("data") or [] if isinstance(node, dict) else []


def _latest(node) -> Optional[tuple[str, float]]:
    d = _data(node)
    return (d[0]["date"], float(d[0]["value"])) if d else None


def _value_back(node, steps: int) -> Optional[float]:
    d = _data(node)
    return float(d[steps]["value"]) if len(d) > steps else None


def _months_ago(node, months: int) -> Optional[float]:
    """Value about `months` months before the latest one (works for monthly/daily data)."""
    d = _data(node)
    if not d:
        return None
    y, m = int(d[0]["date"][:4]), int(d[0]["date"][5:7] or 1)
    m -= months
    while m <= 0:
        m += 12
        y -= 1
    target = f"{y:04d}-{m:02d}"
    for obs in d:
        if obs["date"][:7] <= target:
            return float(obs["value"])
    return None


def _norm(value: float, low: float, high: float, invert: bool) -> float:
    s = (value - low) / (high - low) * 200 - 100
    s = max(-100.0, min(100.0, s))
    return -s if invert else s


# ── gather inputs for a region ─────────────────────────────────────────────────
def gather_inputs(region: str, raw: dict) -> dict:
    """Collect the latest value (and its date) of every scoring input available for a region."""
    fred = raw.get("fred") or {}
    wb = (raw.get("wb") or {}).get(region) or {}
    imf = (raw.get("imf") or {}).get(region) or {}
    bis = (raw.get("bis") or {}).get(region) or {}
    oecd = raw.get("oecd") or {}
    cli = (oecd.get("cli") or {}).get(region) or {}
    mkt = (oecd.get("markets") or {}).get(region) or {}
    is_us = region == "us"
    got: dict = {}

    def put(key, value, as_of, note=""):
        if value is not None:
            got[key] = {"value": round(value, 3), "as_of": as_of, "note": note}

    # Short cycle
    if (c := _latest(cli.get("cli_amplitude_adjusted"))):
        put("cli_level", c[1], c[0], cli["cli_amplitude_adjusted"].get("area", ""))
        prev = _months_ago(cli["cli_amplitude_adjusted"], 6)
        if prev is not None:
            put("cli_momentum", c[1] - prev, c[0])
    if (b := _latest(cli.get("business_confidence"))):
        put("business_conf", b[1], b[0])

    growth = _data(imf.get("gdp_growth")) or _data(wb.get("gdp_growth"))
    if len(growth) >= 4:
        hist = [o["value"] for o in growth[1:11]]
        put("gdp_vs_trend", growth[0]["value"] - sum(hist) / len(hist), growth[0]["date"])

    if is_us and _data(fred.get("unemployment")):
        u = fred["unemployment"]
        then = _months_ago(u, 24)
        if then is not None:
            put("unemp_change", _latest(u)[1] - then, _latest(u)[0], "FRED monthly")
    else:
        unemp = imf.get("unemployment") if _data(imf.get("unemployment")) else wb.get("unemployment")
        if (u := _latest(unemp)) and (then := _value_back(unemp, 2)) is not None:
            put("unemp_change", u[1] - then, u[0])

    slope = None
    if is_us and (s := _latest(fred.get("spread_10y3m"))):
        slope = (s[1], s[0])
    elif (l := _latest(mkt.get("rate_10y"))) and (sh := _latest(mkt.get("rate_3m"))) and l[0] == sh[0]:
        slope = (l[1] - sh[1], l[0])
    if slope:
        put("curve_slope", slope[0], slope[1])
        put("curve_slope_mon", slope[0], slope[1])

    # Debt cycle
    if (v := _latest(bis.get("private_credit_gdp"))):
        put("private_credit", v[1], v[0])
    if (v := _latest(bis.get("credit_gap"))):
        put("credit_gap", v[1], v[0])
    if (v := _latest(bis.get("dsr"))):
        put("dsr", v[1], v[0])
    if (v := _latest(imf.get("govt_debt"))):
        put("govt_debt", v[1], v[0], "IMF estimate" if v[0] >= "2026" else "")
    if (v := _latest(imf.get("govt_balance"))):
        put("fiscal_balance", v[1], v[0])

    # Monetary
    inflation = None
    if is_us and (v := _latest(fred.get("cpi_yoy"))):
        inflation = v
    elif (v := _latest(imf.get("inflation"))) or (v := _latest(wb.get("inflation_cpi"))):
        inflation = v
    policy = _latest(bis.get("policy_rate_latest")) or _latest(bis.get("policy_rate"))
    proxy = (bis.get("policy_rate") or {}).get("proxy")
    if policy and inflation:
        put("real_policy_rate", policy[1] - inflation[1], policy[0],
            f"inflation as of {inflation[0]}" + (f"; policy rate = {proxy}" if proxy else ""))
    if policy and (then := _months_ago(bis.get("policy_rate"), 12)) is not None:
        put("policy_change_12m", policy[1] - then, policy[0])
    if is_us:
        if (v := _latest(fred.get("m2_growth"))):
            put("m2_growth", v[1], v[0])
        if (v := _latest(fred.get("hy_spread"))):
            put("hy_spread", v[1], v[0])

    # Context (not scored)
    if inflation:
        got["_inflation"] = {"value": round(inflation[1], 2), "as_of": inflation[0]}
    if policy:
        got["_policy_rate"] = {"value": policy[1], "as_of": policy[0]}
    return got


def _score(kind: str, inputs: dict) -> tuple[Optional[float], float, list[dict]]:
    weights = WEIGHTS[kind]
    used, total_w, acc = [], 0.0, 0.0
    for key, w in weights.items():
        if key not in inputs:
            continue
        label, unit, low, high, invert, source = INPUTS[key]
        s = _norm(inputs[key]["value"], low, high, invert)
        acc += s * w
        total_w += w
        used.append({"key": key, "label": label, "unit": unit, "value": inputs[key]["value"],
                     "as_of": inputs[key]["as_of"], "note": inputs[key].get("note", ""),
                     "source": source, "weight": w, "normalised": round(s, 1),
                     "range": [low, high], "inverted": invert})
    if not total_w:
        return None, 0.0, used
    return acc / total_w, total_w / sum(weights.values()), used


def score_region(region: str, raw: dict) -> dict:
    inputs = gather_inputs(region, raw)
    short, short_cov, short_used = _score("short", inputs)
    debt_raw, debt_cov, debt_used = _score("debt", inputs)
    mon, mon_cov, mon_used = _score("monetary", inputs)
    debt = None if debt_raw is None else (debt_raw + 100) / 2  # -> 0..100

    # Direction of momentum: CLI 6-month change if available, else change in GDP growth
    direction = None
    if "cli_momentum" in inputs:
        direction = inputs["cli_momentum"]["value"]
    else:
        imf = (raw.get("imf") or {}).get(region) or {}
        g = _data(imf.get("gdp_growth"))
        if len(g) >= 2:
            direction = g[0]["value"] - g[1]["value"]

    inflation = inputs.get("_inflation", {}).get("value")
    inflation_gap = None if inflation is None else round(inflation - INFLATION_TARGET, 2)
    real_rate = inputs.get("real_policy_rate", {}).get("value")

    if short is None:
        phase = "Insufficient data"
    else:
        rising = (direction or 0) >= 0
        if short >= 0 and rising:
            phase = "Expansion"
            if inflation_gap is not None and inflation_gap >= 1.5 and (real_rate is None or real_rate < 1):
                phase = "Overheating"
        elif short >= 0:
            phase = "Slowdown"
        elif not rising:
            phase = "Contraction"
            if debt is not None and debt >= 70:
                phase = "Deleveraging"
        else:
            phase = "Recovery"

    r = lambda x: None if x is None else round(x, 1)
    return {
        "short_cycle_score": r(short),
        "long_debt_score":   r(debt),
        "monetary_score":    r(mon),
        "cycle_phase":       phase,
        "phase_color":       PHASE_COLORS.get(phase, "#64748b"),
        "direction":         r(direction),
        "inflation":         inflation,
        "inflation_gap":     inflation_gap,
        "policy_rate":       inputs.get("_policy_rate"),
        "coverage":          {"short": round(short_cov, 2), "debt": round(debt_cov, 2),
                              "monetary": round(mon_cov, 2)},
        "inputs":            {"short": short_used, "debt": debt_used, "monetary": mon_used},
    }
