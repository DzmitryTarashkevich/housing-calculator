import { formatWholeMoney } from '../utils/helpers';
import { cents } from './engine';
import type { PlanEvent, ScenarioId, SimulationInput, SimulationResult } from '../models/types';

export const timelineMetrics = [
  { key: 'netWorth', label: 'Net worth', guidance: 'Higher net worth leads.' },
  { key: 'payments', label: 'Monthly payments', guidance: 'Lower payments leave more budget available.' },
  { key: 'sunk', label: 'Sunk costs', guidance: 'Lower cumulative costs mean less spent without building equity.' },
  { key: 'burden', label: 'Housing burden', guidance: 'Lower share of net income leads.' },
] as const;
export type TimelineMetric = typeof timelineMetrics[number]['key'];
export const flowMetric = (metric: TimelineMetric) => metric === 'payments' || metric === 'burden';

export function timelineValue(result: SimulationResult, id: ScenarioId, metric: TimelineMetric, month: number): number | undefined {
  const series = result.scenarios[id];
  if (!series || series.netWorth[month] === undefined) return;
  if (metric === 'netWorth') return series.netWorth[month];
  if (metric === 'sunk') return series.sunkCosts[month];
  if (!month) return;
  if (metric === 'payments') return series.cashFlow[month];
  const income = result.schedule.income[month];
  return income > 0 ? series.cashFlow[month] / income * 100 : undefined;
}

export function timelineRank(result: SimulationResult, ids: ScenarioId[], metric: TimelineMetric, month: number) {
  const entries = ids.flatMap(id => {
    const value = timelineValue(result, id, metric, month);
    return value === undefined ? [] : [{ id, value }];
  }).sort((a, b) => metric === 'netWorth' ? b.value - a.value : a.value - b.value);
  const first = entries[0];
  const second = entries[1];
  // Compare amounts at the precision used for financial calculations.
  const gap = first && second ? Math.abs(cents(first.value) - cents(second.value)) / 100 : undefined;
  return { entries, first, second, gap };
}

export interface TimelineEvent {
  month: number;
  label: string;
  kind: 'lead' | 'stop' | 'tax' | 'plan';
  id?: ScenarioId;
}

export function timelineEvents(result: SimulationResult, input: SimulationInput, ids: ScenarioId[], metric: TimelineMetric, names: Record<string, string>): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  const end = result.historyLength - 1;
  if (metric === 'netWorth') {
    for (const cross of result.metrics.crossovers) {
      if (ids.includes(cross.winner) && ids.includes(cross.loser)) {
        events.push({ month: Math.round(cross.year * 12), kind: 'lead',
          label: names[cross.winner] + ' overtakes ' + names[cross.loser] });
      }
    }
  }
  let previous: string | undefined;
  for (let month = flowMetric(metric) ? 1 : 0; month <= end; month++) {
    const { first, gap } = timelineRank(result, ids, metric, month);
    if (!first || !gap) continue;
    if (metric !== 'netWorth' && previous && previous !== first.id) {
      events.push({ month, kind: 'lead', label: names[first.id] + [
        ' moves ahead', ' has lower payments', ' has lower sunk costs', ' has lower burden',
      ][timelineMetrics.findIndex(item => item.key === metric)] });
    }
    previous = first.id;
  }
  for (const id of ids) {
    const state = result.availability[id];
    if (state?.status === 'shortfall') {
      events.push({ month: state.month, kind: 'stop', id, label: names[id] + ' stops · ' + state.missing.toFixed(2) + ' zł missing' });
    }
  }
  const taxMonth = input.tax.capitalGainsExemptionAfterYears * 12;
  if (metric === 'netWorth' && taxMonth > 0 && taxMonth <= end && ids.some(id => {
    const b = result.scenarios[id]?.breakdown;
    return b && (b[taxMonth - 1]?.capitalGainsTax ?? 0) > 0 && b[taxMonth]?.capitalGainsTax === 0;
  })) events.push({ month: taxMonth, kind: 'tax', label: 'Sale tax exemption begins' });
  for (const event of input.user.plan?.events ?? []) {
    if (event.start <= end) events.push({ month: event.start, kind: 'plan', label: event.name?.trim() || (event.field === 'income' ? 'Income change' : 'Budget change') });
  }
  return events.sort((a, b) => a.month - b.month);
}

export function timelinePlanRules(events: PlanEvent[], month: number) {
  return events.filter(event => {
    if (month < event.start) return false;
    if (event.kind === 'delta') return month === event.start;
    if (event.until && month > event.until) return false;
    return event.kind !== 'rate' || (month - event.start) % (event.step ?? 1) === 0;
  });
}

const exactCurrency = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN', minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function timelineFormat(value: number | undefined, metric: TimelineMetric = 'netWorth', exact = false) {
  if (value === undefined || !Number.isFinite(value)) return '—';
  if (metric === 'burden') return value.toLocaleString('en', { minimumFractionDigits: exact ? 2 : 1, maximumFractionDigits: exact ? 2 : 1 }) + '%';
  return exact ? exactCurrency.format(value) : formatWholeMoney(value);
}

export function timelineGap(value: number, metric: TimelineMetric, exact: boolean) {
  if (metric === 'burden') return value.toLocaleString('en', { maximumFractionDigits: exact || (value > 0 && value < 0.1) ? 2 : 1 }) + ' pp';
  return timelineFormat(value, 'netWorth', exact || (value > 0 && value < 1));
}

const dashes = ['', '7 3', '2 3', '9 3 2 3'];
export function scenarioDash(result: SimulationResult, id: string) {
  return dashes[Math.max(0, result.scenarioList.findIndex(s => s.id === id)) % dashes.length];
}
