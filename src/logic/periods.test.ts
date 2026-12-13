import { expect, it } from 'vitest';
import { aggregatePeriodSnapshots, periodSnapshot, waterfallSteps } from './engine';
import { exportToCSV } from './export';
import { createTestInput, runFixture as runSimulation } from './testInput';

function mixedInput() {
  const input = createTestInput();
  Object.assign(input.user, { initialSavings: 900000, investmentDisciplineMortgage: 0.35, maxHousingBudget: 6400 });
  Object.assign(input.mortgage, {
    introductoryRate: 0.02, introductoryTermYears: 1, extraMonthlyPrincipal: 400,
    lumpSumPrepayments: [{ monthIndex: 3, amount: 5000 }], pmiEnabled: true, pmiCancelLtvThreshold: 0.7,
  });
  Object.assign(input.tax, { mortgageInterestDeductionEnabled: true, mortgageInterestDeductionCapYear: 4000 });
  input.property.moveInDelayMonths = 14;
  input.macro.taxDragTurnoverPct = 0.01;
  input.rent.depositReturnRate = 0.75;
  return input;
}

function sum(values: Record<string, number> | number[]) {
  return Object.values(values).reduce((a, b) => a + b, 0);
}

it('reconciles every displayed component with the actual balances, also for falling markets', () => {
  for (const falling of [false, true]) {
    const input = mixedInput();
    if (falling) {
      Object.assign(input.macro, { investmentReturnAnnualPreTax: -0.05, homeAppreciationAnnual: -0.12 });
      input.mortgage.paymentType = 'linear';
    }
    const { scenarios, horizonMonths } = runSimulation(input);
    for (const s of Object.values(scenarios)) {
      if (!s) throw new Error('Unexpected missing series');
      for (const granularity of ['monthly', 'yearly'] as const) {
        for (const mode of ['period', 'cumulative'] as const) {
          const snapshots = aggregatePeriodSnapshots(s, horizonMonths, granularity, mode);
          expect(snapshots.at(-1)?.monthEnd).toBe(s.netWorth.length - 1);
          for (const p of snapshots) {
            const a = p.monthStart - 1;
            const b = p.monthEnd;
            expect(a).toBe(mode === 'cumulative' ? 0 : granularity === 'monthly' ? b - 1 : b - 12);
            expect(p.deltaNetWorth).toBe(s.netWorth[b] - s.netWorth[a]);
            expect(sum(p.changes)).toBeCloseTo(p.deltaNetWorth, 2);
            expect(p.changes.debtReduction).toBeCloseTo(-p.payments.principalPaid - p.payments.extraPrincipal, 2);
            expect(p.changes.contribution).toBeCloseTo(sum(s.investContribution.slice(a + 1, b + 1)), 2);
            expect(p.changes.sellingCostImpact).toBe(s.breakdown[a].sellClosingCosts - s.breakdown[b].sellClosingCosts);
            expect(p.changes.saleTaxImpact).toBe(s.breakdown[a].capitalGainsTax - s.breakdown[b].capitalGainsTax);
            expect(sum(p.sunk)).toBeCloseTo(s.sunkCosts[b] - s.sunkCosts[a], 2);
            expect(sum(p.payments)).toBeCloseTo(-sum(s.cashFlow.slice(a + 1, b + 1)), 2);
            expect(p.housingOutflow).toBeCloseTo(sum(p.payments), 2);
            for (const group of ['changes', 'payments'] as const) {
              const bars = waterfallSteps(p, group, mode);
              for (const bar of bars) expect(bar.to - bar.from).toBeCloseTo(bar.value, 2);
              const total = bars.at(-1)!;
              expect(total.value).toBe(group === 'payments' ? p.housingOutflow
                : mode === 'cumulative' ? p.end.netWorth : p.deltaNetWorth);
              if (bars.length > 1) expect(bars.at(-2)?.to).toBeCloseTo(total.to, 2);
            }
          }
        }
      }
    }
  }
});

it('uses actual payments, intro rate, CPI, delay, deduction and tax exemption boundaries', () => {
  const { scenarios, horizonMonths } = runSimulation(mixedInput());
  const s = scenarios.mortgage!;
  const [first, second] = aggregatePeriodSnapshots(s, horizonMonths, 'yearly');
  expect(first.payments.extraPrincipal).toBe(-9800);
  expect(first.payments.pmiPaid).toBeLessThan(0);
  expect(s.breakdown[11].deductibleInterest).toBe(0);
  expect(s.breakdown[12].deductibleInterest).toBe(4000);
  expect(first.changes.interestDeduction).toBe(800);
  expect(first.payments.hoa).toBe(0);
  expect(first.payments.rentPaid).toBe(-30000);
  expect(second.payments.rentPaid).toBe(-5150);
  expect(second.payments.insurance).toBeCloseTo(-367.2);
  expect(second.payments.hoa).toBe(-5100);
  expect(s.breakdown[12].mortgageRate).toBe(0.02);
  expect(s.breakdown[13].mortgageRate).toBe(0.06);
  expect(s.breakdown[14].maintenanceRate).toBe(0);
  expect(s.breakdown[15].maintenanceRate).toBe(0.006);
  expect(s.breakdown[15].contribution).toBeCloseTo(s.breakdown[15].surplus * 0.35);
  expect(s.breakdown[3].contribution).toBe(s.breakdown[3].surplus);
  const cliff = periodSnapshot(s, horizonMonths, 60, 'monthly')!;
  expect(cliff.changes.saleTaxImpact).toBeGreaterThan(0);
  expect(cliff.changes.saleTaxImpact).toBe(s.breakdown[59].capitalGainsTax);
  const b = s.breakdown[3];
  expect(periodSnapshot(s, horizonMonths, 3, 'monthly')?.netCashFlow).toBeCloseTo(
    b.investmentGain + b.homeAppreciation + b.principalPaid - b.interestPaid - b.rentPaid - b.propertyTax - b.insurance);
});

