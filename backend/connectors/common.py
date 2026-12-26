"""
Shared helpers for all connectors.

Every connector returns data in the same shape so the rest of the app can treat
sources alike:
    {"data": [{"date": "2026-11", "value": 1.23}, ...]}   newest first
or, when something went wrong,
    {"error": "what happened", "data": []}
"""
import asyncio
import csv
import io
from collections import defaultdict
from datetime import date
from typing import Iterable, Optional

import httpx

# Some official sites (the IMF in particular) block Python's default identity with
# HTTP 403, so every connector introduces itself like a normal browser.
BROWSER_HEADERS = {
    "User-Agent": ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                   "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"),
}

# Temporary server problems worth retrying: rate limits and "server busy / down" answers.
# (A 403 or 404 means "no" and is not retried.)
RETRY_STATUSES = {429, 500, 502, 503, 504}
RETRY_ATTEMPTS = 3
RETRY_BASE_DELAY = 2.0   # seconds; doubles each time (2s, 4s). Tests set this to 0.


async def get_with_retry(client: httpx.AsyncClient, url: str, **kwargs) -> httpx.Response:
    """GET that retries brief outages (429/5xx, timeouts, dropped connections) with
    exponential backoff, then raises like raise_for_status() if the server still refuses."""
    for attempt in range(1, RETRY_ATTEMPTS + 1):
        try:
            r = await client.get(url, **kwargs)
        except (httpx.TimeoutException, httpx.NetworkError):
            if attempt == RETRY_ATTEMPTS:
                raise
        else:
            if r.status_code not in RETRY_STATUSES or attempt == RETRY_ATTEMPTS:
                r.raise_for_status()
                return r
            retry_after = r.headers.get("Retry-After", "")
            if retry_after.isdigit():  # the server says how long to wait (capped at 20s)
                await asyncio.sleep(min(int(retry_after), 20) if RETRY_BASE_DELAY else 0)
                continue
        await asyncio.sleep(RETRY_BASE_DELAY * 2 ** (attempt - 1))
    raise RuntimeError("unreachable")


def series(points: Iterable[tuple[str, float]], limit: Optional[int] = None) -> dict:
    """Build a {"data": [...]} series from (date, value) pairs, newest first."""
    data = [{"date": d, "value": round(float(v), 4)} for d, v in points if v is not None]
    data.sort(key=lambda o: o["date"], reverse=True)
    return {"data": data[:limit] if limit else data}


def error(message: str) -> dict:
    """A failed series: keeps the reason so /api/health can report it."""
    first_line = str(message).splitlines()[0] if str(message) else "unknown error"
    return {"error": first_line[:200], "data": []}


def read_sdmx_csv(text: str) -> list[dict]:
    """Parse the CSV that SDMX APIs (OECD, BIS, ECB) return into a list of row dicts.
    Columns are looked up by name, so it doesn't matter if a provider reorders them."""
    return list(csv.DictReader(io.StringIO(text)))


def group_rows(rows: list[dict], key_cols: list[str], time_col: str = "TIME_PERIOD",
               value_col: str = "OBS_VALUE") -> dict[tuple, list[tuple[str, float]]]:
    """Group SDMX rows into {(key values...): [(date, value), ...]}, skipping blanks."""
    out: dict[tuple, list] = defaultdict(list)
    for row in rows:
        raw = (row.get(value_col) or "").strip()
        if not raw or raw.upper() == "NAN":
            continue
        try:
            value = float(raw)
        except ValueError:
            continue
        out[tuple(row.get(c, "") for c in key_cols)].append((row[time_col], value))
    return out


def years_ago(n: int) -> int:
    return date.today().year - n
