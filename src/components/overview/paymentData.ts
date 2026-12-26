import type { ScenarioId, SimulationResult } from '../../models/types';

export type PaymentUnit = 'money' | 'burden';

export interface PaymentPoint {
  month: number;
  budget?: number;
  payment?: number;
  contribution?: number;
  housing?: number;
  income: number;
  budgetAmount: number;
  burden?: number;
  discipline?: number;
}

export interface OverviewPaymentData {
  domain: [number, number];
  ticks: number[];
  series: Record<ScenarioId, PaymentPoint[]>;
}

const finite = (n: number | undefined): number | undefined =>
  n !== undefined && Number.isFinite(n) ? n : undefined;

// All scenarios share the same 1-based budget schedule and vertical scale.
// A stopped scenario has no payment points after its last funded month.
export function overviewPaymentData(
  result: SimulationResult, ids: ScenarioId[], unit: PaymentUnit,
): OverviewPaymentData {
  const { schedule, horizonMonths } = result;
  const series: OverviewPaymentData['series'] = {};
  let low = 0;
  let high = 0;
  const include = (n: number | undefined) => {
    if (n !== undefined) {
      low = Math.min(low, n);
      high = Math.max(high, n);
    }
  };
  const convert = (n: number | undefined, month: number) => {
    const income = schedule.income[month];
    return finite(unit === 'money' ? n : income > 0 && n !== undefined ? n / income * 100 : undefined);
  };
  for (const id of ids) {
    const history = result.scenarios[id];
    const points: PaymentPoint[] = [];
    // Keep the budget visible throughout the horizon, even after a shortfall.
    for (let month = 1; month <= horizonMonths; month++) {
      const payment = convert(history?.cashFlow[month], month);
      const budget = convert(schedule.budget[month], month);
      const contribution = finite(history?.investContribution[month]);
      const housing = finite(history?.cashFlow[month]);
      const income = schedule.income[month];
      points.push({
        month, budget, payment, contribution, housing, income,
        budgetAmount: schedule.budget[month],
        burden: income > 0 && housing !== undefined ? finite(housing / income * 100) : undefined,
        discipline: history?.breakdown[month]?.investmentDiscipline,
      });
      include(budget);
      include(payment);
    }
    series[id] = points;
  }
  const span = high - low || 1;
  const power = 10 ** Math.floor(Math.log10(span / 4));
  const step = ([1, 2, 2.5, 5, 10].find(n => n * power >= span / 4) ?? 10) * power;
  const min = Math.floor(low / step) * step;
  const max = Math.max(min + step, Math.ceil(high / step) * step);
  const ticks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
  return { domain: [min, max], ticks, series };
}
