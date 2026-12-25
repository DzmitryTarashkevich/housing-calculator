import { describe, expect, it } from 'vitest';
import { exportToCSV } from './export';
import { createTestInput, runFixture as runSimulation } from './testInput';

function baseline() {
  const x = createTestInput({ horizonYears: 5, maintenance: { points: [] } });
  Object.assign(x.user, { initialSavings: 100000, monthlyNetIncome: 8000 });
  Object.assign(x.property, {
    propertyPrice: 120000, hoaMonthly: 1000, propertyTaxPerSqmYear: 0,
    buyClosingCostsPct: 0, sellClosingCostsPct: 0, cashDiscountPct: 0, renterInsuranceYear: 0,
  });
  Object.assign(x.mortgage, {
    mortgageRateNominal: 0, mortgageTermYears: 5, downPaymentPct: 0.5,
    ownerInsuranceYear: 0, pmiRateAnnual: 0,
  });
  Object.assign(x.rent, { initialMonthlyRent: 1005, rentInflationAnnual: 0, rentDepositMonths: 0, rentAgentFeeMonths: 0 });
  Object.assign(x.tax, { taxRateInvestments: 0, capitalGainsTaxRate: 0, mortgageInterestDeductionRate: 0 });
  x.macro = { cpiAnnual: 0, homeAppreciationAnnual: 0, investmentReturnAnnualPreTax: 0, taxDragTurnoverPct: 0 };
  return x;
}

describe('payment conservation', () => {
  it.each(['annuity', 'linear'] as const)('charges the closing payment once (%s)', paymentType => {
    const x = baseline();
    Object.assign(x.mortgage, { paymentType, extraMonthlyPrincipal: 500 });
    const result = runSimulation(x);
    const s = result.scenarios.mortgage!;
    expect(s.mortgageBalance[39]).toBe(1500);
    expect(s.cashFlow[40]).toBe(2500);
    expect(s.breakdown[41]).toMatchObject({ principalPaid: 0, interestPaid: 0, extraPrincipal: 0, mortgagePayment: 0 });
    expect(result.metrics.finalNetWorth).toEqual({ mortgage: 160000, rent: 159700 });
    expect(result.metrics.comparison).toEqual({ kind: 'leader', leader: 'mortgage', runnersUp: ['rent'], margin: 300 });
    expect(result.metrics.crossovers).toEqual([]);
    for (let t = 1; t <= 60; t++) {
      const b = s.breakdown[t];
      expect(s.mortgageBalance[t - 1] - s.mortgageBalance[t]).toBe(b.principalPaid + b.extraPrincipal);
      expect(s.cashFlow[t] + b.contribution).toBe(2000);
      expect(s.cashFlow[t]).toBe(b.principalPaid + b.extraPrincipal + s.sunkCosts[t] - s.sunkCosts[t - 1]);
    }
  });

  it.each(['linear', 'annuity'] as const)('adds all prepayments and caps them to outstanding debt (%s)', paymentType => {
    const x = baseline();
    x.user.initialSavings = 150000;
    x.mortgage.paymentType = paymentType;
    x.mortgage.extraMonthlyPrincipal = 100;
    x.mortgage.lumpSumPrepayments = [
      { monthIndex: 1, amount: 200 }, { monthIndex: 1, amount: 300 },
      { monthIndex: 2, amount: 90000 }, { monthIndex: 3, amount: 500 },
    ];
    const s = runSimulation(x).scenarios.mortgage!;
    expect(s.breakdown.slice(1, 4).map(b => b.extraPrincipal)).toEqual([600, 57400, 0]);
    expect(s.cashFlow.slice(1, 4)).toEqual([2600, 59400, 1000]);
    expect(s.portfolioValue[2]).toBe(32000);
  });

  it.each(['linear', 'annuity'] as const)('ends the introductory rate in month 13 (%s)', paymentType => {
    const x = baseline();
    x.rent.initialMonthlyRent = 1100;
    Object.assign(x.mortgage, { paymentType, introductoryRate: 0, introductoryTermYears: 1, mortgageRateNominal: 0.12 });
    const { scenarios, metrics } = runSimulation(x);
    const s = scenarios.mortgage!;
    expect(s.mortgageBalance[12]).toBe(48000);
    expect(s.breakdown[12].interestPaid).toBe(0);
    expect(s.breakdown[13].interestPaid).toBe(480);
    expect(s.mortgageBalance[60]).toBe(0);
    expect(metrics.finalNetWorth.mortgage).toBeCloseTo(paymentType === 'linear' ? 148240 : 147326.84, 2);
    expect(metrics.finalNetWorth.rent).toBe(154000);
    expect(metrics.ranking).toEqual(['rent', 'mortgage']);
    expect(metrics.crossovers).toEqual([{ year: 16 / 12, winner: 'rent', loser: 'mortgage' }]);
  });

  it('clears fractional principal on early closure, with no ghost payment', () => {
    const x = baseline();
    x.property.propertyPrice = 140000;
    x.mortgage.extraMonthlyPrincipal = 500;
    const s = runSimulation(x).scenarios.mortgage!;
    expect(s.mortgageBalance[42]).toBe(0);
    expect(s.breakdown[43]).toMatchObject({ mortgagePayment: 0, principalPaid: 0, extraPrincipal: 0 });
  });

  it('preserves the level payment when interest consumes almost all of the first payment', () => {
    const x = baseline();
    x.horizonYears = 30;
    Object.assign(x.user, { initialSavings: 12000000, monthlyNetIncome: 1000000 });
    x.property.propertyPrice = 20000000;
    Object.assign(x.mortgage, { mortgageRateNominal: 1, mortgageTermYears: 30 });
    const loan = runSimulation(x).scenarios.mortgage!;
    const expected = 10000000 / 12 / (1 - (1 + 1 / 12) ** -360);
    expect(loan.breakdown[360].mortgagePayment).toBeCloseTo(expected, 2);
    expect(loan.mortgageBalance[360]).toBe(0);
  });

  it('keeps the annuity near the zero-rate payment for a tiny positive rate', () => {
    const x = baseline();
    x.mortgage.mortgageRateNominal = 2e-15;
    const r = runSimulation(x);
    expect(r.budgetBase).toBeCloseTo(2000, 6);
    expect(r.scenarios.mortgage!.breakdown[60].principalPaid).toBeCloseTo(1000, 6);
  });

  it('does not charge an extra month of PMI on the exact threshold after fractional payments', () => {
    const x = baseline();
    x.property.propertyPrice = 100000;
    Object.assign(x.mortgage, {
      downPaymentPct: 0.1, mortgageTermYears: 9, paymentType: 'linear',
      pmiEnabled: true, pmiRateAnnual: 0.012, pmiCancelLtvThreshold: 0.8,
    });
    const s = runSimulation(x).scenarios.mortgage!;
    expect(s.breakdown[12].pmiPaid).toBeCloseTo(80.833333, 5);
    expect(s.mortgageBalance[12]).toBeCloseTo(80000, 6);
    expect(s.breakdown[13].pmiPaid).toBe(0);
  });
});

