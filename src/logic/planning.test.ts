import { describe, expect, it } from 'vitest';
import { POLAND_DEFAULTS } from '../config/defaults';
import { migrateInput } from '../config/migrateInput';
import type { FinancialPlan, PlanEvent } from '../models/types';
import { runSimulation, validateInput } from './engine';
import { exportToCSV } from './export';
import { blockedPeriodSegments, familyExample, freePeriods, makeSchedule, planError, staticPlan } from './planning';
import { createTestInput } from './testInput';

function withPlan(plan: FinancialPlan) {
  const x = migrateInput(createTestInput());
  Object.assign(x.user, { plan, monthlyNetIncome: plan.income, maxHousingBudget: plan.amounts[0] });
  return x;
}

const leave: PlanEvent = { field: 'income', direction: 'set', kind: 'offset', value: 0, unit: 'cash', start: 13, until: 24 };
const raise: PlanEvent = { field: 'income', direction: 'up', kind: 'rate', value: 10, unit: 'percent', step: 12, start: 1, until: 12 };

describe('shared plan', () => {
  it('uses the same 300-month schedule for every discipline and exports actual contributions', () => {
    const plan = familyExample();
    const x = withPlan(plan);
    x.horizonYears = 25;
    expect(POLAND_DEFAULTS.horizonYears).toBe(25);
    expect(validateInput(x)).toBeUndefined();
    x.scenarios[1].investmentDiscipline = 0.6;
    const r = runSimulation(x);
    const { budget, income, living } = r.schedule;
    expect(income[25]).toBe(10140);
    expect(budget[24]).toBeCloseTo(-1855);
    expect(budget[25]).toBeCloseTo(2386.3875);
    expect(living[288]).toBeCloseTo(6000 * 1.025 ** 23 * 1.23);
    expect(living[289]).toBeCloseTo(6000 * 1.025 ** 24);
    for (const { id } of r.scenarioList) {
      const s = r.scenarios[id]!;
      for (let t = 1; t <= 300; t++) {
        const available = budget[t] - s.cashFlow[t];
        expect(s.investContribution[t]).toBeCloseTo(available < 0 ? available : available * s.breakdown[t].investmentDiscipline, 6);
      }
    }
    const rows = exportToCSV(r).split('\n').map(line => line.split(','));
    const at = (t: number, header: string) => rows[t + 1][rows[0].indexOf(header)];
    expect(at(0, 'NetIncome')).toBe('');
    expect(at(25, 'NetIncome')).toBe('10140.00');
    expect(at(25, 'HousingAndInvestingBudget')).toBe('2386.39');
    expect(at(24, 'LivingExpenseDeficit')).toBe('1855.00');
    expect(at(24, '"Scenario rent_InvestmentContribution"')).toBe(r.scenarios.rent!.investContribution[24].toFixed(2));
  });

  it('applies changes on inclusive boundaries and resumes the last recurring base', () => {
    const plan = staticPlan(8000, 5000);
    plan.events = [raise, leave, { ...raise, start: 25, until: 36 }];
    expect(planError(plan, 36)).toBeUndefined();
    const { income, budget } = makeSchedule(plan, 36);
    expect([income[1], income[12], income[13], income[24], income[25]]).toEqual([8800, 8800, 0, 0, 9680]);
    expect(budget[13]).toBe(0);
    expect(budget[25]).toBe(5000);
    expect(makeSchedule(plan, 12).income[12]).toBe(8800);
    expect(planError(plan, 12)).toBeUndefined();
  });

  it('rejects overlapping replacements and reports exactly which periods are occupied', () => {
    const one: PlanEvent = { ...raise, kind: 'delta', start: 6 };
    const plan = staticPlan(8000, 5000);
    plan.events = [raise, one, leave];
    expect(freePeriods(plan.events, leave, 36)).toEqual([[13, 36]]);
    expect(blockedPeriodSegments(plan.events, leave, 36)).toEqual([
      { first: 1, last: 5, blockers: [0] }, { first: 6, last: 6, blockers: [0, 1] }, { first: 7, last: 12, blockers: [0] },
    ]);
    expect(planError({ ...plan, events: [raise, { ...leave, start: 12 }] }, 36)).toMatch(/period/i);
    expect(planError({ ...plan, events: [{ ...one, start: 15 }, leave] }, 36)).toMatch(/period/i);
    expect(planError({ ...plan, events: [raise, { ...raise, direction: 'down', value: -7 }] }, 36)).toMatch(/period/i);
    expect(planError({ ...plan, events: [raise, { ...leave, field: 'amount', start: 1 }] }, 36)).toBeUndefined();
  });

  it('caps an evolving share and uses its uncapped target when the next change applies', () => {
    const plan = staticPlan(10000, 5000);
    plan.mode = 1;
    plan.amounts[1] = 60;
    plan.events = [
      { ...raise, field: 'amount', unit: 'cash', step: 1, value: 1, until: 48 },
      { ...raise, field: 'amount', unit: 'cash', start: 73, until: 84, value: -10, direction: 'down' },
    ];
    expect(planError(plan, 300)).toBeUndefined();
    const path = makeSchedule(plan, 300);
    expect(path.capped[40]).toBe(false);
    expect(path.capped[41]).toBe(true);
    expect(path.amount[72]).toBe(108);
    expect(path.budget[72]).toBe(10000);
    expect(path.budget[73]).toBe(9800);
    expect(path.outside[73]).toBe(200);
  });

  it('withdraws living and housing deficits in full, stopping only the unfunded offer', () => {
    const plan = staticPlan(10000, 5000);
    plan.mode = 2;
    plan.events = [leave];
    const x = withPlan(plan);
    x.user.initialSavings = 180000;
    const r = runSimulation(x);
    const s = r.scenarios.rent!;
    expect(r.schedule.budget[13]).toBe(-5000);
    expect(s.investContribution[13]).toBe(-5000 - s.cashFlow[13]);
    expect(r.availability.mortgage).toMatchObject({ status: 'shortfall' });
    expect(r.availability.rent.status).toBe('complete');
    expect(r.metrics.ranking).toEqual(['rent']);
    expect(exportToCSV(r).split('\n')[14].split(',').at(-2)).toBe('');
  });

  it('rejects corrupt or unsafe plans before simulation, including inactive methods', () => {
    const plan = staticPlan(12000, 5000);
    for (const invalid of [
      { ...plan, events: [{ ...leave, start: 0 }] },
      { ...plan, stored: [[], [null], []] },
      { ...plan, events: [{ ...raise, value: 10000, step: 1, until: 0 }] },
      { ...plan, events: [{ ...leave, direction: 'down', value: -25000 }] },
      { ...plan, events: [{ ...leave, value: null }] },
    ]) {
      expect(validateInput(withPlan(invalid as FinancialPlan))?.field).toBe('common-maxHousingBudget');
    }
  });
});
