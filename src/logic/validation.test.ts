import { describe, expect, it } from 'vitest';
import { aggregatePeriodSnapshots, runSimulation, validateInput } from './engine';
import { createTestInput } from './testInput';
import { getTooltipData } from '../config/tooltipFormulas';
import { migrateInput } from '../config/migrateInput';

describe('calculator input', () => {
  it.each([NaN, Infinity, -1, 0, 2, 3.1, 31])('rejects horizon %s before allocating series', horizonYears => {
    expect(validateInput(migrateInput(createTestInput({ horizonYears })))?.message).toMatch(/time horizon/i);
  });

  it('accepts zero costs, negative growth, fractional fees and horizon boundaries', () => {
    const input = createTestInput();
    Object.assign(input.user, { initialSavings: 0, monthlyNetIncome: 0, investmentDisciplineRent: 0 });
    Object.assign(input.mortgage, { mortgageRateNominal: 0, introductoryRate: 0, introductoryTermYears: 0 });
    Object.assign(input.rent, { initialMonthlyRent: 0, rentAgentFeeMonths: 0.5, depositReturnRate: 0 });
    Object.assign(input.macro, { homeAppreciationAnnual: -0.1, investmentReturnAnnualPreTax: -0.03 });
    for (const horizonYears of [3, 30]) {
      const draft = migrateInput({ ...input, horizonYears });
      expect(validateInput(draft)).toBeUndefined();
      const result = runSimulation(draft);
      expect(result.scenarios.mortgage).toBeUndefined();
      expect(result.scenarios.rent?.netWorth[0]).toBe(0);
      expect(result.availability.rent).toMatchObject({ status: 'shortfall', month: 1, missing: 10 });
    }
  });

  it('rejects invalid amounts, fractions, rates and periods', () => {
    const input = createTestInput();
    const invalid = [
      { user: { ...input.user, initialSavings: -1 } },
      { user: { ...input.user, investmentDisciplineRent: 1.1 } },
      { property: { ...input.property, propertyPrice: 0 } },
      { property: { ...input.property, hoaMonthly: NaN } },
      { property: { ...input.property, moveInDelayMonths: 2.5 } },
      { property: { ...input.property, moveInDelayMonths: 25 } },
      { mortgage: { ...input.mortgage, mortgageTermYears: 0 } },
      { mortgage: { ...input.mortgage, mortgageTermYears: 3.5 } },
      { mortgage: { ...input.mortgage, introductoryTermYears: 21 } },
      { mortgage: { ...input.mortgage, downPaymentPct: 0.81 } },
      { mortgage: { ...input.mortgage, mortgageRateNominal: -0.1 } },
      { mortgage: { ...input.mortgage, mortgageRateNominal: 1e-20 } },
      { rent: { ...input.rent, depositReturnRate: -0.01 } },
      { rent: { ...input.rent, rentDepositMonths: 4 } },
      { tax: { ...input.tax, taxRateInvestments: 1.1 } },
      { tax: { ...input.tax, capitalGainsExemptionAfterYears: 1.2 } },
      { macro: { ...input.macro, cpiAnnual: Infinity } },
      { macro: { ...input.macro, investmentReturnAnnualPreTax: 1e200 } },
    ];
    for (const fields of invalid) expect(validateInput(migrateInput({ ...input, ...fields })), JSON.stringify(fields)).toBeTruthy();
  });
});

it('renders mortgage insurance and contribution details without missing values', () => {
  const input = migrateInput(createTestInput());
  input.user.maxHousingBudget = 0;
  const result = runSimulation(input);
  const [month] = aggregatePeriodSnapshots(result.scenarios.mortgage, result.horizonMonths, 'monthly');
  expect(result.budgetBase).toBe(0);
  const insurance = getTooltipData('insurance', month, input, result, input.scenarios[0]);
  expect(insurance.formula).toContain('360');
  expect(month.payments.insurance).toBe(-30);
  expect(getTooltipData('contribution', month, input, result, input.scenarios[0]).formula).toMatch(/budget \(0\s*zł\).*discipline/);
});

it('does not treat a stopped lease as a deposit return or fabricate a full year', () => {
  const input = migrateInput(createTestInput());
  Object.assign(input.user, { initialSavings: 10000, monthlyNetIncome: 0 });
  const result = runSimulation(input);
  expect(aggregatePeriodSnapshots(result.scenarios.cash, result.horizonMonths, 'monthly')).toEqual([]);
  const months = aggregatePeriodSnapshots(result.scenarios.rent, result.horizonMonths, 'monthly');
  expect(months).toHaveLength(2);
  expect(months[1].legacyDepositReturn).toBe(0);
  expect(months[1].changes.depositChange).toBe(0);
  const years = aggregatePeriodSnapshots(result.scenarios.rent, result.horizonMonths, 'yearly');
  expect(years).toHaveLength(1);
  expect(years[0]).toMatchObject({ monthStart: 1, monthEnd: 2, months: 2 });
});
