// Demo data shown ONLY before the backend has any real data (clearly labelled "DEMO").
// Once a refresh succeeds, nothing on screen comes from this file.

export const MOCK_SCORES = {
  world:    { cycle_phase: "Slowdown",    short_cycle_score: 12,  long_debt_score: 66, monetary_score: null },
  us:       { cycle_phase: "Expansion",   short_cycle_score: 28,  long_debt_score: 61, monetary_score: -20 },
  eurozone: { cycle_phase: "Recovery",    short_cycle_score: -8,  long_debt_score: 55, monetary_score: 15 },
  china:    { cycle_phase: "Contraction", short_cycle_score: -22, long_debt_score: 78, monetary_score: 30 },
  japan:    { cycle_phase: "Recovery",    short_cycle_score: -5,  long_debt_score: 74, monetary_score: 45 },
  uk:       { cycle_phase: "Slowdown",    short_cycle_score: 6,   long_debt_score: 52, monetary_score: -10 },
  dm:       { cycle_phase: "Slowdown",    short_cycle_score: 9,   long_debt_score: 64, monetary_score: null },
  em:       { cycle_phase: "Expansion",   short_cycle_score: 18,  long_debt_score: 50, monetary_score: null },
  em_asia:  { cycle_phase: "Expansion",   short_cycle_score: 24,  long_debt_score: 57, monetary_score: null },
  em_latam: { cycle_phase: "Overheating", short_cycle_score: 31,  long_debt_score: 48, monetary_score: null },
  em_emea:  { cycle_phase: "Slowdown",    short_cycle_score: 4,   long_debt_score: 45, monetary_score: null },
};

const BASE = {
  gdp_growth: 2.5, inflation: 3.5, unemployment: 6, govt_debt: 85, current_account: 0, cli: 100,
  population: 3e8, youth_unemployment: 14, policy_rate: 3, rate_10y: 3.5, private_credit_gdp: 150,
};

/** Smooth fake annual series so the UI has something to draw in demo mode. */
export function mockSeries(region, indicator) {
  const base = BASE[indicator] ?? 50;
  const k = (region.length % 5) / 4 + 0.7;
  return Array.from({ length: 20 }, (_, i) => ({
    date: String(new Date().getFullYear() - 20 + i),
    value: +(base * k + Math.sin(i / 3 + region.length) * Math.max(0.6, Math.abs(base) * 0.08)).toFixed(2),
  })).reverse();
}
