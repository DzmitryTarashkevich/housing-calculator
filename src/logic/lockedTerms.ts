import type { LockedTerms, Scenario } from '../models/types';

export type TermKey = keyof LockedTerms;

// Keep individual offers intact, including when a lock outlives its source.
export function effectiveScenario(s: Scenario, locks?: LockedTerms): Scenario {
  if (!locks || !s.enabled) return s;
  const investmentDiscipline = locks.investmentDiscipline ?? s.investmentDiscipline;
  if (s.kind === 'mortgage') return {
    ...s, investmentDiscipline,
    downPaymentPct: locks.downPaymentPct ?? s.downPaymentPct,
    mortgageTermYears: locks.mortgageTermYears ?? s.mortgageTermYears,
    mortgageRateNominal: locks.mortgageRateNominal ?? s.mortgageRateNominal,
    paymentType: locks.paymentType ?? s.paymentType,
    extraMonthlyPrincipal: locks.extraMonthlyPrincipal ?? s.extraMonthlyPrincipal,
  };
  if (s.kind === 'rent') return {
    ...s, investmentDiscipline, rentInflationAnnual: locks.rentInflationAnnual ?? s.rentInflationAnnual,
  };
  return { ...s, investmentDiscipline };
}

// Even dormant locks (e.g. after removing all mortgages) must be safe to restore.
export function validLocks(value: unknown): value is LockedTerms {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(value).every(([key, n]) => {
    if (key === 'paymentType') return n === 'annuity' || n === 'linear';
    if (typeof n !== 'number' || !Number.isFinite(n)) return false;
    switch (key) {
      case 'mortgageTermYears': return Number.isSafeInteger(n) && n >= 1;
      case 'mortgageRateNominal': return n === 0 || (n > 0 && n <= 1 && 1 + n / 12 !== 1);
      case 'downPaymentPct': return n >= 0.1 && n <= 0.8;
      case 'extraMonthlyPrincipal': return n >= 0 && n <= Number.MAX_SAFE_INTEGER;
      case 'investmentDiscipline': return n >= 0 && n <= 1;
      case 'rentInflationAnnual': return n >= -1 && n <= 1;
      default: return false;
    }
  });
}
