import { expect, it } from 'vitest';
import type { Scenario, SimulationInput } from '../models/types';
import { aggregatePeriodSnapshots, runSimulation, validateInput } from './engine';
import { exportToCSV } from './export';
import { createTestInput } from './testInput';
import { migrateInput } from '../config/migrateInput';
import { POLAND_DEFAULTS } from '../config/defaults';

it('starts with a fixed allowance, one home and only two offers, unlike a migrated profile', () => {
  expect(validateInput(POLAND_DEFAULTS)).toBeUndefined();
  expect(POLAND_DEFAULTS.user.maxHousingBudget).toBeDefined();
  expect(POLAND_DEFAULTS.properties).toHaveLength(1);
  expect(POLAND_DEFAULTS.scenarios.map(s => s.kind)).toEqual(['mortgage', 'rent']);
  const old = createTestInput();
  old.user.maxHousingBudget = 0;
  old.user.investmentDisciplineMortgage = 0;
  old.user.investmentDisciplineCash = 0.25;
  old.user.investmentDisciplineRent = 0.75;
  old.mortgage.lumpSumPrepayments = [{ amount: 30, monthIndex: 5 }];
  old.rent.enabled = false;
  const x = migrateInput(old);
  expect(x.scenarios.map(s => s.kind)).toEqual(['mortgage', 'rent', 'cash']);
  expect(x.scenarios.map(s => s.investmentDiscipline)).toEqual([0, 0.75, 0.25]);
  expect(x.scenarios[0]).toMatchObject({ ...old.mortgage, propertyId: x.properties[0].id });
  expect(x.scenarios[1]).toMatchObject({ ...old.rent, renterInsuranceYear: old.property.renterInsuranceYear });
  expect(x.scenarios[2]).toMatchObject({ enabled: true, propertyId: x.properties[0].id, cashDiscountPct: old.property.cashDiscountPct });
  expect(x.user.maxHousingBudget).toBe(0);
  expect(x.tax.propertyTaxPerSqmYear).toBe(old.property.propertyTaxPerSqmYear);
  expect(x.temporaryRent).toEqual({ initialMonthlyRent: old.rent.initialMonthlyRent, rentInflationAnnual: old.rent.rentInflationAnnual });
  old.mortgage.lumpSumPrepayments[0].amount = 0;
  expect(x.scenarios[0]).toMatchObject({ lumpSumPrepayments: [{ amount: 30 }] });
  expect(migrateInput(x)).toBe(x);
  expect(migrateInput(POLAND_DEFAULTS)).toBe(POLAND_DEFAULTS);
});

function comparison(): SimulationInput {
  const { macro, tax, maintenance, mortgage, rent } = createTestInput();
  const property = {
    id: 'apt', name: 'Apartment', propertyPrice: 120000, sizeSqm: 60,
    buyClosingCostsPct: 0, sellClosingCostsPct: 0.01, hoaMonthly: 0, moveInDelayMonths: 0, maintenance,
  };
  const loan: Scenario = {
    ...mortgage, kind: 'mortgage', id: 'bank-a', name: 'Loan', propertyId: 'apt', investmentDiscipline: 1,
  };
  return {
    user: { initialSavings: 300000, monthlyNetIncome: 8000, maxHousingBudget: 4000 },
    horizonYears: 5, macro, tax: { ...tax, propertyTaxPerSqmYear: 2 },
    temporaryRent: { initialMonthlyRent: 850, rentInflationAnnual: 0.1 },
    properties: [property, { ...property, id: 'house', name: 'House', propertyPrice: 160000, moveInDelayMonths: 24 }],
    scenarios: [
      loan,
      { ...loan, id: 'bank-b', propertyId: 'house', mortgageRateNominal: 0.02,
        lumpSumPrepayments: [{ monthIndex: 2, amount: 1700 }] },
      { ...rent, id: 'lease', name: 'Lease', kind: 'rent', investmentDiscipline: 0.4, renterInsuranceYear: 0 },
      { id: 'direct', name: 'Cash', kind: 'cash', enabled: true, propertyId: 'apt', cashDiscountPct: 0.05, investmentDiscipline: 1 },
    ],
  };
}

