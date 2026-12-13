import type { LegacyInput, SimulationInput } from '../models/types';

// Convert known, already decoded data. Never read a profile from disk here.
export function migrateInput(source: LegacyInput | SimulationInput): SimulationInput {
  if ('scenarios' in source) return source;
  const { property, mortgage, rent, macro, maintenance, horizonYears, tax, user } = structuredClone(source);
  const { propertyTaxPerSqmYear, renterInsuranceYear, cashDiscountPct, ...home } = property;
  const { investmentDisciplineMortgage, investmentDisciplineRent, investmentDisciplineCash, ...profile } = user;
  const propertyId = 'p1';
  return {
    horizonYears, macro, user: profile, tax: { ...tax, propertyTaxPerSqmYear },
    properties: [{ ...home, id: propertyId, name: 'Property 1', maintenance }],
    temporaryRent: { initialMonthlyRent: rent.initialMonthlyRent, rentInflationAnnual: rent.rentInflationAnnual },
    scenarios: [
      { ...mortgage, id: 'mortgage', kind: 'mortgage', name: 'Mortgage', propertyId,
        investmentDiscipline: investmentDisciplineMortgage ?? 1 },
      { ...rent, id: 'rent', kind: 'rent', name: 'Rent', renterInsuranceYear,
        investmentDiscipline: investmentDisciplineRent },
      { id: 'cash', kind: 'cash', name: 'Cash', enabled: true, propertyId, cashDiscountPct,
        investmentDiscipline: investmentDisciplineCash ?? 1 },
    ],
  };
}
