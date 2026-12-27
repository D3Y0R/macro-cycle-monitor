// ─────────────────────────────────────────────────────────────────────────────
// Shared configuration: regions, colours, cycle phases and the indicator catalog.
// The Theory & Glossary tab is generated from this file, so definitions written
// here appear everywhere automatically.
// ─────────────────────────────────────────────────────────────────────────────

// Relative path: Vite's dev proxy (vite.config.js) and nginx (Docker) forward /api to the backend.
export const API_BASE = "/api";

// The public web version (npm run build:web) is the same dashboard without a backend: it reads
// data files that GitHub rebuilds once a day (backend/export_site.py, .github/workflows/site.yml).
export const WEB = import.meta.env.MODE === "web";
export const REPO_URL = import.meta.env.VITE_REPO_URL || "";

export const REGIONS = {
  world:    { label: "Global",          flag: "🌍", group: "Global" },
  dm:       { label: "Dev. Markets",    flag: "📈", group: "Global" },
  em:       { label: "Em. Markets",     flag: "📊", group: "Global" },
  us:       { label: "United States",   flag: "🇺🇸", group: "Developed" },
  eurozone: { label: "Eurozone",        flag: "🇪🇺", group: "Developed" },
  japan:    { label: "Japan",           flag: "🇯🇵", group: "Developed" },
  uk:       { label: "United Kingdom",  flag: "🇬🇧", group: "Developed" },
  china:    { label: "China",           flag: "🇨🇳", group: "Emerging" },
  em_asia:  { label: "EM Asia",         flag: "🌏", group: "Emerging" },
  em_latam: { label: "EM LatAm",        flag: "🌎", group: "Emerging" },
  em_emea:  { label: "EM Mid-East & C.Asia", flag: "🌍", group: "Emerging" },
};
export const regionName = (r) => (REGIONS[r] ? `${REGIONS[r].flag} ${REGIONS[r].label}` : r);

// Categorical palette (dark mode), validated for colour-blind separation when used
// in THIS order. Never cycle it: at most 8 series on one chart.
export const SERIES = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"];
// Sequential (magnitude) ramp, dark surface: low = dark -> high = light
export const SEQ = ["#0e3d7e", "#1757ac", "#1b64be", "#2370cd", "#338ced", "#519ced", "#84b9f3", "#b6d5f8", "#cce3fd"];
// Diverging: red (negative) -> grey (zero) -> blue (positive)
export const DIV = { neg: "#eb6263", mid: "#383838", pos: "#338ced" };

export const UI = {
  bg: "#020617", card: "#0f172a", border: "#1e293b", grid: "#1e293b",
  text: "#e2e8f0", text2: "#94a3b8", text3: "#64748b", text4: "#475569",
  accent: "#38bdf8", warn: "#fbb315", bad: "#dc3c3d", good: "#0aac23",
  mono: "'Space Mono', monospace",
};

// ── Cycle phases (OECD four-quadrant method + two Dalio overlays) ────────────
export const PHASES = {
  Recovery:     { color: "#38bdf8", desc: "Activity is below trend but improving. Leading indicators have turned up; central banks are usually still easy. Historically a strong period for risk assets." },
  Expansion:    { color: "#22c55e", desc: "Activity is above trend and still improving. Credit grows, earnings rise; policy starts to normalise." },
  Overheating:  { color: "#f97316", desc: "Above-trend, improving activity with inflation at least 1.5pp above target and policy not yet restrictive (real policy rate below 1%, or unknown for aggregates): pressure on central banks to tighten." },
  Slowdown:     { color: "#eab308", desc: "Activity is still above trend but momentum is fading. Leading indicators have rolled over; defensive positioning becomes more attractive." },
  Contraction:  { color: "#ef4444", desc: "Activity is below trend and still weakening. Unemployment tends to rise and central banks ease." },
  Deleveraging: { color: "#a855f7", desc: "Contraction combined with a stretched debt position: the conditions Dalio describes for a deleveraging, where debt has to be reduced through austerity, defaults, money printing or redistribution." },
  "Insufficient data": { color: "#64748b", desc: "Not enough data is available yet for this region." },
};