it('keeps all funded alternatives independent of order, extra competitors and salary outside the fixed allowance', () => {
  const input = comparison();
  expect(validateInput(input)).toBeUndefined();
  const all = runSimulation(input);
  expect(all.scenarioList.map(s => s.id)).toEqual(input.scenarios.map(s => s.id));
  expect(all.metrics.ranking).toHaveLength(4);
  expect(all.scenarios['bank-a']!.breakdown[2].extraPrincipal).toBe(0);
  expect(all.scenarios['bank-b']!.breakdown[2].extraPrincipal).toBe(1700);
  expect(all.scenarios.direct!.homeValue[0]).toBe(120000);
  expect(all.scenarios.direct!.breakdown[0].downPayment).toBe(114000);
  expect(all.scenarios.lease!.investContribution[1]).toBe(600);
  const more = runSimulation({ ...input, scenarios: [
    { ...input.scenarios[2], id: 'higher', name: 'Luxury', kind: 'rent', initialMonthlyRent: 7000,
      rentInflationAnnual: 0, rentDepositMonths: 0, rentAgentFeeMonths: 0, depositReturnRate: 1, renterInsuranceYear: 0 },
    ...[...input.scenarios].reverse(),
  ] });
  for (const s of input.scenarios) {
    const single = runSimulation({ ...input, scenarios: [s] });
    expect(single.metrics.comparison).toBeUndefined();
    expect(more.scenarios[s.id]).toEqual(all.scenarios[s.id]);
    expect(single.scenarios[s.id]).toEqual(all.scenarios[s.id]);
    expect(single.scenarios[s.id]!.breakdown[0].portfolioStart).toBe(input.user.initialSavings);
  }
});

it('indexes an independent temporary lease without a Rent scenario and ends it at move-in', () => {
  const x = comparison();
  const withLease = runSimulation(x);
  Object.assign(x.scenarios[2], { initialMonthlyRent: 1234, rentInflationAnnual: 0 });
  expect(runSimulation(x).scenarios['bank-b']).toEqual(withLease.scenarios['bank-b']);
  x.scenarios = x.scenarios.filter(s => s.kind !== 'rent');
  const result = runSimulation(x);
  expect(result.scenarios['bank-b']).toEqual(withLease.scenarios['bank-b']);
  const b = result.scenarios['bank-b']!.breakdown;
  expect(b[12].rentPaid).toBe(850);
  expect(b[13].rentPaid).toBeCloseTo(935);
  expect(b[24].rentPaid).toBeCloseTo(935);
  expect(b[25].rentPaid).toBe(0);
});

it('applies market and tax changes to the right owners without changing the other home', () => {
  const x = comparison();
  const before = runSimulation(x);
  x.properties[0].propertyPrice = 140000;
  x.properties[0].sizeSqm = 72;
  const after = runSimulation(x);
  for (const id of ['bank-a', 'direct']) {
    expect(after.scenarios[id]!.homeValue[0]).toBe(140000);
    expect(after.scenarios[id]!.breakdown[1].propertyTax).toBe(12);
  }
  expect(after.scenarios['bank-b']).toEqual(before.scenarios['bank-b']);
  expect(after.scenarios.lease).toEqual(before.scenarios.lease);
  x.tax.propertyTaxMode = 'pctOfPrice';
  x.tax.propertyTaxPctOfPrice = 0.012;
  const byPrice = runSimulation(x);
  expect(byPrice.scenarios.direct!.breakdown[1].propertyTax).toBeCloseTo(140);
  expect(byPrice.scenarios['bank-b']!.breakdown[1].propertyTax).toBeCloseTo(160);
});

it('keeps full-year and cumulative snapshots independent of another lease stopping mid-year', () => {
  const x = comparison();
  const lease = x.scenarios[2];
  if (lease.kind !== 'rent') throw Error('Rent fixture required');
  x.user.initialSavings = 15000;
  x.user.maxHousingBudget = 1000;
  x.macro.investmentReturnAnnualPreTax = 0;
  const regular = { ...lease, rentAgentFeeMonths: 0, rentDepositMonths: 0, initialMonthlyRent: 800, rentInflationAnnual: 0 };
  x.scenarios = [{ ...regular, initialMonthlyRent: 2000, id: 'short' }, regular];
  const r = runSimulation(x);
  const full = aggregatePeriodSnapshots(r.scenarios.lease, r.horizonMonths, 'yearly');
  const partial = aggregatePeriodSnapshots(r.scenarios.short, r.horizonMonths, 'yearly');
  const total = aggregatePeriodSnapshots(r.scenarios.short, r.horizonMonths, 'yearly', 'cumulative');
  expect(full[1]).toMatchObject({ monthStart: 13, monthEnd: 24, cashFlow: 9600 });
  expect(partial[1]).toMatchObject({ monthStart: 13, monthEnd: 15, cashFlow: 6000, deltaNetWorth: -3000 });
  expect(total[1]).toMatchObject({ monthStart: 1, monthEnd: 15, cashFlow: 30000, deltaNetWorth: -15000 });
});

