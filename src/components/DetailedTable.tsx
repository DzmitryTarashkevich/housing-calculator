import { useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { ChartNoAxesCombined, Download, X } from 'lucide-react';
import { timelineFormat } from '../logic/timeline';
import type { PeriodSnapshot, ScenarioId, SimulationResult } from '../models/types';
import { periodSnapshot } from '../logic/engine';
import { exportToCSV } from '../logic/export';
import { downloadCSV, formatMoney, timelineLabel, timelineMonths } from '../utils/helpers';
import { labels, periodLabel } from '../config/tooltipFormulas';
import { displayNames, scenarioColor } from '../config/constants';
import { Modal } from './ui/Modal';

interface DetailedTableProps {
  result: SimulationResult;
  timeUnit: 'year' | 'month';
  exportDisabled?: boolean;
  embedded?: boolean;
  onAnalysis?: (id: string, t: number) => void;
}

interface BreakdownData {
  source: SimulationResult;
  unit: DetailedTableProps['timeUnit'];
  id: ScenarioId;
  net: boolean;
  period: PeriodSnapshot;
}

type TooltipData = BreakdownData & { rect: DOMRect; cell: HTMLTableCellElement };
type Position = { row: number; col: number };

function Breakdown({ data }: { data: BreakdownData }) {
  const { source, id, net, period: p } = data;
  const { start, end } = p;
  const closing = source.scenarios[id]!.breakdown[0];
  const items = (values: Record<string, number>) => Object.entries(values).map(([label, value]) => (
    <div key={label} className="flex justify-between gap-3">
      <span>{label}</span>
      <span className={value < 0 ? 'text-danger' : ''}>{formatMoney(value)}</span>
    </div>
  ));
  const breakdown = (values: PeriodSnapshot['changes'] | PeriodSnapshot['sunk']) => items(
    Object.fromEntries(Object.entries(values).filter(([, value]) => value !== 0)
      .map(([key, value]) => [periodLabel(key as keyof typeof labels, p), value])),
  );
  return (
    <div className="space-y-1 tabular-nums [overflow-wrap:anywhere]">
      {net ? <>
        {!p.months && <>
          <h5 className="font-semibold pt-1">At closing</h5>
          {items({ Savings: closing.portfolioStart })}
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
    </div>
  );
}

function breakdownTitle(data: BreakdownData) {
  return `${displayNames(data.source.scenarioList)[data.id]} · ${data.period.label} · ${data.net ? 'Net Worth' : 'Sunk Costs'}`;
}

function BreakdownTooltip({ data, previous, onLeave }: { data: TooltipData; previous?: boolean; onLeave: () => void }) {
  const { rect } = data;
  const left = rect.right + 320 <= window.innerWidth ? rect.right : rect.left - 320;
  const top = Math.max(4, Math.min(rect.top, window.innerHeight - 470));
  return createPortal(
    <div role="tooltip" id="timeline-tooltip" onMouseLeave={onLeave}
      className="work-panel fixed z-[9999] w-80 max-w-[calc(100vw-8px)] space-y-1 overflow-auto p-3 text-xs text-ink shadow-xl"
      style={{ top, left: Math.max(4, Math.min(left, window.innerWidth - 324)), maxHeight: `calc(100vh - ${top + 4}px)` }}>
      <strong>{breakdownTitle(data)}</strong>
      {previous && <p className="text-caution">Previous results</p>}
      <Breakdown data={data} />
    </div>, document.body,
  );
}

export function DetailedTable({ result, timeUnit, exportDisabled, embedded, onAnalysis }: DetailedTableProps) {
  const [tooltip, setTooltip] = useState<TooltipData | null>(null);
  const [selected, setSelected] = useState<BreakdownData | null>(null);
  const [position, setPosition] = useState<Position>({ row: 0, col: 0 });
  const tableRef = useRef<HTMLTableElement>(null);
  const returnFocus = useRef<HTMLTableCellElement | null>(null);
  const active = tooltip?.source === result && tooltip.unit === timeUnit ? tooltip : null;
  const dialog = selected?.source === result && selected.unit === timeUnit ? selected : null;
  const months = timelineMonths(result, timeUnit);
  const names = displayNames(result.scenarioList);
  const columns = (['netWorth', 'sunkCosts'] as const).flatMap(metric =>
    result.scenarioList.map(({ id }) => ({ metric, id })));
  const currentColumn = columns[position.col];
  const currentMonth = months[position.row];
  const validPosition = currentColumn && currentMonth !== undefined
    && result.scenarios[currentColumn.id]?.[currentColumn.metric][currentMonth] !== undefined;
  const firstColumn = columns.findIndex(({ id, metric }) =>
    result.scenarios[id]?.[metric][months[0]] !== undefined);
  const tabPosition = validPosition ? position : { row: 0, col: firstColumn };
  const incomplete = result.scenarioList.filter(({ id }) =>
    (result.scenarios[id]?.netWorth.length ?? 0) < result.historyLength);

  useLayoutEffect(() => {
    if (!selected && returnFocus.current) {
      returnFocus.current.focus();
      returnFocus.current = null;
    }
  }, [selected]);

  useLayoutEffect(() => {
    if (!active) return;
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') setTooltip(null);
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [active]);

  useLayoutEffect(() => {
    const dismiss = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('#timeline-tooltip')) return;
      setTooltip(previous => previous?.cell === document.activeElement
        ? { ...previous, rect: previous.cell.getBoundingClientRect() } : null);
    };
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, []);

  function getData(row: number, col: number): BreakdownData | null {
    const column = columns[col];
    const t = months[row];
    if (!column || t === undefined) return null;
    const series = result.scenarios[column.id];
    const period = series && periodSnapshot(series, result.horizonMonths, t, timeUnit === 'month' ? 'monthly' : 'yearly');
    return period ? { source: result, unit: timeUnit, id: column.id, net: column.metric === 'netWorth', period } : null;
  }

  function show(cell: HTMLTableCellElement, row: number, col: number) {
    const data = getData(row, col);
    if (data) setTooltip({ ...data, cell, rect: cell.getBoundingClientRect() });
  }

  function open(cell: HTMLTableCellElement, row: number, col: number) {
    const data = getData(row, col);
    if (!data) return;
    returnFocus.current = cell;
    setTooltip(null);
    setSelected(data);
  }

  function navigate(event: ReactKeyboardEvent<HTMLTableCellElement>, row: number, col: number) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      open(event.currentTarget, row, col);
      return;
    }
    if (event.key === 'Escape') { setTooltip(null); return; }
    const moves: Record<string, Position> = {
      ArrowUp: { row: -1, col: 0 }, ArrowDown: { row: 1, col: 0 },
      ArrowLeft: { row: 0, col: -1 }, ArrowRight: { row: 0, col: 1 },
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    let r = row + move.row;
    let c = col + move.col;
    while (r >= 0 && r < months.length && c >= 0 && c < columns.length) {
      const cell = tableRef.current?.querySelector<HTMLTableCellElement>(`[data-row="${r}"][data-col="${c}"]`);
      if (cell) { cell.focus(); return; }
      r += move.row;
      c += move.col;
    }
  }

  return (
    <div>
      {!embedded && <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{timeUnit === 'year' ? 'Yearly' : 'Monthly'} Breakdown</h3>
        <button disabled={exportDisabled || !months.length}
          onClick={() => downloadCSV(exportToCSV(result), `housing-analysis-${new Date().toISOString().split('T')[0]}.csv`)}
          className="control control-secondary">
          <Download size={15} aria-hidden="true" />Export CSV
        </button>
      </div>}
      <p className="mb-2 text-xs text-muted">
        Use arrow keys to explore. Click or press Enter for details.
        {' '}Partial years show the last paid month. CSV includes every month.
        {' '}— means no result for that scenario in the period.
        {incomplete.length > 0 && <> {incomplete.map(({ id }) => {
          const state = result.availability[id];
          const reason = state?.status === 'insufficient' ? 'could not start'
            : state?.status === 'shortfall' ? `stopped in month ${state.month}` : 'no history';
          return `${names[id]} ${reason}`;
        }).join('. ')}.</>}
      </p>
      <div className="max-h-96 overflow-auto rounded-lg border border-edge">
        <table ref={tableRef} className="min-w-full text-right text-sm whitespace-nowrap tabular-nums">
          <thead className="text-xs">
            <tr>
              <th scope="col" className="sticky left-0 top-0 z-30 bg-soft px-3 py-2 text-left">Period</th>
              {columns.map(({ metric, id }) => (
                <th key={`${metric}-${id}`} scope="col" className="sticky top-0 z-20 min-w-32 max-w-60 bg-soft px-3 py-2 whitespace-normal [overflow-wrap:anywhere]">
                  <span className="mr-1.5 inline-block size-2 rounded-full" style={{ backgroundColor: scenarioColor(id) }} aria-hidden="true" />
                  {names[id]} {metric === 'netWorth' ? 'Net Worth' : 'Sunk Costs'}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-edge">
            {months.map((t, row) => (
              <tr key={t} className="hover:bg-soft">
                <th scope="row" className="sticky left-0 z-10 bg-panel px-3 py-2 text-left font-medium">{timelineLabel(t, timeUnit)}</th>
                {columns.map(({ metric, id }, col) => {
                  const value = result.scenarios[id]?.[metric][t];
                  const key = `${metric}-${id}`;
                  if (value === undefined) return <td key={key} className="px-3 py-2 text-muted">—</td>;
                  const described = active?.id === id && active.net === (metric === 'netWorth') && active.period.monthEnd === t;
                  return (
                    <td key={key} data-row={row} data-col={col}
                      tabIndex={tabPosition.row === row && tabPosition.col === col ? 0 : -1}
                      aria-label={`${names[id]}, ${metric === 'netWorth' ? 'Net Worth' : 'Sunk Costs'}, ${timelineLabel(t, timeUnit)}, ${formatMoney(value)}`}
                      aria-haspopup="dialog"
                      aria-describedby={described ? 'timeline-tooltip' : undefined}
                      className="scroll-mt-10 scroll-ml-20 cursor-pointer px-3 py-2 focus:outline-2 focus:-outline-offset-2 focus:outline-accent"
                      onMouseEnter={e => {
                        if (tableRef.current?.contains(document.activeElement) && document.activeElement !== e.currentTarget) return;
                        show(e.currentTarget, row, col);
                      }}
                      onMouseLeave={e => {
                        if (e.relatedTarget instanceof Node && document.getElementById('timeline-tooltip')?.contains(e.relatedTarget)) return;
                        if (active?.cell === e.currentTarget && document.activeElement !== e.currentTarget) setTooltip(null);
                      }}
                      onFocus={e => { setPosition({ row, col }); show(e.currentTarget, row, col); }}
                      onBlur={() => setTooltip(null)}
                      onClick={e => open(e.currentTarget, row, col)}
                      onKeyDown={e => navigate(e, row, col)}>
                      {timelineFormat(value, 'netWorth', true)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {active && <BreakdownTooltip data={active} previous={exportDisabled} onLeave={() => {
        if (document.activeElement !== active.cell) setTooltip(null);
      }} />}
      {dialog && <Modal title={breakdownTitle(dialog)} className="max-w-md overflow-hidden"
        onClose={() => setSelected(null)}>
        <div className="flex max-h-[85dvh] flex-col">
          <header className="dialog-heading">
            <h2 className="font-semibold [overflow-wrap:anywhere]">{breakdownTitle(dialog)}</h2>
            <button autoFocus onClick={() => setSelected(null)} aria-label="Close breakdown" className="control control-quiet">
              <X size={18} aria-hidden="true" />
            </button>
          </header>
          <div tabIndex={0} role="region" aria-label="Cell breakdown details"
            className="overflow-y-auto p-4 text-sm focus:outline-accent">
            {exportDisabled && <p className="mb-2 text-caution">Previous results</p>}
            <Breakdown data={dialog} />
          </div>
          {onAnalysis && <footer className="border-t border-edge px-4 py-2">
            <button className="control control-edit" onClick={() => {
              setSelected(null);
              onAnalysis(dialog.id, dialog.period.monthEnd);
            }}><ChartNoAxesCombined size={16}/> View analysis</button>
          </footer>}
        </div>
      </Modal>}
    </div>
  );
}
