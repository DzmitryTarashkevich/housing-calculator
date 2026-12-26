import type { BudgetSchedule, FinancialPlan, PlanEvent } from '../models/types';

// All dates are inclusive, one-based months.
export function lastEventMonth(event: PlanEvent, horizon: number) {
  return event.kind === 'delta' ? event.start : event.until || horizon;
}

export function periodsConflict(event: PlanEvent, other: PlanEvent) {
  return event.field === other.field && (
    event.direction === 'set' || other.direction === 'set'
    || (event.kind === other.kind && event.kind !== 'delta')
  );
}

export function freePeriods(events: PlanEvent[], event: PlanEvent, horizon: number, exclude = event) {
  const occupied = events.filter(other => other !== exclude && periodsConflict(event, other))
    .sort((a, b) => a.start - b.start);
  const gaps: [number, number][] = [];
  let start = 1;
  for (const other of occupied) {
    if (other.start > horizon) break;
    if (start < other.start) gaps.push([start, other.start - 1]);
    start = Math.max(start, lastEventMonth(other, horizon) + 1);
  }
  if (start <= horizon) gaps.push([start, horizon]);
  return gaps;
}

// Split at each boundary, so each striped segment names exactly the rules under it.
export function blockedPeriodSegments(events: PlanEvent[], event: PlanEvent, horizon: number) {
  const ranges = events.flatMap((other, index) => other !== event && other.start <= horizon && periodsConflict(event, other)
    ? [{ first: other.start, after: Math.min(horizon, lastEventMonth(other, horizon)) + 1, index }] : []);
  const edges = [...new Set(ranges.flatMap(({ first, after }) => [first, after]))].sort((a, b) => a - b);
  return edges.slice(0, -1).flatMap((first, j) => {
    const blockers = ranges.filter(range => range.first <= first && first < range.after).map(range => range.index);
    return blockers.length ? [{ first, last: edges[j + 1] - 1, blockers }] : [];
  });
}

export function scheduleBounds(events: PlanEvent[], e: PlanEvent, horizon: number) {
  const gaps = freePeriods(events, e, horizon);
  const match = gaps.find(([a, b]) => a <= e.start && e.start <= b);
  if (!match) return null;
  const [first, last] = match;
  return { first, last, gaps };
}

export function familyExample(): FinancialPlan {
  const yearly = (name: string, field: PlanEvent['field'], value: number, start: number, until = 0): PlanEvent => ({
    name, field, value, start, until, kind: 'rate', direction: 'up', unit: 'percent', step: 12,
  });
  return {
    ...staticPlan(13000, 5000), mode: 2,
    events: [
      yearly('Career growth', 'income', 4, 13, 24),
      yearly('Living cost inflation', 'amount', 2.5, 13),
      { name: 'Baby setup', field: 'amount', direction: 'up', kind: 'delta', unit: 'percent', value: 150, start: 24 },
      { name: 'Parental leave', field: 'income', direction: 'down', kind: 'offset', unit: 'percent', value: -25, start: 25, until: 42 },
      { name: 'Child costs until age 22', field: 'amount', kind: 'offset', direction: 'up', unit: 'percent', value: 23, start: 25, until: 288 },
      yearly('Return to work', 'income', 3, 43),
    ],
    amounts: [5000, 40, 6000],
  };
}

export function staticPlan(income: number, budget: number): FinancialPlan {
  return {
    mode: 0, income, amounts: [budget, 40, Math.max(0, income - budget)],
    events: [], stored: [[], [], []], clock: 'years',
  };
}

function trajectory(plan: FinancialPlan, field: PlanEvent['field'], months: number) {
  const events = plan.events.filter(e => e.field === field);
  const rates = events.filter(e => e.kind === 'rate');
  const offsets = events.filter(e => e.kind === 'offset');
  const deltas = new Map<number, PlanEvent[]>();
  for (const e of events) {
    if (e.kind !== 'delta') continue;
    const monthly = deltas.get(e.start) ?? [];
    monthly.push(e);
    deltas.set(e.start, monthly);
  }
  const adjust = (base: number, e: PlanEvent) => e.unit === 'percent' ? base * e.value / 100 : e.value;
  let current = field === 'income' ? plan.income : plan.amounts[plan.mode];
  const values: number[] = [];
  for (let month = 1; month <= months; month++) {
    const rate = rates.find(e => e.start <= month && (!e.until || month <= e.until)
      && (month - e.start) % e.step! === 0);
    if (rate) current += adjust(current, rate);
    const offset = offsets.find(e => e.start <= month && month <= e.until!);
    const base = offset?.direction === 'set' ? offset.value : offset ? current + adjust(current, offset) : current;
    // Once-only percentages share the adjusted base and never compound with one another.
    const extra = deltas.get(month)?.reduce((sum, e) => sum + adjust(base, e), 0) ?? 0;
    values[month] = base + extra;
  }
  return values;
}