it('validates references even when disabled, skips unused fields and reports the exact failing offer', () => {
  const x = comparison();
  x.scenarios[0].enabled = false;
  x.properties = x.properties.slice(1);
  x.scenarios = x.scenarios.slice(0, 3);
  expect(validateInput(x)?.field).toContain('bank-a');
  x.scenarios = x.scenarios.slice(2);
  x.properties[0].propertyPrice = NaN;
  x.temporaryRent.initialMonthlyRent = NaN;
  x.macro.cpiAnnual = NaN;
  x.macro.homeAppreciationAnnual = NaN;
  x.tax.capitalGainsTaxRate = NaN;
  x.tax.mortgageInterestDeductionEnabled = true;
  x.tax.mortgageInterestDeductionRate = NaN;
  expect(validateInput(x)).toBeUndefined();
  expect(runSimulation(x).scenarios.lease!.netWorth.every(Number.isFinite)).toBe(true);
  x.scenarios.push({ ...x.scenarios[0] });
  expect(validateInput(x)?.message).toMatch(/unique/i);
  x.scenarios[1].id = 'bad';
  x.scenarios[1].investmentDiscipline = -1;
  x.user.initialSavings = NaN;
  expect(validateInput(x)?.message).toMatch(/Savings/);
  x.user.initialSavings = 0;
  expect(validateInput(x)?.field).toContain('bad');
});

it('keeps input order on equal scores, including numeric IDs, and can disable every offer', () => {
  const x = comparison();
  x.scenarios = ['20', '5', '2'].map(id => ({ ...x.scenarios[2], id }));
  expect(runSimulation(x).metrics.ranking).toEqual(['20', '5', '2']);
  x.user.maxHousingBudget = undefined;
  for (const s of x.scenarios) s.enabled = false;
  const r = runSimulation(x);
  expect(r).toMatchObject({ budgetBase: 0, historyLength: 0, scenarios: {}, metrics: { ranking: [] } });
  expect(r.scenarioList).toEqual([]);
  expect(r.metrics.comparison).toBeUndefined();
  expect(exportToCSV(r).split('\n')).toHaveLength(1);
});

it('uses the same complete series after locking the unrounded automatic allowance', () => {
  const x = comparison();
  x.user.maxHousingBudget = undefined;
  x.scenarios = [x.scenarios[0]];
  const before = runSimulation(x);
  expect(before.budgetBase).not.toBe(Number(before.budgetBase.toFixed(2)));
  x.user.maxHousingBudget = before.budgetBase;
  expect(runSimulation(x).scenarios).toEqual(before.scenarios);
});

it('omits excluded offers from CSV but keeps empty fields for unavailable and stopped offers', () => {
  const x = comparison();
  x.scenarios[0].name = 'Loan, "other"';
  x.scenarios.push({ ...x.scenarios[0], id: 'off', name: 'Excluded offer', enabled: false });
  x.user.initialSavings = 33000;
  x.user.maxHousingBudget = 0;
  const r = runSimulation(x);
  expect(r.availability.direct.status).toBe('insufficient');
  expect(r.availability['bank-b'].status).toBe('shortfall');
  expect(r.availability.off.status).toBe('disabled');
  const [header, start, , after] = exportToCSV(r).split('\n');
  expect(header).toContain('bank-a');
  expect(header).toContain('bank-b');
  expect(header).toContain('""other""');
  expect(header).not.toContain('Excluded offer');
  expect(header.match(/HomeValue/g)).toHaveLength(3);
  expect(start.split(',')[6]).toBe('120000.00');
  expect(start.split(',')[11]).toBe('160000.00');
  expect(after.split(',')[11]).toBe('');
  expect(start.split(',').slice(-4)).toEqual(Array(4).fill(''));
});

it('tracks every pair by ID even for identical labels, ties and duplicate kinds', () => {
  const x = comparison();
  const lease = x.scenarios[2];
  if (lease.kind !== 'rent') throw Error('Rent fixture required');
  const first = { ...lease, name: 'Same', initialMonthlyRent: 1000, rentAgentFeeMonths: 2, rentDepositMonths: 0, rentInflationAnnual: 0, investmentDiscipline: 1 };
  const second = { ...first, id: 'other', initialMonthlyRent: 1200, rentAgentFeeMonths: 0 };
  x.scenarios = [first, second, { ...second, id: 'copy' }];
  x.macro.investmentReturnAnnualPreTax = 0;
  const r = runSimulation(x);
  expect(r.metrics.crossovers).toEqual(['other', 'copy'].map(loser => ({ year: 11 / 12, winner: 'lease', loser })));
  expect(r.metrics.comparison).toMatchObject({ kind: 'leader', leader: 'lease', runnersUp: ['other', 'copy'] });
});

