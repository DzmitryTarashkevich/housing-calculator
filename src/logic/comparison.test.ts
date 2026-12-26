import { expect, it } from 'vitest';
import { newScenario, POLAND_DEFAULTS } from '../config/defaults';
import { displayNames } from '../config/constants';
import { cents, runSimulation } from './engine';
import { comparableIds, comparePair, costAtStart } from './comparison';

it('reconciles the displayed gap in grosz every month, including closing, crossover and exemption', () => {
  const result = runSimulation({ ...POLAND_DEFAULTS, horizonYears: 10 });
  const pair = comparePair(result, 's1', 's2')!;
  expect(pair.history[0]).toBe(-30000);
  expect(pair.history[52]).toBe(-453.89);
  expect(pair.history[53]).toBeGreaterThan(0);
  expect(pair.gap).toBe(88515.06);
  expect(result.metrics.comparison).toMatchObject({ kind: 'leader', margin: pair.gap });
  expect(pair.events).toEqual([{ winner: 's1', loser: 's2', year: 53 / 12 }]);
  for (let t = 0; t <= result.horizonMonths; t++) {
    const at = comparePair(result, 's1', 's2', t)!;
    expect(at.drivers.reduce((sum, d) => sum + cents(d.amount), 0)).toBe(cents(at.gap));
    expect(at.gap).toBe(pair.history[t]);
    expect(comparePair(result, 's2', 's1', t)!.gap).toBe(-at.gap);
  }
});

it('counts deposit and fees once and includes a discounted cash price even when savings fall short', () => {
  const input = structuredClone(POLAND_DEFAULTS);
  Object.assign(input.scenarios[1], { rentAgentFeeMonths: 1.5, depositReturnRate: 0.6 });
  const cash = newScenario('cash', 's3', 'p1');
  input.scenarios.push(Object.assign(cash, { cashDiscountPct: 0.05 }));
  const result = runSimulation(input);
  expect(costAtStart(result, 's1')).toBe(138000);
  expect(costAtStart(result, 's2')).toBe(7500);
  expect(costAtStart(result, 's3')).toBe(587100);
  expect(comparableIds(result)).toEqual(['s1', 's2']);
  expect(comparePair(result, 's3', 's1')).toBeUndefined();
  input.user.initialSavings = 700000;
  const funded = runSimulation(input);
  expect(costAtStart(funded, 's3')).toBe(587100);
  expect(comparableIds(funded)).toEqual(funded.metrics.ranking);
  const pair = comparePair(funded, 's3', 's1')!;
  expect(pair.events.every(x => x.winner !== 's2' && x.loser !== 's2')).toBe(true);
});

it('stops at the last shared balance, including a start with no covered payments', () => {
  const input = structuredClone(POLAND_DEFAULTS);
  input.user.initialSavings = 138000;
  input.user.maxHousingBudget = 0;
  const result = runSimulation(input);
  expect(result.availability.s1).toMatchObject({ status: 'shortfall', month: 1 });
  expect(comparableIds(result)).toEqual(['s1', 's2']);
  const pair = comparePair(result, 's1', 's2', 120)!;
  expect(pair.at).toBe(0);
  expect(pair.history).toEqual([-30000]);
  expect(result.scenarios.s1?.cashFlow[1]).toBeUndefined();
  input.user.initialSavings += 17000;
  const later = runSimulation(input);
  expect(comparePair(later, 's1', 's2')!.last).toBe(later.scenarios.s1!.netWorth.length - 1);
});

it('compares distinct offers even with identical names or cash flows', () => {
  const input = structuredClone(POLAND_DEFAULTS);
  input.scenarios.push({ ...input.scenarios[1], id: 's3' }, { ...input.scenarios[1], id: 's4', name: 'Rent (s2)' });
  const names = Object.values(displayNames(input.scenarios));
  expect(new Set(names).size).toBe(4);
  const result = runSimulation(input);
  expect(comparePair(result, 's2', 's2')).toBeUndefined();
  const tie = comparePair(result, 's2', 's3')!;
  expect(tie.gap).toBe(0);
  expect(tie.drivers).toEqual([]);
  expect(tie.events).toEqual([]);
});