export function makeSchedule(plan: FinancialPlan, months: number): BudgetSchedule {
  const path: BudgetSchedule = {
    income: trajectory(plan, 'income', months), amount: trajectory(plan, 'amount', months),
    budget: [], limit: [], short: [], outside: [], living: [], capped: [],
  };
  for (let month = 1; month <= months; month++) {
    const income = path.income[month], amount = path.amount[month];
    const requested = plan.mode === 0 ? amount : plan.mode === 1 ? income * (amount / 100) : income - amount;
    const budget = plan.mode === 2 ? requested : Math.min(income, requested);
    path.capped[month] = plan.mode === 0 ? amount > income : plan.mode === 1 && amount > 100;
    path.budget[month] = budget;
    path.limit[month] = Math.max(0, budget);
    path.short[month] = Math.max(0, -budget);
    path.living[month] = plan.mode === 2 ? amount : 0;
    path.outside[month] = income - budget;
  }
  return path;
}

const within = (value: number, max = Number.MAX_SAFE_INTEGER) => Number.isFinite(value) && value >= 0 && value <= max;

function validEvent(e: PlanEvent, share: boolean) {
  if (!e || !['amount', 'income'].includes(e.field) || !['up', 'down', 'set'].includes(e.direction)
    || !['rate', 'delta', 'offset'].includes(e.kind) || !['cash', 'percent'].includes(e.unit)
    || (e.name !== undefined && (typeof e.name !== 'string' || e.name.length > 32))) return false;
  const date = (n: number) => Number.isInteger(n) && n >= 1 && n <= 360;
  if (!date(e.start) || (e.kind === 'rate' && ![1, 12].includes(e.step!))) return false;
  if (e.kind !== 'delta' && !(e.kind === 'rate' && e.until === 0)
    && (!date(e.until!) || e.until! < e.start)) return false;
  if (e.kind === 'delta' && e.until !== undefined && !date(e.until) && e.until !== 0) return false;
  if (share && e.unit !== 'cash') return false;
  if (e.direction === 'set' && (e.kind !== 'offset' || e.unit !== 'cash')) return false;
  const max = share || (e.unit === 'percent' && e.direction === 'down') ? 100 : 1_000_000;
  return Number.isFinite(e.value) && within(e.direction === 'down' ? -e.value : e.value, max)
    && (e.direction === 'set' || Math.abs(e.value) >= 0.01);
}

// Keep rules beyond a shortened horizon for use if the user later extends it.
export function planError(plan: FinancialPlan, months: number): string | undefined {
  if (!plan || !Number.isInteger(months) || months < 1 || months > 360 || ![0, 1, 2].includes(plan.mode) || !['years', 'months'].includes(plan.clock)
    || !within(plan.income) || !Array.isArray(plan.amounts) || plan.amounts.length !== 3
    || !plan.amounts.every(v => within(v)) || plan.amounts[1] > 100
    || !Array.isArray(plan.stored) || plan.stored.length !== 3) {
    return 'Check the starting amounts and budget method.';
  }
  for (const [mode, events] of [plan.events, ...plan.stored].entries()) {
    if (!Array.isArray(events) || !events.every(e => validEvent(e, (mode ? mode - 1 : plan.mode) === 1)
      && (mode === 0 || e.field === 'amount'))) return 'Complete each change and check its dates and value.';
    if (events.some(e => {
      const bounds = scheduleBounds(events, e, 360);
      return !bounds || lastEventMonth(e, 360) > bounds.last;
    })) {
      return 'Choose a free period for each change.';
    }
  }
  const path = makeSchedule(plan, months);
  for (const field of ['income', 'amount'] as const) {
    const invalid = path[field].findIndex(x => x < 0);
    const label = field === 'income' ? 'Net income' : ['Budget', 'Budget share', 'Living expenses'][plan.mode];
    if (invalid > 0) return label + ' would fall below zero in month ' + invalid + '. Reduce the decrease or shorten its period.';
    if (path[field].some(x => !Number.isSafeInteger(Math.round(x * 100)))) return 'Check the percentage and frequency. The projection is too large.';
  }
}
