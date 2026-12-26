import { describe, expect, it } from 'vitest';
import { migrateInput } from '../config/migrateInput';
import { runSimulation } from './engine';
import { createTestInput } from './testInput';
import { timelinePlanRules, timelineRank, timelineValue } from './timeline';

describe('timeline values', () => {
  it('omits a stopped scenario after its last funded month and keeps it at the last funded date', () => {
    const result = runSimulation(migrateInput(createTestInput()));
    const [a, b] = result.scenarioList.map(s => s.id);
    const series = result.scenarios[a]!;
    for (const values of Object.values(series)) values.splice(3);
    result.availability[a] = { status: 'shortfall', month: 3, required: 100, missing: 50 };
    expect(timelineValue(result, a, 'netWorth', 2)).toBeDefined();
    expect(timelineValue(result, a, 'netWorth', 3)).toBeUndefined();
    expect(timelineRank(result, [a, b], 'netWorth', 3).entries.map(e => e.id)).toEqual([b]);
    expect(timelineRank(result, [a, b], 'netWorth', 3).gap).toBeUndefined();
  });

  it('keeps payments and signed budget when income is zero, with no burden percentage', () => {
    const result = runSimulation(migrateInput(createTestInput()));
    const [a] = result.scenarioList.map(s => s.id);
    result.schedule.income[1] = 0;
    result.schedule.budget[1] = -500;
    expect(timelineValue(result, a, 'payments', 1)).toBeGreaterThan(0);
    expect(timelineValue(result, a, 'burden', 1)).toBeUndefined();
    expect(timelineRank(result, [a], 'burden', 1).first).toBeUndefined();
    expect(timelineValue(result, a, 'payments', 0)).toBeUndefined();
  });

  it('shows recurring rules at their actual change dates and temporary rules during their period', () => {
    const events = [
      { field: 'income', kind: 'rate', direction: 'up', unit: 'percent', value: 3, start: 13, until: 0, step: 12 },
      { field: 'amount', kind: 'offset', direction: 'down', unit: 'cash', value: -100, start: 14, until: 18 },
      { field: 'amount', kind: 'delta', direction: 'up', unit: 'cash', value: 100, start: 15 },
    ] as const;
    expect(timelinePlanRules([...events], 13)).toEqual([events[0]]);
    expect(timelinePlanRules([...events], 15)).toEqual([events[1], events[2]]);
    expect(timelinePlanRules([...events], 25)).toEqual([events[0]]);
  });
});
