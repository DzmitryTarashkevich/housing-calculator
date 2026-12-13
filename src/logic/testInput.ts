import type { LegacyInput } from '../models/types';
import { migrateInput } from '../config/migrateInput';
import { runSimulation } from './engine';

export const TEST_INPUT: LegacyInput = {
  user: {
    monthlyNetIncome: 10000,
    initialSavings: 500000,
    investmentDisciplineRent: 1,
    investmentDisciplineMortgage: 1,
    investmentDisciplineCash: 1,
  },
  property: {
    propertyPrice: 500000,
    sizeSqm: 50,
    propertyTaxPerSqmYear: 1.2,
    hoaMonthly: 500,
    renterInsuranceYear: 120,
    buyClosingCostsPct: 0.03,
    sellClosingCostsPct: 0.02,
    cashDiscountPct: 0.05,
    moveInDelayMonths: 0,
  },
  mortgage: {
    enabled: true,
    mortgageRateNominal: 0.06,
    mortgageTermYears: 20,
    downPaymentPct: 0.2,
    extraMonthlyPrincipal: 0,
    lumpSumPrepayments: [],
    ownerInsuranceYear: 360,
    paymentType: 'annuity',
    pmiEnabled: false,
    pmiRateAnnual: 0.01,
    pmiCancelLtvThreshold: 0.8,
  },
  rent: {
    enabled: true,
    initialMonthlyRent: 2500,
    rentInflationAnnual: 0.03,
    rentDepositMonths: 1,
    rentAgentFeeMonths: 1,
    depositReturnRate: 1,
  },
  macro: {
    cpiAnnual: 0.02,
    homeAppreciationAnnual: 0.04,
    investmentReturnAnnualPreTax: 0.06,
    taxDragTurnoverPct: 0,
  },
  tax: {
    countryCode: 'PL',
    taxRateInvestments: 0.19,
    capitalGainsTaxRate: 0.19,
    capitalGainsExemptionAfterYears: 5,
    propertyTaxMode: 'perSqm',
    mortgageInterestDeductionEnabled: false,
    mortgageInterestDeductionRate: 0.2,
  },
  maintenance: { points: [{ ageYears: 0, annualRate: 0.006 }] },
  horizonYears: 10,
};

export function createTestInput(overrides?: Partial<LegacyInput>): LegacyInput {
  return structuredClone({ ...TEST_INPUT, ...overrides });
}

export function runFixture(input: LegacyInput) {
  return runSimulation(migrateInput(input));
}
