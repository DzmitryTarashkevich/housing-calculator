import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download } from 'lucide-react';
import type { PeriodSnapshot, ScenarioId, SimulationResult } from '../models/types';
import { periodSnapshot } from '../logic/engine';
import { exportToCSV } from '../logic/export';
import { downloadCSV, formatMoney, timelineLabel, timelineMonths } from '../utils/helpers';
import { labels, periodLabel } from '../config/tooltipFormulas';
import { displayNames, scenarioColor } from '../config/constants';

interface DetailedTableProps {
  result: SimulationResult;
  timeUnit: 'year' | 'month';
  exportDisabled?: boolean;
}

interface TooltipData {
  source: SimulationResult;
  unit: DetailedTableProps['timeUnit'];
  id: ScenarioId;
  net: boolean;
  period: PeriodSnapshot;
  rect: DOMRect;
}

function BreakdownTooltip({ data }: { data: TooltipData }) {
  const { source, id, net, period: p, rect } = data;
  const { start, end } = p;
  const closing = source.scenarios[id]!.breakdown[0];
  const items = (values: Record<string, number>) => Object.entries(values).map(([label, value]) => (
    <div key={label} className="flex justify-between gap-2">
      <span>{label}</span>
      <span className={value < 0 ? 'text-danger' : ''}>{formatMoney(value)}</span>
    </div>
  ));
  const breakdown = (values: PeriodSnapshot['changes'] | PeriodSnapshot['sunk']) => items(
    Object.fromEntries(Object.entries(values).filter(([, value]) => value !== 0)
      .map(([key, value]) => [periodLabel(key as keyof typeof labels, p), value])),
  );
  const left = rect.right + 8 + 320 <= window.innerWidth ? rect.right + 8 : rect.left - 328;
  return createPortal(
    <div role="tooltip" id="timeline-tooltip"
      className="work-panel fixed z-[9999] max-h-[95vh] w-80 max-w-[96vw] space-y-1 overflow-auto p-3 text-xs text-ink shadow-xl"
      style={{ top: Math.max(4, Math.min(rect.top, window.innerHeight - 470)), left: Math.max(4, left) }}>
      <strong>{displayNames(source.scenarioList)[id]} · {p.label}</strong>
      {net ? <>
        {!p.months && <>
          <h5 className="font-semibold pt-1">At closing</h5>
          {items({ 'Savings': closing.portfolioStart })}
          {items(closing.homeValueStart ? {
            [end.mortgageBalance ? 'Down Payment' : 'Purchase Price']: closing.downPayment,
            'Buy Closing Costs': closing.buyClosingCosts,
          } : { 'Deposit Paid': closing.depositPaid, 'Agent Fee': closing.agentFee })}
        </>}
        {end.homeValue > 0 && <>
          <h5 className="font-semibold pt-1">Home equity if sold</h5>
          {items({ 'Home Value': end.homeValue, 'Less Debt': end.mortgageBalance,
            'Less Selling Costs': end.sellClosingCosts, 'Less Sale Tax': end.capitalGainsTax })}
        </>}
        <h5 className="font-semibold pt-1">Net Worth Components</h5>
        {items(end.homeValue ? { 'Home Equity': end.equity } : { 'Recoverable Deposit': end.depositAsset })}
        {items({ Portfolio: end.portfolioValue, 'Net Worth': end.netWorth })}
        {p.months > 0 && <>
          <h5 className="font-semibold pt-1">Changes This Period · {p.label}</h5>
          {items({ 'Opening Net Worth': start.netWorth })}
          {breakdown(p.changes)}
          {items({ 'Δ Net Worth': p.deltaNetWorth })}
        </>}
      </> : <>
        <h5 className="font-semibold pt-1">{p.months ? 'This Period Sunk' : 'At closing'}</h5>
        {breakdown(p.sunk)}
        {items({ 'Period Total': p.periodSunk, 'Total Sunk': end.sunkCosts })}
      </>}
    </div>, document.body,
  );
}

export function DetailedTable({ result, timeUnit, exportDisabled }: DetailedTableProps) {
  const [tooltip, setTooltip] = useState<TooltipData | null>(null);
  const active = tooltip?.source === result && tooltip.unit === timeUnit ? tooltip : null;
  const months = timelineMonths(result, timeUnit);
  const names = displayNames(result.scenarioList);
  const metrics = ['netWorth', 'sunkCosts'] as const;
  const hide = () => setTooltip(null);
  useEffect(() => {
    const onScroll = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('#timeline-tooltip')) return;
      setTooltip(null);
    };
    window.addEventListener('scroll', onScroll, true);
    return () => window.removeEventListener('scroll', onScroll, true);
  }, []);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">{timeUnit === 'year' ? 'Yearly' : 'Monthly'} Breakdown</h4>
        <button disabled={exportDisabled || !months.length}
          onClick={() => downloadCSV(exportToCSV(result), `housing-analysis-${new Date().toISOString().split('T')[0]}.csv`)}
          className="control control-secondary">
          <Download size={15} aria-hidden="true" />Export CSV
        </button>
      </div>
      <div className="overflow-x-auto rounded-lg border border-edge">
        <table className="min-w-full text-right text-sm whitespace-nowrap tabular-nums">
          <thead className="bg-soft text-xs uppercase">
            <tr>
              <th scope="col" className="px-4 py-3 text-left">Period</th>
              {metrics.map(metric => result.scenarioList.map(({ id }) => (
                <th key={`${metric}-${id}`} scope="col" className="px-4 py-3" style={{ color: scenarioColor(id) }}>
                  {names[id]} {metric === 'netWorth' ? 'NW' : 'Sunk'}
                </th>
              )))}
            </tr>
          </thead>
          <tbody className="divide-y divide-edge">
            {months.map(t => (
              <tr key={t} className="hover:bg-soft">
                <td className="px-4 py-3 text-left">{timelineLabel(t, timeUnit)}</td>
                {metrics.map(metric => result.scenarioList.map(({ id }) => {
                  const s = result.scenarios[id];
                  const value = s?.[metric][t];
                  const key = `${metric}-${id}`;
                  if (!s || value === undefined) return <td key={key} className="px-4">—</td>;
                  const net = metric === 'netWorth';
                  const show = (cell: HTMLTableCellElement) => {
                    const period = periodSnapshot(s, result.horizonMonths, t, timeUnit === 'month' ? 'monthly' : 'yearly');
                    if (period) setTooltip({ source: result, unit: timeUnit, id, net, period, rect: cell.getBoundingClientRect() });
                  };
                  return (
                    <td key={key} tabIndex={0} className={`cursor-help px-4 py-3 ${net ? '' : 'text-muted'}`}
                      aria-describedby={active?.id === id && active.net === net && active.period.monthEnd === t ? 'timeline-tooltip' : undefined}
                      onMouseEnter={e => show(e.currentTarget)} onFocus={e => show(e.currentTarget)}
                      onMouseLeave={hide} onBlur={hide} onKeyDown={e => { if (e.key === 'Escape') hide(); }}>
                      {formatMoney(value)}
                    </td>
                  );
                }))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {active && <BreakdownTooltip data={active} />}
    </div>
  );
}
