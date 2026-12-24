import type { LockedTerms, PeriodItem, ScenarioKind } from '../models/types';

export const SCENARIO_LABELS: Record<ScenarioKind, string> = { mortgage: 'Mortgage', rent: 'Rent', cash: 'Cash' };

export const TERM_LABELS: Record<keyof LockedTerms, string> = {
  mortgageRateNominal: 'Interest Rate', mortgageTermYears: 'Term',
  downPaymentPct: 'Down Payment', paymentType: 'Payment Type',
  extraMonthlyPrincipal: 'Extra Payment', rentInflationAnnual: 'Rent Growth',
  investmentDiscipline: 'Investment Discipline',
};

const palette = ['#2563eb', '#16a34a', '#d97706', '#9333ea', '#e11d48', '#0891b2', '#65a30d', '#ea580c'];

export function scenarioColor(id: string) {
  const n = /^s\d+$/.test(id) ? Number(id.slice(1)) - 1
    : [...id].reduce((hash, c) => (hash * 31 + c.charCodeAt(0)) >>> 0, 0);
  return palette[n] ?? `hsl(${Math.round(n * 137.508) % 360} 65% 46%)`;
}

export function displayNames(items: { id: string; name: string }[]): Record<string, string> {
  const names = new Set<string>();
  const duplicates = new Set<string>();
  for (const { name } of items) {
    const key = name.trim().toLowerCase();
    if (names.has(key)) duplicates.add(key);
    names.add(key);
  }
  return Object.fromEntries(items.map(({ id, name }) => {
    const label = name.trim() || id;
    return [id, duplicates.has(label.toLowerCase()) ? `${label} (${id})` : label];
  }));
}

export const PERIOD_COLORS: Record<PeriodItem, string> = {
  investmentGain: '#0d9488', contribution: '#0891b2', interestDeduction: '#65a30d', portfolioRounding: '#64748b',
  homeAppreciation: '#22c55e', debtReduction: '#8b5cf6', sellingCostImpact: '#d97706', saleTaxImpact: '#e11d48',
  depositChange: '#4f46e5', principalPaid: '#8b5cf6', extraPrincipal: '#6d28d9', interestPaid: '#dc2626',
  pmiPaid: '#db2777', rentPaid: '#ef4444', propertyTax: '#f97316', insurance: '#f59e0b', hoa: '#c2410c',
  maintenanceCost: '#be123c', startNetWorth: '#64748b', endNetWorth: '#2563eb',
  deltaNetWorth: '#2563eb', housingOutflow: '#2563eb',
};