// ── Indicator catalog ────────────────────────────────────────────────────────
// source: where the data lives in the backend's raw payload
//   wb / imf / bis -> raw[source][region][key]      oecd_cli / oecd_mkt -> raw.oecd.cli|markets[region][key]
//   fred -> raw.fred[key] (United States only)
// freq: A annual, Q quarterly, M monthly, W weekly, D daily      scale: multiply values for display
// good: "up" (higher is better), "down" (lower is better) or null (neither)
export const INDICATORS = {
  // Growth & activity
  gdp_growth:        { group: "Growth & activity", label: "Real GDP growth", unit: "%", source: "imf", freq: "A", good: "up",
    def: "Annual % change in the volume of everything an economy produces, after removing inflation. The current year is an IMF estimate.",
    why: "The broadest measure of the business cycle. Dalio's short-term cycle shows up as swings in this number around its trend." },
  gdp_usd:           { group: "Growth & activity", label: "GDP (US$ billions)", unit: "$bn", source: "imf", freq: "A", good: null,
    def: "Size of the economy in current US dollars (IMF).", why: "Shows economic weight; changes also reflect exchange rates." },
  gdp_per_capita:    { group: "Growth & activity", label: "GDP per person (US$)", unit: "$", source: "imf", freq: "A", good: "up",
    def: "GDP divided by population, in current US dollars.", why: "A rough measure of living standards and productivity." },
  world_gdp_share:   { group: "Growth & activity", label: "Share of world GDP (PPP)", abbr: "PPP", unit: "%", source: "imf", freq: "A", good: null,
    def: "Share of world output measured at purchasing-power parity (adjusting for price differences between countries).",
    why: "Dalio's 'empire cycle' tracks shifts in economic weight between powers; this is the cleanest single proxy." },
  industrial_production_yoy: { group: "Growth & activity", label: "US industrial production", abbr: "IP", unit: "% y/y", source: "fred", freq: "M", good: "up",
    def: "Output of factories, mines and utilities vs a year earlier.", why: "A timely, cyclical slice of the economy; turns early in downturns." },
  retail_sales_yoy:  { group: "Growth & activity", label: "US retail sales", unit: "% y/y", source: "fred", freq: "M", good: "up",
    def: "Nominal sales at retailers and restaurants vs a year earlier.", why: "Consumer spending is ~70% of US GDP; this is its fastest monthly read." },
  housing_starts:    { group: "Growth & activity", label: "US housing starts", unit: "k (ann. rate)", source: "fred", freq: "M", good: "up",
    def: "New homes started, thousands, seasonally adjusted annual rate.", why: "Housing is the most interest-rate-sensitive sector; it leads the cycle." },
  payrolls_change:   { group: "Labour market", label: "US jobs added (payrolls)", abbr: "NFP", unit: "k / month", source: "fred", freq: "M", good: "up",
    def: "Monthly change in non-farm payroll employment, thousands.", why: "The headline monthly jobs number markets react to most." },
  jobless_claims:    { group: "Labour market", label: "US initial jobless claims", unit: "per week", source: "fred", freq: "W", good: "down",
    def: "New claims for unemployment insurance each week.", why: "The most timely labour indicator: a sustained rise has preceded every US recession." },

  // Leading & sentiment
  cli:               { group: "Leading & sentiment", label: "OECD leading indicator", abbr: "CLI", unit: "index", source: "oecd_cli", key: "cli_amplitude_adjusted", freq: "M", good: "up",
    def: "OECD Composite Leading Indicator, amplitude-adjusted: combines series that tend to turn 6-9 months before the economy. 100 = trend growth.",
    why: "Above 100 = above-trend growth; the direction of travel signals turning points. The backbone of our phase classification." },
  business_confidence: { group: "Leading & sentiment", label: "Business confidence", abbr: "BCI", unit: "index", source: "oecd_cli", freq: "M", good: "up",
    def: "OECD composite of business surveys (orders, production expectations), 100 = long-run average.", why: "Firms' hiring and investment plans follow their confidence." },
  consumer_confidence: { group: "Leading & sentiment", label: "Consumer confidence", abbr: "CCI", unit: "index", source: "oecd_cli", freq: "M", good: "up",
    def: "OECD composite of household surveys, 100 = long-run average.", why: "Signals future spending and saving behaviour." },
  consumer_sentiment: { group: "Leading & sentiment", label: "US consumer sentiment (UMich)", unit: "index", source: "fred", freq: "M", good: "up",
    def: "University of Michigan survey of US consumers.", why: "Includes inflation expectations; watched closely by the Fed." },

  // Prices
  inflation:         { group: "Prices", label: "CPI inflation", abbr: "CPI", unit: "%", source: "imf", freq: "A", good: null,
    def: "Annual average % change in consumer prices (IMF; current year estimated).", why: "Inflation vs target tells you which way central banks lean." },
  cpi_yoy:           { group: "Prices", label: "US CPI inflation", abbr: "CPI", unit: "% y/y", source: "fred", freq: "M", good: null,
    def: "Consumer price index vs a year earlier.", why: "The headline US inflation number." },
  core_cpi_yoy:      { group: "Prices", label: "US core CPI", unit: "% y/y", source: "fred", freq: "M", good: null,
    def: "CPI excluding food and energy.", why: "Strips out volatile items to show underlying inflation." },
  core_pce_yoy:      { group: "Prices", label: "US core PCE", abbr: "PCE", unit: "% y/y", source: "fred", freq: "M", good: null,
    def: "Personal consumption expenditures price index excluding food and energy.", why: "The measure the Fed actually targets at 2%." },
  breakeven_10y:     { group: "Prices", label: "US 10Y breakeven inflation", unit: "%", source: "fred", freq: "M", good: null,
    def: "10-year Treasury yield minus the inflation-protected (TIPS) yield: the inflation rate markets are pricing.", why: "Shows whether long-run inflation expectations are anchored." },

  // Labour market
  unemployment:      { group: "Labour market", label: "Unemployment rate", unit: "%", source: "wb", freq: "A", good: "down",
    def: "Share of the labour force without work and looking for it (ILO estimate, World Bank).", why: "Rising unemployment is the clearest sign of contraction; it lags GDP slightly." },
  youth_unemployment: { group: "Labour market", label: "Youth unemployment (15-24)", unit: "%", source: "wb", freq: "A", good: "down",
    def: "Unemployment rate among people aged 15-24.", why: "Usually two to three times the overall rate; reacts earliest and hardest in downturns." },
  female_unemployment: { group: "Labour market", label: "Female unemployment", unit: "%", source: "wb", freq: "A", good: "down",
    def: "Unemployment rate, women.", why: "Gender gaps show structural labour-market differences." },
  male_unemployment: { group: "Labour market", label: "Male unemployment", unit: "%", source: "wb", freq: "A", good: "down",
    def: "Unemployment rate, men.", why: "Male unemployment is often more cyclical (construction, manufacturing)." },
  labour_participation: { group: "Labour market", label: "Labour force participation", unit: "%", source: "wb", freq: "A", good: "up",
    def: "Share of people aged 15+ who work or are looking for work.", why: "Falling participation can hide weakness that the unemployment rate misses." },
  us_unemployment:   { group: "Labour market", label: "US unemployment (monthly)", unit: "%", source: "fred", key: "unemployment", freq: "M", good: "down",
    def: "US unemployment rate, monthly (BLS via FRED).", why: "A 0.5pp rise from its low has marked every US recession (the 'Sahm rule')." },

  // Population ("census")
  population:        { group: "Population", label: "Population", unit: "million", scale: 1e-6, source: "wb", freq: "A", good: null,
    def: "Total population (World Bank compilation of national censuses and UN estimates).", why: "Population growth sets the long-run speed limit of an economy." },
  population_growth: { group: "Population", label: "Population growth", unit: "%", source: "wb", freq: "A", good: null,
    def: "Annual % change in population.", why: "Shrinking populations (Japan, China) weigh on growth and raise debt burdens per worker." },
  population_65plus: { group: "Population", label: "Population aged 65+", unit: "% of total", source: "wb", freq: "A", good: null,
    def: "Share of the population aged 65 and over.", why: "Ageing raises pension and health spending and lowers potential growth." },
  age_dependency:    { group: "Population", label: "Age dependency ratio", unit: "per 100", source: "wb", freq: "A", good: "down",
    def: "Children and over-65s per 100 people of working age (15-64).", why: "Fewer workers per dependant means more pressure on public finances." },
  urban_population:  { group: "Population", label: "Urban population", unit: "% of total", source: "wb", freq: "A", good: null,
    def: "Share of people living in urban areas.", why: "Urbanisation has been a key growth engine for emerging markets." },
  life_expectancy:   { group: "Population", label: "Life expectancy", unit: "years", source: "wb", freq: "A", good: "up",
    def: "Life expectancy at birth.", why: "A broad measure of development and health." },

  // Money & rates
  policy_rate:       { group: "Money & rates", label: "Central bank policy rate", unit: "%", source: "bis", freq: "M", good: null,
    def: "The interest rate the central bank sets (BIS series; US = mid-point of the Fed's target range).", why: "The main lever of the short-term debt cycle: cutting eases credit, hiking tightens it." },
  overnight_rate:    { group: "Money & rates", label: "Overnight interbank rate", unit: "%", source: "oecd_mkt", freq: "M", good: null,
    def: "Rate on overnight loans between banks (OECD, monthly average).", why: "Moves almost one-for-one with the policy rate; used as a stand-in when BIS policy-rate data is unavailable." },
  rate_3m:           { group: "Money & rates", label: "3-month interbank rate", unit: "%", source: "oecd_mkt", freq: "M", good: null,
    def: "Rate at which banks lend to each other for three months (OECD).", why: "Tracks the policy rate plus market expectations of the next moves." },
  rate_10y:          { group: "Money & rates", label: "10-year government bond yield", unit: "%", source: "oecd_mkt", freq: "M", good: null,
    def: "Yield on 10-year government bonds (OECD).", why: "Sets mortgage and corporate borrowing costs; reflects growth, inflation and risk premia." },
  share_prices:      { group: "Money & rates", label: "Share price index", unit: "index", source: "oecd_mkt", freq: "M", good: "up",
    def: "Broad equity price index (OECD, 2015 = 100).", why: "Equities anticipate the cycle; Dalio watches asset prices for bubbles late in the debt cycle." },
  reer:              { group: "Money & rates", label: "Real effective exchange rate", abbr: "REER", unit: "index", source: "oecd_mkt", freq: "M", good: null,
    def: "Trade-weighted exchange rate adjusted for inflation differences (OECD).", why: "A rising REER means a currency is getting more expensive, hurting exporters." },
  m2_growth:         { group: "Money & rates", label: "US money supply (M2) growth", abbr: "M2", unit: "% y/y", source: "fred", freq: "M", good: null,
    def: "Growth of cash, deposits and money-market funds.", why: "Dalio: money and credit growth drive spending. M2 surged in 2020-21 and shrank in 2023." },
  fed_assets:        { group: "Money & rates", label: "Fed balance sheet", unit: "$m", source: "fred", freq: "M", good: null,
    def: "Total assets of the Federal Reserve.", why: "Grows with quantitative easing ('printing money'), shrinks with QT." },

  // Debt & credit
  private_credit_gdp: { group: "Debt & credit", label: "Private credit, % of GDP", unit: "% GDP", source: "bis", freq: "Q", good: null,
    def: "Total credit to households and non-financial companies from all lenders (BIS).", why: "The core of Dalio's long-term debt cycle: debt rising faster than income for decades." },
  credit_gap:        { group: "Debt & credit", label: "Credit-to-GDP gap", unit: "pp", source: "bis", freq: "Q", good: "down",
    def: "How far the credit-to-GDP ratio sits above (+) or below (-) its long-run trend (BIS).", why: "The BIS's best early-warning signal: gaps above +10pp have preceded most banking crises." },
  dsr:               { group: "Debt & credit", label: "Debt service ratio", abbr: "DSR", unit: "% income", source: "bis", freq: "Q", good: "down",
    def: "Interest and principal payments as a share of private-sector income (BIS).", why: "Debt only hurts when servicing it squeezes spending: the mechanism behind Dalio's 'debt squeeze'." },
  govt_debt:         { group: "Debt & credit", label: "Government debt, % of GDP", unit: "% GDP", source: "imf", freq: "A", good: "down",
    def: "General government gross debt (IMF Fiscal Monitor).", why: "In late debt-cycle stages, private debt problems move onto the government's balance sheet." },
  govt_balance:      { group: "Debt & credit", label: "Budget balance, % of GDP", unit: "% GDP", source: "imf", freq: "A", good: "up",
    def: "Government revenue minus spending (negative = deficit).", why: "Persistent large deficits add to debt and limit room for stimulus." },
  govt_revenue:      { group: "Debt & credit", label: "Government revenue, % of GDP", unit: "% GDP", source: "imf", freq: "A", good: null,
    def: "All government revenue as a share of GDP.", why: "Shows the tax base available to service public debt." },
  govt_expenditure:  { group: "Debt & credit", label: "Government spending, % of GDP", unit: "% GDP", source: "imf", freq: "A", good: null,
    def: "All government spending as a share of GDP.", why: "Size of the state; rises automatically in recessions." },
  household_debt:    { group: "Debt & credit", label: "Household debt, % of GDP", unit: "% GDP", source: "imf", freq: "A", good: null,
    def: "Loans and debt securities owed by households (IMF Global Debt Database, ~2-year lag).", why: "Household debt booms (mortgages) drove the 2008 crisis." },
  corporate_debt:    { group: "Debt & credit", label: "Corporate debt, % of GDP", unit: "% GDP", source: "imf", freq: "A", good: null,
    def: "Debt of non-financial companies (IMF Global Debt Database).", why: "Corporate leverage amplifies downturns through defaults and layoffs." },
  hy_spread:         { group: "Debt & credit", label: "US high-yield credit spread", abbr: "OAS", unit: "%", source: "fred", freq: "M", good: "down",
    def: "Extra yield investors demand on junk bonds over Treasuries (option-adjusted spread).", why: "Widening spreads = tightening financial conditions; a reliable stress gauge." },
  us_debt_service:   { group: "Debt & credit", label: "US household debt service", unit: "% income", source: "fred", key: "debt_service", freq: "Q", good: "down",
    def: "US household debt payments as % of disposable income (Federal Reserve).", why: "A direct read of the household debt burden." },

  // External
  current_account:   { group: "External", label: "Current account balance", unit: "% GDP", source: "imf", freq: "A", good: null,
    def: "Trade in goods, services and income with the rest of the world (+ surplus, - deficit).", why: "Deficit countries rely on foreign capital and are vulnerable when it stops (a Dalio 'balance of payments' crisis)." },
  fdi_inflows:       { group: "External", label: "FDI net inflows", abbr: "FDI", unit: "% GDP", source: "wb", freq: "A", good: "up",
    def: "Foreign direct investment into the country, net.", why: "Stable, long-term foreign capital, unlike portfolio flows." },
  gross_savings:     { group: "External", label: "Gross national savings", unit: "% GDP", source: "wb", freq: "A", good: null,
    def: "National income not consumed.", why: "High savers (China, Germany) fund deficit countries; imbalances matter for currencies." },
};
// Licensed for personal use only, so the public web version leaves them out (see backend/connectors/fred.py).
export const PERSONAL_USE_ONLY = ["hy_spread", "consumer_sentiment"];
if (WEB) PERSONAL_USE_ONLY.forEach((id) => delete INDICATORS[id]);

