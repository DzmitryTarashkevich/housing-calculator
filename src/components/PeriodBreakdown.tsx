import { useState } from 'react';
import type { PeriodGroup, PeriodItem, PeriodMode, PeriodSnapshot, Scenario, ScenarioTimeSeries, SimulationInput, SimulationResult } from '../models/types';
import { waterfallSteps } from '../logic/engine';
import { formatMoney } from '../utils/helpers';
import { PERIOD_COLORS } from '../config/constants';
import { getTooltipData, periodLabel } from '../config/tooltipFormulas';
import { CalculationBreakdownTable } from './CalculationBreakdown';

interface Props {
  snapshot: PeriodSnapshot;
  group: PeriodGroup;
  mode: PeriodMode;
  series: ScenarioTimeSeries;
  scenario: Scenario;
  input: SimulationInput;
  result: SimulationResult;
}

export function PeriodBreakdown({ snapshot: p, group, mode, series, input, result, scenario }: Props) {
  const [selected, setSelected] = useState<PeriodItem>();
  const [hovered, setHovered] = useState<PeriodItem>();
  const bars = waterfallSteps(p, group, mode);
  const active = bars.find(bar => bar.key === selected);
  const preview = bars.find(bar => bar.key === hovered);
  const high = Math.max(0, ...bars.map(bar => bar.to));
  const low = Math.min(0, ...bars.map(bar => bar.to));
  const y = (amount: number) => (high - amount) * 100 / (high - low || 1);
  const cash = group === 'payments';
  const summary = [
    ['Opening Net Worth', p.start.netWorth], ['Δ Net Worth', p.deltaNetWorth], ['Closing Net Worth', p.end.netWorth],
    ['Housing Payments', p.cashFlow], ['Contribution', p.changes.contribution], ['Interest Deduction', p.changes.interestDeduction],
  ] as const;

  return (
    <section className="space-y-3">
      <h3 className="font-semibold">{p.label} Breakdown</h3>
      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm" aria-label={`${p.label} balances`}>
        {summary.map(([label, value]) => (
          <div key={label} className="rounded bg-gray-50 dark:bg-gray-900 p-2">
            <dt className="text-xs text-gray-600 dark:text-gray-300">{label}</dt>
            <dd className={`font-semibold tabular-nums ${value < 0 ? 'text-red-600 dark:text-red-400' : ''}`}>{formatMoney(value)}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm">
        {cash ? 'Housing payments are shown as outflows (negative). Contributions and refunds are separate portfolio movements.'
          : 'Housing payments already reduce the contribution. Gains and sale estimates change net worth without paying cash.'}
        {' '}Select a step to inspect its calculation.
      </p>
      <div aria-label={`${p.label} waterfall`} className="overflow-x-auto">
        <div className="flex py-2">
          {bars.map(({ key, value, from, to }, index) => {
            const last = index === bars.length - 1;
            return (
              <button key={key} aria-pressed={key === selected}
                className="flex-1 min-w-28 rounded text-xs hover:bg-gray-50 dark:hover:bg-gray-700 aria-pressed:ring-2 ring-inset ring-blue-500"
                onMouseEnter={() => setHovered(key)} onMouseLeave={() => setHovered(undefined)}
                onFocus={() => setHovered(key)} onBlur={() => setHovered(undefined)}
                onClick={() => setSelected(key === selected ? undefined : key)}>
                <div className="h-36 my-3 relative">
                  <div className="absolute w-full border-t border-gray-400" style={{ top: `${y(0)}%` }} />
                  {index > 0 && key !== 'endNetWorth' && <div className="absolute -left-1/4 w-1/2 border-t border-dashed border-gray-500"
                    style={{ top: `${y(last ? to : from)}%` }} />}
                  <div className="absolute left-1/4 w-1/2 rounded-sm" style={{
                    top: `${Math.min(y(from), y(to))}%`, height: `${Math.abs(y(from) - y(to))}%`, backgroundColor: PERIOD_COLORS[key],
                  }} />
                </div>
                <div className="min-h-10 px-1">{periodLabel(key, p)}</div>
                <div className={`pb-2 font-semibold tabular-nums ${value < 0 ? 'text-red-600 dark:text-red-400' : ''}`}>{formatMoney(value)}</div>
              </button>
            );
          })}
        </div>
      </div>
      {preview && preview !== active && <div role="tooltip" className="text-sm bg-gray-100 dark:bg-gray-700 rounded p-3">
        <strong>{periodLabel(preview.key, p)} · {formatMoney(preview.value)}</strong>
        <p>{getTooltipData(preview.key, p, input, result, scenario).formula}</p>
      </div>}
      {active && <div className="rounded border border-blue-300 p-3 text-sm">
        <h4 className="font-semibold">{periodLabel(active.key, p)} · {formatMoney(active.value)}</h4>
        <p>{getTooltipData(active.key, p, input, result, scenario).formula}</p>
        <CalculationBreakdownTable step={active} series={series} snapshot={p} result={result} />
        <p className="text-xs mt-1">Totals use unrounded amounts. Individual rows are rounded for display.</p>
      </div>}
      {cash && <details className="text-sm text-gray-600 dark:text-gray-300">
        <summary className="cursor-pointer">Net Cash Flow · {formatMoney(p.netCashFlow)} (legacy, includes non-cash changes)</summary>
        <p>Not spendable cash. Investment gain + home appreciation + scheduled principal + deposit at the full horizon
          {' '}({formatMoney(p.legacyDepositReturn)}) − interest − rent − property tax − insurance − HOA − maintenance.
          Excludes PMI, extra principal and the interest deduction. The deposit is already part of net worth.</p>
      </details>}
    </section>
  );
}
