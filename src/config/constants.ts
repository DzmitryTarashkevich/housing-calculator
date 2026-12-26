import type { LockedTerms, PeriodItem, ScenarioKind } from '../models/types';

export const SCENARIO_LABELS: Record<ScenarioKind, string> = { mortgage: 'Mortgage', rent: 'Rent', cash: 'Cash' };

export const TERM_LABELS: Record<keyof LockedTerms, string> = {
  mortgageRateNominal: 'Interest Rate', mortgageTermYears: 'Term',
  downPaymentPct: 'Down Payment', paymentType: 'Payment Type',
  extraMonthlyPrincipal: 'Extra Payment', rentInflationAnnual: 'Rent Growth',
  investmentDiscipline: 'Investment Discipline',
};

export function scenarioColor(id: string) {
  const n = /^s\d+$/.test(id) ? Number(id.slice(1)) - 1
    : [...id].reduce((hash, c) => (hash * 31 + c.charCodeAt(0)) >>> 0, 0);
  return n >= 0 && n < 8 ? `var(--series-${n + 1})` : `hsl(${Math.round(n * 137.508) % 360} 68% 48%)`;
}

export function displayNames(items: { id: string; name: string }[]): Record<string, string> {
  const names = new Set<string>();
  const duplicates = new Set<string>();
  for (const { name } of items) {
    const key = name.trim().toLowerCase();
    if (names.has(key)) duplicates.add(key);
    names.add(key);
  }
  const used = new Set<string>();
  return Object.fromEntries(items.map(({ id, name }) => {
    const label = name.trim() || id;
    let candidate = duplicates.has(label.toLowerCase()) ? `${label} (${id})` : label;
    while (used.has(candidate.toLowerCase())) candidate += ` (${id})`;
    used.add(candidate.toLowerCase());
    return [id, candidate];
  }));
}

export const PERIOD_COLORS: Record<PeriodItem, string> = {
  investmentGain: 'var(--finance-investment-return)', contribution: 'var(--finance-investments)',
  interestDeduction: '#65a30d', portfolioRounding: '#64748b',
  homeAppreciation: '#22c55e', debtReduction: 'var(--finance-housing)', sellingCostImpact: '#d97706', saleTaxImpact: '#e11d48',
  depositChange: 'var(--finance-deposit)', principalPaid: 'var(--finance-housing)', extraPrincipal: 'var(--finance-housing-extra)',
  interestPaid: '#dc2626',
  pmiPaid: '#db2777', rentPaid: '#ef4444', propertyTax: '#f97316', insurance: '#f59e0b', hoa: '#c2410c',
  maintenanceCost: '#be123c', startNetWorth: '#64748b', endNetWorth: 'var(--app-ink)',
  deltaNetWorth: 'var(--app-ink)', housingOutflow: 'var(--finance-housing)',
};