export const INDICATOR_GROUPS = [...new Set(Object.values(INDICATORS).map((i) => i.group))];

// ── Abbreviations used anywhere in the dashboard ─────────────────────────────
export const ABBREVIATIONS = {
  AA: "Amplitude-adjusted (OECD CLI scaled so cycles have comparable size; 100 = trend)",
  BIS: "Bank for International Settlements, Basel (central bank of central banks)",
  BoC: "Bank of Canada", BoE: "Bank of England", BoJ: "Bank of Japan",
  bp: "Basis point: 0.01 percentage point (25 bp = 0.25%)",
  CLI: "Composite Leading Indicator (OECD)", CPI: "Consumer Price Index",
  DM: "Developed markets (IMF 'advanced economies' / World Bank 'high income')",
  DSR: "Debt service ratio (interest + principal as % of income)",
  ECB: "European Central Bank", EM: "Emerging markets (and developing economies)",
  FDI: "Foreign direct investment", Fed: "US Federal Reserve", FOMC: "Federal Open Market Committee (the Fed's rate-setting body)",
  FRED: "Federal Reserve Economic Data (St. Louis Fed)", GDP: "Gross domestic product",
  HICP: "Harmonised Index of Consumer Prices (euro-area CPI)", HY: "High-yield ('junk') bonds",
  IMF: "International Monetary Fund", LPR: "Loan Prime Rate (China)", M2: "Broad money supply",
  MPC: "Monetary Policy Committee (Bank of England)", MPR: "Monetary Policy Report",
  NBER: "National Bureau of Economic Research (dates US recessions)", NFP: "Non-farm payrolls",
  OAS: "Option-adjusted spread", OECD: "Organisation for Economic Co-operation and Development",
  PBoC: "People's Bank of China", PCE: "Personal Consumption Expenditures (price index)",
  pp: "Percentage point", PPP: "Purchasing power parity", QE: "Quantitative easing (central bank buys bonds with new money)",
  QT: "Quantitative tightening (the reverse of QE)", RBA: "Reserve Bank of Australia",
  REER: "Real effective exchange rate", SDMX: "Statistical Data and Metadata eXchange (data format used by OECD, BIS, ECB)",
  SEP: "Summary of Economic Projections (Fed 'dot plot')", SNB: "Swiss National Bank",
  TR: "Trend-restored (OECD CLI including its long-run growth trend)", WEO: "World Economic Outlook (IMF)",
  "y/y": "Year on year: compared with the same period a year earlier",
};