describe('annual boundaries', () => {
  it('indexes rent and HOA after 12 payments without moving the tax, rate or prepayment dates', () => {
    const x = baseline();
    x.horizonYears = 6;
    x.user.initialSavings = 150000;
    x.macro.cpiAnnual = 0.1;
    x.property.cashDiscountPct = 0.1;
    x.tax.capitalGainsTaxRate = 0.19;
    Object.assign(x.rent, { initialMonthlyRent: 1000, rentInflationAnnual: 0.2 });
    Object.assign(x.mortgage, {
      paymentType: 'linear', mortgageTermYears: 10, introductoryTermYears: 5,
      introductoryRate: 0, mortgageRateNominal: 0.12, lumpSumPrepayments: [{ monthIndex: 60, amount: 1000 }],
    });
    const { mortgage, rent, cash } = runSimulation(x).scenarios;
    expect(rent!.breakdown.slice(11, 14).map(b => b.rentPaid)).toEqual([1000, 1000, 1200]);
    expect(cash!.breakdown.slice(11, 14).map(b => b.hoa)).toEqual([1000, 1000, 1100]);
    expect(rent!.breakdown.slice(24, 26).map(b => b.rentPaid)).toEqual([1200, 1440]);
    expect(cash!.breakdown[24].hoa).toBeCloseTo(1100, 2);
    expect(cash!.breakdown[25].hoa).toBeCloseTo(1210, 2);
    expect(rent!.breakdown[37].rentPaid).toBeCloseTo(1728, 2);
    expect(cash!.breakdown[37].hoa).toBeCloseTo(1331, 2);
    expect(cash!.breakdown.slice(59, 62).map(b => b.capitalGainsTax)).toEqual([2280, 0, 0]);
    expect(mortgage!.mortgageBalance.slice(59, 62)).toEqual([30500, 29000, 28500]);
    expect(mortgage!.breakdown.slice(59, 62).map(b => b.interestPaid)).toEqual([0, 0, 290]);
  });

  it.each(['mortgage', 'cash'] as const)('indexes temporary rent until move-in and uses elapsed CPI for %s', id => {
    const x = baseline();
    x.user.initialSavings = 150000;
    x.mortgage.ownerInsuranceYear = 240;
    x.maintenance.points = [{ ageYears: 0, annualRate: 0.01 }];
    x.macro.cpiAnnual = 0.25;
    Object.assign(x.property, { moveInDelayMonths: 24, propertyTaxPerSqmYear: 2.4 });
    Object.assign(x.rent, { initialMonthlyRent: 1000, rentInflationAnnual: 0.2 });
    const r = runSimulation(x);
    expect(r.budgetBase).toBe(2130);
    const s = r.scenarios[id]!;
    const points = [11, 12, 13, 24, 25].map(t => s.breakdown[t]);
    expect(points.map(b => b.rentPaid)).toEqual([1000, 1000, 1200, 1200, 0]);
    expect(points.map(b => b.propertyTax)).toEqual([10, 10, 12.5, 12.5, 15.625]);
    expect(points.map(b => b.insurance)).toEqual(id === 'mortgage' ? [20, 20, 25, 25, 31.25] : [0, 0, 0, 0, 0]);
    expect(points.map(b => b.hoa)).toEqual([0, 0, 0, 0, 1562.5]);
    expect(points.map(b => b.maintenanceCost)).toEqual([0, 0, 0, 0, 100]);
    expect(s.sunkCosts[24]).toBe(id === 'mortgage' ? 27210 : 26670);
    expect(s.cashFlow[13]).toBe(id === 'mortgage' ? 2237.5 : 1212.5);
    x.property.moveInDelayMonths = 12;
    const moved = runSimulation(x).scenarios[id]!.breakdown;
    expect(moved[12]).toMatchObject({ rentPaid: 1000, hoa: 0 });
    expect(moved[13]).toMatchObject({ rentPaid: 0, hoa: 1250 });
  });

  it('stops at the first temporary rent increase even if the standalone lease is disabled', () => {
    const x = baseline();
    x.user.initialSavings = 60000;
    x.property.moveInDelayMonths = 13;
    Object.assign(x.rent, { enabled: false, initialMonthlyRent: 1000, rentInflationAnnual: 0.2 });
    const r = runSimulation(x);
    expect(r.budgetBase).toBe(2000);
    expect(r.availability.mortgage).toEqual({ status: 'shortfall', month: 13, required: 2200, missing: 200 });
    expect(r.historyLength).toBe(13);
    expect(r.metrics.ranking).toEqual([]);
  });

  it('credits a capped refund after payment and never uses it to cover the payment itself', () => {
    const x = baseline();
    x.user.initialSavings = 60000;
    Object.assign(x.tax, {
      mortgageInterestDeductionEnabled: true, mortgageInterestDeductionCapYear: 1000, mortgageInterestDeductionRate: 0.2,
    });
    Object.assign(x.mortgage, { paymentType: 'linear', mortgageRateNominal: 0.12 });
    x.mortgage.lumpSumPrepayments = [{ monthIndex: 12, amount: 660 }];
    const paid = runSimulation(x).scenarios.mortgage!;
    expect(paid.portfolioValue.slice(11, 13)).toEqual([550, 200]);
    expect(paid.portfolioValue[13]).toBeCloseTo(326.60, 2);
    expect(paid.breakdown[12].interestDeduction).toBe(200);
    x.mortgage.lumpSumPrepayments[0].amount += 0.01;
    const r = runSimulation(x);
    expect(r.availability.mortgage).toMatchObject({ status: 'shortfall', month: 12, missing: 0.01 });
    expect(r.scenarios.mortgage!.breakdown).toHaveLength(12);
  });
});

