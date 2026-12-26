import { useLayoutEffect, useRef, useState } from 'react';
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
  const calculation = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<PeriodItem>();
  const [hovered, setHovered] = useState<PeriodItem>();
  useLayoutEffect(() => {
    if (selected) calculation.current?.scrollIntoView?.({ block: 'nearest' });
  }, [selected]);
  const bars = waterfallSteps(p, group, mode);
  const active = bars.find(bar => bar.key === selected);
  const preview = bars.find(bar => bar.key === hovered);
  const high = Math.max(0, ...bars.map(bar => bar.to));
  const low = Math.min(0, ...bars.map(bar => bar.to));
  const y = (amount: number) => (high - amount) * 100 / (high - low || 1);
  const cash = group === 'payments';
  const summary = [
    ['Opening Net Worth', p.start.netWorth], ['Δ Net Worth', p.deltaNetWorth], ['Closing Net Worth', p.end.netWorth],
    ['Housing Payments', p.cashFlow, PERIOD_COLORS.housingOutflow],
    ['Net portfolio deposits', p.changes.contribution, PERIOD_COLORS.contribution],
    ['Interest tax savings', p.changes.interestDeduction],
  ] as const;

  return (
    <section className="space-y-3 border-t border-edge pt-4">
      <h3 className="font-semibold">{p.label} Breakdown</h3>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-edge bg-edge text-sm sm:grid-cols-3" aria-label={`${p.label} balances`}>
        {summary.map(([label, value, color]) => (
          <div key={label} className="bg-soft px-3 py-2">
            <dt className="flex items-center gap-1.5 text-xs text-muted">
              {color && <span aria-hidden="true" className="size-2 shrink-0 rounded-xs" style={{ backgroundColor: color }} />}
              {label}
            </dt>
            <dd className={`font-semibold tabular-nums ${value < 0 ? 'text-caution' : ''}`}>{formatMoney(value)}</dd>
          </div>
        ))}
      </dl>
      <p className="text-[0.8125rem] leading-5 text-muted">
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
                className="min-w-28 flex-1 cursor-pointer rounded-md text-xs ring-accent ring-inset hover:bg-soft focus-visible:-outline-offset-2 aria-pressed:bg-accent-soft aria-pressed:ring-2"
                onMouseEnter={() => setHovered(key)} onMouseLeave={() => setHovered(undefined)}
                onFocus={() => setHovered(key)} onBlur={() => setHovered(undefined)}
                onClick={() => setSelected(key === selected ? undefined : key)}>
                <div className="h-36 my-3 relative">
                  <div className="absolute w-full border-t border-edge" style={{ top: `${y(0)}%` }} />
                  {index > 0 && key !== 'endNetWorth' && <div className="absolute -left-1/4 w-1/2 border-t border-dashed border-muted"
                    style={{ top: `${y(last ? to : from)}%` }} />}
                  <div className="absolute left-1/4 w-1/2 rounded-sm" style={{
                    top: `${Math.min(y(from), y(to))}%`, height: `${Math.abs(y(from) - y(to))}%`, backgroundColor: PERIOD_COLORS[key],
                  }} />
                </div>
                <div className="min-h-10 px-1">{periodLabel(key, p)}</div>
                <div className={`pb-2 font-semibold tabular-nums ${!cash && value < 0 ? 'text-caution' : ''}`}>{formatMoney(value)}</div>
              </button>
            );
          })}
        </div>
      </div>
      {preview && !active && <div role="tooltip" className="rounded-lg bg-soft p-3 text-sm">
        <strong>{periodLabel(preview.key, p)} · {formatMoney(preview.value)}</strong>
        <p>{getTooltipData(preview.key, p, input, result, scenario).formula}</p>
      </div>}
      {active && <div ref={calculation} className="scroll-m-3 rounded-lg border border-edge p-3 text-sm">
        <h4 className="font-semibold">{periodLabel(active.key, p)} · {formatMoney(active.value)}</h4>
        <p>{getTooltipData(active.key, p, input, result, scenario).formula}</p>
        <CalculationBreakdownTable step={active} series={series} snapshot={p} result={result} />
        <p className="mt-1 text-xs text-muted">Totals use unrounded amounts. Individual rows are rounded for display.</p>
      </div>}
      {cash && <details className="text-sm text-muted">
        <summary className="cursor-pointer">Net Cash Flow · {formatMoney(p.netCashFlow)} (legacy, includes non-cash changes)</summary>
        <p>Not spendable cash. Investment gain + home appreciation + scheduled principal + deposit at the full horizon
          {' '}({formatMoney(p.legacyDepositReturn)}) − interest − rent − property tax − insurance − HOA − maintenance.
          Excludes PMI, extra principal and the interest deduction. The deposit is already part of net worth.</p>
      </details>}
    </section>
  );
}