export const SOURCES_INFO = [
  { id: "fred", name: "FRED (Federal Reserve Bank of St. Louis)", freq: "Daily to quarterly", key: "Free key in backend/.env",
    gives: "US macro, inflation, money, yields and the full Treasury curve, activity data, credit spreads, recession dates, US data-release calendar." },
  { id: "imf", name: "IMF DataMapper (WEO, Fiscal Monitor, Global Debt Database)", freq: "Annual; current year is an estimate", key: "None",
    gives: "GDP, inflation, unemployment, government debt and balance, current account, population, GDP per person, private debt, for ~190 countries and all regional groups (world map)." },
  { id: "wb", name: "World Bank Indicators API", freq: "Annual", key: "None",
    gives: "Population and demographics (census-based), detailed unemployment (youth, by sex), labour participation, savings, FDI." },
  { id: "oecd", name: "OECD Data Explorer (SDMX)", freq: "Monthly", key: "None",
    gives: "Composite leading indicators, business and consumer confidence, 3-month and 10-year interest rates, share prices, real exchange rates." },
  { id: "bis", name: "BIS Data Portal (SDMX)", freq: "Daily (policy rates), quarterly (credit)", key: "None",
    gives: "Central bank policy rates and decisions, private credit-to-GDP, credit-to-GDP gaps, debt service ratios." },
  { id: "ecb", name: "ECB Data Portal (SDMX)", freq: "Daily", key: "None", gives: "Euro-area AAA government yield curve, 3 months to 30 years." },
  { id: "cal", name: "Central bank websites", freq: "Updated yearly by hand (backend/calendar_data.py)", key: "-",
    gives: "2027 decision dates for the Fed, ECB, BoE, BoJ, BoC, RBA and SNB, each linked to its official source." },
];

// Central banks in a FIXED order: each keeps the same colour on every chart and the calendar.
export const BANKS = [
  { id: "fed",  short: "Fed",  region: "us",          label: "Federal Reserve" },
  { id: "ecb",  short: "ECB",  region: "eurozone",    label: "European Central Bank" },
  { id: "boe",  short: "BoE",  region: "uk",          label: "Bank of England" },
  { id: "boj",  short: "BoJ",  region: "japan",       label: "Bank of Japan" },
  { id: "pboc", short: "PBoC", region: "china",       label: "People's Bank of China" },
  { id: "boc",  short: "BoC",  region: "canada",      label: "Bank of Canada" },
  { id: "rba",  short: "RBA",  region: "australia",   label: "Reserve Bank of Australia" },
  { id: "snb",  short: "SNB",  region: "switzerland", label: "Swiss National Bank" },
].map((b, i) => ({ ...b, color: SERIES[i] }));
export const bankByRegion = Object.fromEntries(BANKS.map((b) => [b.region, b]));