describe('starting capital and common budget', () => {
  it.each(['mortgage', 'cash', 'rent'] as const)('checks each start to the cent: %s', id => {
    const x = baseline();
    x.property.buyClosingCostsPct = 0.02;
    x.property.cashDiscountPct = 0.1;
    x.rent.rentDepositMonths = 2;
    x.rent.rentAgentFeeMonths = 1;
    const required = { mortgage: 62400, cash: 110160, rent: 3015 }[id];
    x.user.initialSavings = required - 0.01;
    const r = runSimulation(x);
    expect(r.scenarios[id]).toBeUndefined();
    expect(r.availability[id]).toEqual({ status: 'insufficient', required, missing: 0.01 });
    for (const extra of [0, 0.01]) {
      x.user.initialSavings = required + extra;
      expect(runSimulation(x).scenarios[id]?.portfolioValue[0]).toBeCloseTo(extra, 6);
    }
  });

  it('allows exact cash funding despite binary noise', () => {
    const x = baseline();
    Object.assign(x.property, { propertyPrice: 1100000, cashDiscountPct: 0.061, buyClosingCostsPct: 0.02 });
    x.user.initialSavings = 1053558;
    expect(runSimulation(x).scenarios.cash?.portfolioValue[0]).toBe(0);
  });

  it('treats an exact half-cent shortage consistently at entry and during payment', () => {
    const x = baseline();
    x.user.initialSavings = 1000;
    x.user.maxHousingBudget = 0;
    x.rent.initialMonthlyRent = 1000.005;
    x.rent.rentDepositMonths = 1;
    expect(runSimulation(x).availability.rent).toEqual({ status: 'insufficient', required: 1000.01, missing: 0.01 });
    x.rent.rentDepositMonths = 0;
    expect(runSimulation(x).availability.rent).toEqual({ status: 'shortfall', month: 1, required: 1000.01, missing: 0.01 });
  });

  it('ignores disabled and unfunded costs, but retains the funded competitor', () => {
    const x = baseline();
    x.user.initialSavings = 50000;
    expect(runSimulation(x).budgetBase).toBe(1005);
    x.user.initialSavings = 150000;
    x.mortgage.enabled = false;
    expect(runSimulation(x).budgetBase).toBe(1005);
    x.rent.enabled = false;
    x.rent.initialMonthlyRent = 9000;
    expect(runSimulation(x).budgetBase).toBe(1000);
    x.user.initialSavings = 0;
    const r = runSimulation(x);
    expect(r.budgetBase).toBe(0);
    expect(r.metrics.ranking).toEqual([]);
    expect(r.metrics.comparison).toBeUndefined();
    expect(r.historyLength).toBe(0);
    expect(exportToCSV(r).split('\n')).toHaveLength(1);
  });

  it('uses linear principal, initial interest and PMI but excludes extras and temporary rent', () => {
    const x = baseline();
    Object.assign(x.mortgage, {
      paymentType: 'linear', mortgageRateNominal: 0.12, pmiEnabled: true, pmiRateAnnual: 0.012,
      pmiCancelLtvThreshold: 0.4, extraMonthlyPrincipal: 500,
    });
    x.property.moveInDelayMonths = 1;
    const r = runSimulation(x);
    expect(r.budgetBase).toBe(2660);
    const s = r.scenarios.mortgage!;
    expect(s.cashFlow[1]).toBe(3165);
    expect(s.investContribution[1]).toBe(-505);
    expect(s.breakdown[8].pmiPaid).toBe(49.5);
    expect(s.breakdown[9].pmiPaid).toBe(0);
    expect(s.breakdown[2].hoa).toBe(1000);
  });

  it('uses a fixed income ceiling and respects an explicit zero budget', () => {
    const x = baseline();
    x.user.monthlyNetIncome = 1900;
    const r = runSimulation(x);
    expect(r).toMatchObject({ requestedBudget: 2000, budgetBase: 1900, incomeLimited: true });
    expect(r.scenarios.mortgage?.portfolioValue[60]).toBe(34000);
    expect(r.scenarios.rent?.portfolioValue[60]).toBe(153700);
    x.user.maxHousingBudget = 0;
    expect(runSimulation(x)).toMatchObject({ budgetBase: 0, requestedBudget: 0, incomeLimited: false });
  });
});