it('matches explicitly edited terms for each kind without mutating saved conditions', () => {
  const x = comparison();
  x.user.maxHousingBudget = undefined;
  const original = structuredClone(x);
  const unlocked = runSimulation(x);
  x.lockedTerms = {
    mortgageRateNominal: 0.0712345, mortgageTermYears: 12, downPaymentPct: 0.3,
    paymentType: 'linear', extraMonthlyPrincipal: 123.456,
    rentInflationAnnual: 0.07123, investmentDiscipline: 0.25,
  };
  const saved = structuredClone(x);
  const explicit = structuredClone(original);
  explicit.scenarios = explicit.scenarios.map(s => {
    if (s.kind === 'mortgage') return { ...s, mortgageRateNominal: 0.0712345,
      mortgageTermYears: 12, downPaymentPct: 0.3, paymentType: 'linear',
      extraMonthlyPrincipal: 123.456, investmentDiscipline: 0.25 };
    if (s.kind === 'rent') return { ...s, rentInflationAnnual: 0.07123, investmentDiscipline: 0.25 };
    return { ...s, investmentDiscipline: 0.25 };
  });
  expect(validateInput(x)).toBeUndefined();
  const locked = runSimulation(x);
  expect(locked).toEqual(runSimulation(explicit));
  expect(locked.scenarios['bank-b']!.breakdown[13].rentPaid).toBeCloseTo(935);
  expect(locked.scenarios.lease!.breakdown[13].rentPaid)
    .toBeCloseTo(explicit.scenarios[2].kind === 'rent' ? explicit.scenarios[2].initialMonthlyRent * 1.07123 : NaN);
  for (const series of Object.values(locked.scenarios)) expect(series!.breakdown[1].investmentDiscipline).toBe(0.25);
  expect(x).toEqual(saved);
  delete x.lockedTerms;
  expect(x).toEqual(original);
  expect(runSimulation(x)).toEqual(unlocked);
  x.user.maxHousingBudget = locked.budgetBase;
  expect(runSimulation({ ...x, lockedTerms: saved.lockedTerms }).scenarios).toEqual(locked.scenarios);
});

it('honors zero locks and validates the effective fields', () => {
  const x = comparison();
  x.lockedTerms = { mortgageRateNominal: 0, extraMonthlyPrincipal: 0,
    rentInflationAnnual: 0, investmentDiscipline: 0 };
  const loan = x.scenarios[0];
  const lease = x.scenarios[2];
  if (loan.kind !== 'mortgage' || lease.kind !== 'rent') throw Error('Comparison fixture required');
  loan.mortgageRateNominal = NaN;
  loan.extraMonthlyPrincipal = -1;
  lease.rentInflationAnnual = NaN;
  lease.investmentDiscipline = -1;
  const saved = structuredClone(x);
  expect(validateInput(x)).toBeUndefined();
  const r = runSimulation(x);
  expect(r.scenarios['bank-a']!.breakdown[1]).toMatchObject({ mortgageRate: 0, extraPrincipal: 0 });
  expect(r.scenarios.lease!.breakdown[13].rentPaid).toBe(lease.initialMonthlyRent);
  for (const series of Object.values(r.scenarios)) expect(series!.breakdown[1].investmentDiscipline).toBe(0);
  expect(x).toEqual(saved);
  delete x.lockedTerms;
  expect(validateInput(x)?.scenarioId).toBe('bank-a');
});

it('reports an intro period longer than the locked term without shortening it', () => {
  const x = comparison();
  const loan = x.scenarios[0];
  if (loan.kind !== 'mortgage') throw Error('Mortgage fixture required');
  loan.introductoryRate = 0.02;
  loan.introductoryTermYears = 10;
  x.lockedTerms = { mortgageTermYears: 5 };
  const saved = structuredClone(x);
  expect(validateInput(x)).toMatchObject({ scenarioId: 'bank-a', field: 'scenario-bank-a-introductoryTermYears' });
  expect(x).toEqual(saved);
  delete x.lockedTerms;
  expect(validateInput(x)).toBeUndefined();
});
