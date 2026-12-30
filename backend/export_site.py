"""
Data files for the public web version
=====================================
The web version is the same dashboard as plain files: no server and no API key inside.
GitHub runs this script once a day (.github/workflows/site.yml), then publishes the result.

    python export_site.py --out ../frontend/public/data            download fresh data, then export
    python export_site.py --out ../frontend/public/data --saved    export the last saved data

Safety rules, checked on every run:
  * series that are licensed for personal use only are removed, also from the scores
  * nothing is written if the FRED key appears anywhere in the output
  * if the main economies have no reading, the script stops and yesterday's site stays online
"""
import argparse
import asyncio
import json
import os
import sys
from pathlib import Path

import main
from connectors.fred import FRED_SERIES, PERSONAL_USE_ONLY

MUST_HAVE = ("us", "eurozone", "japan", "uk")


async def collect() -> dict:
    """Every endpoint the frontend reads, as {file name: payload}."""
    files = {"health": await main.health(), "cycle-scores": await main.get_cycle_scores(),
             "calendar": await main.get_calendar(), "methodology": await main.get_methodology(),
             "geo": await main.get_geo()}
    for source in main.SOURCES:
        files[f"raw-{source}"] = await main.get_raw_data(source)
    return files


def build(out: Path, saved: bool = False) -> int:
    for key in PERSONAL_USE_ONLY:
        FRED_SERIES.pop(key, None)  # not even downloaded for the web version
    if saved:
        main._load_saved()
        main._notes.clear()
    else:
        asyncio.run(main._do_refresh())
    raw = main.cache.get("raw")
    if not raw:
        print("STOP: no data at all.", main._last_error or "")
        return 1

    for key in PERSONAL_USE_ONLY:  # a saved copy from your own dashboard can still hold them
        (raw.get("fred") or {}).pop(key, None)
    main.cache["scores"] = main.compute_cycle_scores(raw)
    missing = [r for r in MUST_HAVE if main.cache["scores"][r]["cycle_phase"] == "Insufficient data"]
    if missing:
        print("STOP: no reading for", ", ".join(missing), "| warnings:", main._warnings)
        return 1

    texts = {name: json.dumps(payload, separators=(",", ":"), allow_nan=False) for name, payload in asyncio.run(collect()).items()}
    key = os.environ.get("FRED_API_KEY", "")
    if key and any(key in t for t in texts.values()):
        print("STOP: the FRED key was found in the output. Nothing was written.")
        return 1

    out.mkdir(parents=True, exist_ok=True)
    for name, text in texts.items():
        (out / f"{name}.json").write_text(text)
    print(f"Wrote {len(texts)} files, {sum(map(len, texts.values())) / 1e6:.1f} MB, to {out}")
    for r in MUST_HAVE:
        print(f"  {r}: {main.cache['scores'][r]['cycle_phase']}")
    for w in main._warnings:
        print("  note:", w)
    return 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Export the data files of the public web version")
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--saved", action="store_true", help="use the last saved data instead of downloading")
    a = ap.parse_args()
    if not a.saved and not os.environ.get("FRED_API_KEY"):
        sys.exit("STOP: FRED_API_KEY is not set. On GitHub: Settings > Secrets and variables > Actions > New repository secret.")
    sys.exit(build(a.out, a.saved))
