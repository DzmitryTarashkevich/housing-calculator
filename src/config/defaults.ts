import type { PropertyInputs, Scenario, ScenarioKind, SimulationInput } from '../models/types';

export function newProperty(id: string, name: string): PropertyInputs {
  return {
    id, name, propertyPrice: 600000, sizeSqm: 50, hoaMonthly: 500,
    buyClosingCostsPct: 0.03, sellClosingCostsPct: 0.02, moveInDelayMonths: 0,
    maintenance: { points: [{ ageYears: 0, annualRate: 0.005 }, { ageYears: 15, annualRate: 0.015 }] },
  };
}

export function newScenario(kind: ScenarioKind, id: string, propertyId: string): Scenario {
  const common = { id, enabled: true, investmentDiscipline: 1 };
  switch (kind) {
    case 'rent':
      return { ...common, kind, name: 'Rent', initialMonthlyRent: 3000, rentInflationAnnual: 0.03,
        renterInsuranceYear: 120, rentDepositMonths: 1, rentAgentFeeMonths: 0, depositReturnRate: 1 };
    case 'mortgage':
      return { ...common, kind, propertyId, name: 'Mortgage', mortgageRateNominal: 0.06,
        mortgageTermYears: 25, downPaymentPct: 0.2, paymentType: 'annuity', extraMonthlyPrincipal: 0,
        lumpSumPrepayments: [], ownerInsuranceYear: 360, pmiEnabled: false, pmiRateAnnual: 0.01,
        pmiCancelLtvThreshold: 0.8 };
    case 'cash':
      return { ...common, kind, propertyId, name: 'Cash', cashDiscountPct: 0 };
  }
}

export const POLAND_DEFAULTS: SimulationInput = {
  user: { initialSavings: 180000, monthlyNetIncome: 12000, maxHousingBudget: 5000 },
  horizonYears: 10,
  macro: { cpiAnnual: 0.025, homeAppreciationAnnual: 0.03, investmentReturnAnnualPreTax: 0.06, taxDragTurnoverPct: 0 },
  tax: {
    countryCode: 'PL', taxRateInvestments: 0.19, capitalGainsTaxRate: 0.19, capitalGainsExemptionAfterYears: 5,
    propertyTaxMode: 'perSqm', propertyTaxPerSqmYear: 1.2,
    mortgageInterestDeductionEnabled: false, mortgageInterestDeductionRate: 0.19,
  },
  temporaryRent: { initialMonthlyRent: 3000, rentInflationAnnual: 0.03 },
  properties: [newProperty('p1', 'Property 1')],
  scenarios: [newScenario('mortgage', 's1', 'p1'), newScenario('rent', 's2', 'p1')],
};
