import type { SimulationResult, ScenarioId } from '../models/types';
import { cents, periodSnapshot } from './engine';

export function costAtStart(result: SimulationResult, id: ScenarioId) {
  const availability = result.availability[id];
  if (availability?.status === 'insufficient') return availability.required;
  const start = result.scenarios[id]?.breakdown[0];
  if (start) return start.downPayment + start.buyClosingCosts + start.depositPaid + start.agentFee;
}

export function comparableIds(result: SimulationResult) {
  const started = result.scenarioList.filter(s => result.scenarios[s.id]).map(s => s.id);
  return [...new Set([...result.metrics.ranking, ...started])];
}

export function comparePair(result: SimulationResult, first: ScenarioId, second: ScenarioId, month?: number) {
  const a = result.scenarios[first];
  const b = result.scenarios[second];
  if (!a || !b || first === second) return;
  const last = Math.min(a.netWorth.length, b.netWorth.length) - 1;
  const at = Math.max(0, Math.min(last, month ?? last));
  const history = Array.from({ length: last + 1 }, (_, t) => (cents(a.netWorth[t]) - cents(b.netWorth[t])) / 100);
  const left = periodSnapshot(a, result.horizonMonths, at, 'monthly', 'cumulative')!;
  const right = periodSnapshot(b, result.horizonMonths, at, 'monthly', 'cumulative')!;
  const diff = (key: keyof typeof left.changes) => left.changes[key] - right.changes[key];
  const drivers = [
    { label: 'Starting net worth', amount: left.start.netWorth - right.start.netWorth },
    { label: 'Home price change', amount: diff('homeAppreciation') },
    { label: 'Debt paid down', amount: diff('debtReduction') },
    { label: 'Net deposits into portfolio', amount: diff('contribution') },
    { label: 'Investment gains', amount: diff('investmentGain') },
    { label: 'Interest tax savings', amount: diff('interestDeduction') },
    { label: 'Change in sale costs & tax', amount: diff('sellingCostImpact') + diff('saleTaxImpact') },
    { label: 'Change in rental deposit', amount: diff('depositChange') },
    { label: 'Portfolio rounding', amount: diff('portfolioRounding') },
  ].filter(row => cents(row.amount) !== 0).sort((x, y) => Math.abs(y.amount) - Math.abs(x.amount));
  const gap = history[at];
  const adjustment = cents(gap) - drivers.reduce((sum, item) => sum + cents(item.amount), 0);
  if (adjustment) drivers.push({ label: 'Display rounding', amount: adjustment / 100 });
  const events = result.metrics.crossovers.filter(({winner, loser}) =>
    (winner === first && loser === second) || (winner === second && loser === first));
  return { last, at, history, gap, drivers, events, left: left.end.netWorth, right: right.end.netWorth };
}