describe('fully paid history, ranking and precision', () => {
  it('preserves the last fully covered period, excludes the next and exports other histories', () => {
    const x = baseline();
    x.user.initialSavings = 62500;
    x.mortgage.extraMonthlyPrincipal = 500;
    const r = runSimulation(x);
    expect(r.scenarios.mortgage?.portfolioValue).toEqual([2500, 2000, 1500, 1000, 500, 0]);
    for (const values of Object.values(r.scenarios.mortgage!)) expect(values).toHaveLength(6);
    expect(r.availability.mortgage).toEqual({ status: 'shortfall', month: 6, required: 2500, missing: 500 });
    expect(r.metrics.finalNetWorth.mortgage).toBeUndefined();
    expect(r.metrics.totalSunk.mortgage).toBeUndefined();
    expect(r.metrics.ranking).toEqual(['rent']);
    expect(r.metrics.comparison).toBeUndefined();
    expect(r.metrics.crossovers.every(c => c.year <= 5 / 12)).toBe(true);
    expect(r.historyLength).toBe(61);
    const rows = exportToCSV(r).split('\n');
    expect(rows).toHaveLength(62);
    expect(rows[7].split(',').slice(2, 8)).toEqual(['', '', '', '', '', '68470.00']);
    expect(rows[61].split(',')[7]).toBe('122200.00');
  });

  it('uses only liquid assets, including investment return, and never spends the deposit', () => {
    const x = baseline();
    x.user.initialSavings = 2000;
    x.user.maxHousingBudget = 0;
    x.rent.initialMonthlyRent = 1000;
    x.rent.rentDepositMonths = 1;
    x.macro.investmentReturnAnnualPreTax = 0.12;
    const r = runSimulation(x);
    expect(r.scenarios.rent?.portfolioValue).toEqual([1000, 10]);
    expect(r.scenarios.rent?.depositAsset).toEqual([1000, 1000]);
    expect(r.availability.rent).toMatchObject({ status: 'shortfall', month: 2, missing: 989.9 });
    expect(r.metrics.ranking).toEqual([]);
  });

  it('stops Cash on the first unpaid month without selling the home', () => {
    const x = baseline();
    x.user.initialSavings = 120000;
    x.user.monthlyNetIncome = 999.99;
    const r = runSimulation(x);
    expect(r.availability.cash).toEqual({ status: 'shortfall', month: 1, required: 1000, missing: 0.01 });
    expect(r.scenarios.cash?.netWorth).toEqual([120000]);
    expect(r.scenarios.mortgage?.portfolioValue[1]).toBeCloseTo(58999.99, 2);
  });

  it('includes exact exhaustion at the horizon but not a final cent shortfall', () => {
    const x = baseline();
    x.user.maxHousingBudget = 0;
    x.user.initialSavings = 60300;
    expect(runSimulation(x).metrics.finalNetWorth.rent).toBe(0);
    x.user.initialSavings -= 0.01;
    const r = runSimulation(x);
    expect(r.availability.rent).toMatchObject({ status: 'shortfall', month: 60, missing: 0.01 });
    expect(r.scenarios.rent?.netWorth).toHaveLength(60);
    expect(r.metrics.ranking).toEqual([]);
  });

  it('ranks zero above negative equity, including all losses measured from starting savings', () => {
    const x = baseline();
    Object.assign(x.user, { initialSavings: 60000, maxHousingBudget: 1500 });
    x.mortgage.mortgageTermYears = 10;
    x.rent.initialMonthlyRent = 2500;
    x.macro.homeAppreciationAnnual = -0.36;
    const { metrics } = runSimulation(x);
    expect(metrics.finalNetWorth.rent).toBe(0);
    expect(metrics.finalNetWorth.mortgage).toBeLessThan(0);
    expect(metrics.ranking).toEqual(['rent', 'mortgage']);
    expect(metrics.loss.rent).toBe(60000);
    expect(metrics.loss.mortgage).toBeGreaterThan(60000);
    expect(metrics.comparison).toMatchObject({ kind: 'leader', leader: 'rent', runnersUp: ['mortgage'] });
  });

  it('ignores sub-cent noise and only records a genuine change of lead after equality', () => {
    const x = baseline();
    x.property.propertyPrice = 125000;
    x.user.initialSavings = 125000;
    x.rent.initialMonthlyRent = 1000;
    const tied = runSimulation(x).metrics;
    expect(tied.crossovers).toEqual([]);
    expect(tied.comparison).toEqual({ kind: 'tie', leaders: ['mortgage', 'rent', 'cash'] });
    x.user.initialSavings += 0.005;
    const halfCent = runSimulation(x);
    expect(halfCent.metrics.crossovers).toEqual([]);
    expect(halfCent.metrics.comparison).toEqual(tied.comparison);
    const lastRow = exportToCSV(halfCent).split('\n')[60 + 1].split(',');
    expect([lastRow[2], lastRow[7], lastRow[10]]).toEqual(['187500.01', '187500.01', '187500.01']);
    x.user.initialSavings = 125000;
    x.property.propertyPrice = 120000;
    x.property.sellClosingCostsPct = 0.01;
    x.rent.initialMonthlyRent = 1100;
    const r = runSimulation(x);
    expect(r.metrics.crossovers).toEqual([
      { year: 13 / 12, winner: 'mortgage', loser: 'rent' },
      { year: 13 / 12, winner: 'cash', loser: 'rent' },
    ]);
  });
});
