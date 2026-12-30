# Macro Cycle Monitor: Dalio framework dashboard

A macro dashboard that shows where economies sit in the short-term and long-term debt
cycles described by Ray Dalio. All data comes live from official public sources (FRED,
IMF, World Bank, OECD, BIS, ECB).

**[Open the live dashboard](https://d3y0r.github.io/macro-cycle-monitor/)**: nothing to
install, works on phones and computers, updated every day.

You can also run your own copy, which updates whenever you click REFRESH DATA
(see *Running it* below).

> Independent project, not affiliated with or endorsed by Ray Dalio, Bridgewater
> Associates or any of the data providers. For education and research only; not
> investment advice.

## What's inside (tabs)

| Tab | What it shows |
|---|---|
| **Overview** | Cycle phase per region, three scores (business cycle, debt, monetary) and what drives them |
| **Indicators** | ~50 indicators (growth, prices, labour, population, money & rates, debt & credit, external) for up to 8 regions, with definitions and a table view |
| **Geography** | World map of IMF data for ~190 countries, with a year slider, country history, rankings and regional aggregates |
| **Rates & Curves** | US and euro-area yield curves (latest, 1 month ago, 1 year ago), curve spreads vs US recessions since 1980, policy rates of 8 central banks, a cross-country rate table, credit spreads, breakevens |
| **Calendar** | 2027 decision dates for the Fed, ECB, BoE, BoJ, BoC, RBA and SNB, with countdowns, current rate, last move, a market-pricing signal, what is published at each meeting, and upcoming US data releases |
| **Leading Indicators** | The business-cycle clock (OECD leading indicator level vs momentum), plus leading-indicator, business and consumer confidence charts |
| **Region Detail** | Every input behind each score, with its value, date, source, scaling and weight |
| **Theory & Glossary** | Dalio's framework, how phases and scores are calculated (live weights), searchable indicator glossary, abbreviations, data sources, limitations |

## Architecture

```
React frontend (Vite + Recharts + d3-geo)          src/App.jsx = shell, src/tabs/* = one file per tab
        │  /api/*
FastAPI backend                                      main.py = endpoints, refresh, cache + last good copy on disk
  ├─ cycle_engine.py   scores + phase rules (same rules for every region)
  ├─ calendar_data.py  central bank dates (update once a year)
  └─ connectors/       one file per source, all return {"data": [{date, value}, ...]}
       fred.py  worldbank.py  imf.py  oecd.py  bis.py  ecb.py
```

## Running it

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Python 3.11+
and Node 18+ for the no-Docker route) and git.

### 0. Get the code
```bash
git clone https://github.com/D3Y0R/macro-cycle-monitor.git
cd macro-cycle-monitor
```

### 1. FRED key (free, recommended)
Every user needs their own key: get one at https://fred.stlouisfed.org/docs/api/api_key.html,
then copy the template and paste your key into it:
```bash
cp backend/env.example backend/.env      # then edit backend/.env: FRED_API_KEY=your_key
```
`backend/.env` is git-ignored, so your key never ends up on GitHub. Without a key the app
still runs; US-only data is skipped.

### 2a. With Docker
```bash
docker compose up --build        # current Docker Desktop: "docker compose", no hyphen
```
Open http://localhost:3000 and click **REFRESH DATA** (takes 30-60 seconds).

### 2b. Without Docker (two Terminal windows)
```bash
# window 1: backend
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000

# window 2: frontend
cd frontend
npm install
npm run dev                      # open http://localhost:5173
```

### Updating after you replace files
Docker: `docker compose up --build` (the `--build` picks up new code and new npm packages).

### On your phone
- **Live dashboard:** open the link in Safari, tap Share, then *Add to Home Screen*. It gets its
  own icon and opens full screen.
- **Your own copy:** while Docker is running, open `http://YOUR-COMPUTER-NAME.local:3000` on a
  phone that uses the same Wi-Fi. On a Mac the name is in System Settings > General > Sharing.

## The public web version

GitHub Pages can only host plain files, so the public version has no backend. Instead,
[`.github/workflows/site.yml`](.github/workflows/site.yml) runs once a day on GitHub: it tests the
code, downloads fresh data with `backend/export_site.py`, builds the frontend in "web" mode and
publishes the result. If a step fails, the previous version stays online. It differs from your own
copy in two ways:

- It updates once a day instead of when you click a button.
- It leaves out the two series that are licensed for personal use only (see *Data terms*), so the US
  monetary score uses one input fewer.

**To put your own copy online:** fork this repository, add your FRED key under Settings > Secrets
and variables > Actions as `FRED_API_KEY`, choose *GitHub Actions* as the source under Settings >
Pages, then start "Public dashboard" on the Actions page. GitHub pauses daily jobs after 60 days
without any change in the repository; the same page has the button to switch it back on.