it('does not count the same recoverable deposit again at the horizon', () => {
  const { scenarios, horizonMonths } = runSimulation(mixedInput());
  const last = aggregatePeriodSnapshots(scenarios.rent, horizonMonths, 'monthly').at(-1)!;
  expect(last.changes.depositChange).toBe(0);
  expect(last.legacyDepositReturn).toBe(1875);
  expect(last.netCashFlow).toBeCloseTo(last.changes.investmentGain + 1875 - last.cashFlow);
  expect(sum(last.changes)).toBeCloseTo(last.deltaNetWorth, 2);
});

it('distinguishes closing, partial year, intermediate timeline points and missing data', () => {
  const input = createTestInput();
  Object.assign(input.user, { initialSavings: 44000, monthlyNetIncome: 0 });
  input.macro.investmentReturnAnnualPreTax = 0;
  const { scenarios, horizonMonths } = runSimulation(input);
  const s = scenarios.rent!;
  const closing = periodSnapshot(s, horizonMonths, 0, 'yearly')!;
  expect(closing).toMatchObject({ months: 0, periodSunk: 2500, cashFlow: 0, deltaNetWorth: 0 });
  expect(sum(closing.sunk)).toBe(2500);
  expect(closing.end.depositAsset).toBe(2500);
  const years = aggregatePeriodSnapshots(s, horizonMonths, 'yearly');
  expect(years.map(p => p.label)).toEqual(['Year 1', 'Months 13–15']);
  expect(years[1].payments.rentPaid).toBe(-7725);
  expect(periodSnapshot(s, horizonMonths, 9, 'yearly')?.payments.rentPaid).toBe(-22500);
  expect(years[0].payments.rentPaid).toBe(-30000);
  expect(periodSnapshot(s, horizonMonths, 16, 'monthly')).toBeUndefined();
  expect(aggregatePeriodSnapshots(s, horizonMonths, 'yearly', 'cumulative')[1]).toMatchObject({
    label: 'Months 1–15', monthStart: 1, monthEnd: 15, legacyDepositReturn: 0, cashFlow: 37875,
  });
});

it('records only the real sub-cent floor adjustment when it accumulates', () => {
  const input = createTestInput();
  Object.assign(input.user, { initialSavings: 5000, maxHousingBudget: 2509.996 });
  input.rent.rentInflationAnnual = 0;
  const result = runSimulation(input);
  const [p] = aggregatePeriodSnapshots(result.scenarios.rent, result.horizonMonths, 'yearly');
  expect(p.changes.portfolioRounding).toBeCloseTo(0.048, 5);
  expect(p.deltaNetWorth).toBe(0);
  expect(sum(p.changes)).toBeCloseTo(0, 5);
});

it('ties the opening sale estimates, monthly CSV payments and final comparison to the same mortgage series', () => {
  const result = runSimulation(mixedInput());
  const cash = periodSnapshot(result.scenarios.cash!, result.horizonMonths, 0, 'yearly')!;
  expect(cash.periodSunk).toBe(14250);
  expect(cash.end).toMatchObject({ homeValue: 500000, sellClosingCosts: 10000, capitalGainsTax: 2850, equity: 487150 });
  const months = aggregatePeriodSnapshots(result.scenarios.mortgage, result.horizonMonths, 'monthly');
  const csv = exportToCSV(result).split('\n').slice(2);
  expect(csv).toHaveLength(months.length);
  for (const [i, p] of months.entries()) {
    const [year, month, nw, paid, sunk, debt] = csv[i].split(',').map(Number);
    expect(year * 12 + month).toBe(p.monthEnd);
    expect(nw).toBeCloseTo(p.end.netWorth, 2);
    expect(paid).toBeCloseTo(-p.housingOutflow, 2);
    expect(sunk).toBeCloseTo(p.end.sunkCosts, 2);
    expect(debt).toBeCloseTo(p.end.mortgageBalance, 2);
  }
  expect(months.at(-1)!.end.netWorth).toBe(result.metrics.finalNetWorth.mortgage);
});