To build it on your own computer from your last saved data:
```bash
cd backend && python export_site.py --saved --out ../frontend/public/data
cd ../frontend && npm run build:web && npm run preview
```

## Checking that data arrived

The status bar shows **DEMO** (placeholder) or **LIVE**, plus a red warning if any source
failed (click it for the details). http://localhost:8000/api/health lists warnings such as `IMF: 61 of 66 series returned data`.

## When a source is down

- Brief hiccups (rate limits, "server busy" answers, dropped connections) are retried
  automatically, up to 3 times.
- Each source's last successful download is saved in `backend/data/last_good/` (kept across
  Docker rebuilds). If a source is down during a refresh, its saved copy is used and the
  status bar says from when. Saved data is also loaded at startup, so the dashboard is live
  straight away after a restart.
- If the BIS is down and nothing is saved yet, policy rates come from the OECD overnight
  interbank rate instead, marked "(stand-in)" in the calendar.
- The BIS is read through its API v2 first, then API v1, then its bulk download files;
  /api/health "notes" say which one was used.

## Offline testing (no internet or key needed)

```bash
cd backend
python -m tests.test_offline     # full refresh on fake data in the real API formats + checks
python -m tests.fake_server      # run the whole backend on fake data, then start the frontend
FAKE_BIS_DOWN=1 python -m tests.fake_server     # same, with the BIS down (as on 25 Dec 2026)
```

## API endpoints

| Endpoint | Description |
|---|---|
| `POST /api/refresh` | Start a background refresh |
| `GET /api/health` | Status, last refresh time, warnings |
| `GET /api/cycle-scores` | Scores, phase and inputs for all regions |
| `GET /api/region/{region}` | Everything for one region |
| `GET /api/raw/{source}` | Raw data: `fred`, `wb`, `imf`, `oecd`, `bis`, `ecb` |
| `GET /api/geo` | Country-level IMF data for the world map |
| `GET /api/calendar` | Central bank meetings + live rates and signals + US releases |
| `GET /api/methodology` | The scoring inputs, ranges and weights in use |

## Data sources (all official, verified live on 20 Dec 2026)

- **FRED**: US macro, inflation, money, yields and the full Treasury curve, activity, credit spreads, recession dates, release calendar (key needed)
- **IMF DataMapper**: GDP, inflation, unemployment, government debt and balance, current account, population, GDP per person, private debt, for all countries and groups
- **World Bank**: population and demographics, youth/female/male unemployment, labour participation, savings, FDI
- **OECD**: leading indicators, business and consumer confidence, 3-month and 10-year rates, share prices, real exchange rates
- **BIS**: policy rates and decisions, private credit-to-GDP, credit-to-GDP gaps, debt service ratios (API v2 at stats.bis.org/api/v2; automatic backups: API v1, then the bulk files at data.bis.org)
- **ECB**: euro-area AAA yield curve

## Data terms

This repository contains code only. Your own copy downloads the data with your own access;
the public web version downloads it once a day. Each provider's terms apply to its data; the
links are at the bottom of every page of the dashboard. Scores, phases and rates of change are
this project's own calculations.

This product uses the FRED® API but is not endorsed or certified by the Federal Reserve
Bank of St. Louis. By using FRED data you agree to the
[FRED® API Terms of Use](https://fred.stlouisfed.org/docs/api/terms_of_use.html). Two
FRED series used here are owned by third parties and are for personal use only:
the ICE BofA US High Yield spread (`BAMLH0A0HYM2`) and University of Michigan consumer
sentiment (`UMCSENT`). The public web version does not download or show them.

## Yearly maintenance

Central banks publish next year's meeting dates once a year (usually mid-year). Add the
2028 dates to `backend/calendar_data.py`, copying them from each bank's official page
(links are in the file).

## Known limitations

- No euro-area or emerging-market OECD leading indicator: Eurozone uses "Big 4 Europe", EM
  regions use GDP-based momentum. World/DM/EM have no single central bank, so no monetary score.
- Annual IMF/World Bank data lags; the current year is an IMF estimate. BIS credit data lags ~2 quarters.
- The UK 3-month interbank series (OECD) stopped in early 2026; the UK market signal shows as stale.
- Reserve-currency shares (IMF COFER) are not connected yet: the old API was retired.
- The IMF's DataMapper (www.imf.org) may refuse requests from the backend (HTTP 403, seen on
  20 Dec 2026). The backend then switches automatically to the IMF's official SDMX API
  (api.imf.org) for the same World Economic Outlook data; /api/health "notes" say which route
  was used. On that route household / corporate / private debt are not available.
  To simulate it offline: `FAKE_IMF_BLOCKED=1 python -m tests.fake_server`.
- Score thresholds and weights are documented judgement calls, not model estimates. Not investment advice.

## License

MIT, see [LICENSE](LICENSE). Made by [D3Y0R](https://github.com/D3Y0R). Data remains
subject to each provider's own terms (see *Data terms* above).
