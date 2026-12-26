import { useMemo, useState } from 'react';
import { ArrowLeftRight, ChevronLeft, ChevronRight, Download } from 'lucide-react';
import type { SimulationInput, SimulationResult } from '../models/types';
import { ScenarioMarker } from './timeline/ScenarioMarker';
import { displayNames, scenarioColor } from '../config/constants';
import { comparePair } from '../logic/comparison';
import { exportToCSV } from '../logic/export';
import { burdenThresholds, getAffordabilityStatus } from '../logic/engine';
import { flowMetric, scenarioDash, timelineEvents, timelineFormat, timelineGap, timelineMetrics, timelineRank, timelineValue, type TimelineMetric } from '../logic/timeline';
import { downloadCSV, formatMoney, timelineLabel } from '../utils/helpers';
import { DetailedTable } from './DetailedTable';
import { HelpTooltip } from './ui/HelpTooltip';
import { Modal } from './ui/Modal';
import { usePaymentUnit } from './paymentUnit';
import { PaymentUnitSwitch } from './PaymentUnitSwitch';
import { TimelinePlot } from './timeline/TimelinePlot';
import { TimelineDetail, type TimelineDetailSelection } from './timeline/TimelineDetail';

interface ChartsProps {
  result: SimulationResult;
  timeUnit: 'year' | 'month';
  exportDisabled?: boolean;
  input: SimulationInput;
  onAnalysis: (id: string, t: number) => void;
}

function GapExplanation({ result, first, second, month, names, onClose }: {
  result: SimulationResult; first: string; second: string; month: number;
  names: Record<string, string>; onClose: () => void;
}) {
  const pair = comparePair(result, first, second, month);
  if (!pair) return null;
  const signed = (n: number) => (n > 0 ? '+' : '') + formatMoney(n);
  return <Modal title="Net worth gap" className="max-h-[90dvh] max-w-lg overflow-hidden" onClose={onClose}>
    <header className="dialog-heading">
      <h2 className="font-semibold">Net worth gap · {timelineLabel(pair.at, 'month')}</h2>
      <button className="control control-quiet" onClick={onClose}>Close</button>
    </header>
    <div className="max-h-[70dvh] overflow-y-auto p-4 text-sm">
      <p className="mb-3 text-muted">Positive amounts favour {names[first]}. Negative amounts favour {names[second]}.</p>
      <dl className="divide-y divide-edge tabular-nums">
        {pair.drivers.map(d => <div key={d.label} className="flex justify-between gap-3 py-1.5">
          <dt>{d.label}</dt><dd className="shrink-0">{signed(d.amount)}</dd>
        </div>)}
        <div className="flex justify-between gap-3 pt-2 font-semibold"><dt>Net worth gap</dt><dd>{signed(pair.gap)}</dd></div>
      </dl>
      {pair.at < month && <p className="mt-2 text-caution">Both scenarios have results only through month {pair.last}.</p>}
    </div>
  </Modal>;
}

export function Charts({ result, timeUnit, exportDisabled, input, onAnalysis }: ChartsProps) {
  const [tab, setTab] = useState<Exclude<TimelineMetric, 'burden'>>('netWorth');
  const [unit] = usePaymentUnit();
  const [showZones, setShowZones] = useState(false);
  const metric = tab === 'payments' && unit === 'burden' ? 'burden' : tab;
  const [pairMode, setPairMode] = useState(false);
  const [pairIds, setPairIds] = useState<[string, string]>(['', '']);
  const [month, setMonth] = useState(0);
  const [exact, setExact] = useState(false);
  const [selection, setSelection] = useState<{ source: SimulationResult; data: TimelineDetailSelection } | null>(null);
  const [gapOpen, setGapOpen] = useState(false);
  const names = useMemo(() => displayNames(result.scenarioList), [result]);
  const allIds = useMemo(() => result.scenarioList.filter(s => result.scenarios[s.id]).map(s => s.id), [result]);
  const listedIds = useMemo(() => result.scenarioList.map(s => s.id), [result]);
  const canPair = allIds.length > 1;
  const a = allIds.includes(pairIds[0]) ? pairIds[0] : allIds[0];
  const b = allIds.includes(pairIds[1]) && pairIds[1] !== a ? pairIds[1] : allIds.find(id => id !== a);
  const paired = pairMode && canPair && !!a && !!b;
  const ids = useMemo(() => paired ? [a, b!] : listedIds, [paired, a, b, listedIds]);
  const end = result.historyLength - 1;
  const start = flowMetric(metric) && end > 0 ? 1 : 0;
  const at = Math.max(start, Math.min(end, month));
  const events = useMemo(() => timelineEvents(result, input, ids, metric, names), [result, input, ids, metric, names]);
  const rank = timelineRank(result, ids, metric, at);
  const info = timelineMetrics.find(m => m.key === metric)!;
  const outcome = !rank.first ? (metric === 'burden' && at && !result.schedule.income[at] ? 'No income · percentage unavailable' : 'No funded data')
    : !rank.second ? 'Only ' + names[rank.first.id] + ' has data'
    : !rank.gap ? 'Tie · ' + names[rank.first.id] + ' and ' + names[rank.second.id]
    : names[rank.first.id] + (metric === 'netWorth' ? ' leads ' : ' has a lower value than ') + names[rank.second.id] + ' by ' + timelineGap(rank.gap, metric, exact);

  function changePair(side: 0 | 1, id: string) {
    if (side === 0) setPairIds(id === b ? [b!, a] : [id, b!]);
    else setPairIds(id === a ? [b!, a] : [a, id]);
  }
  function changeMetric(next: typeof tab) {
    setTab(next);
    if (next === 'payments' && month === 0 && end > 0) setMonth(1);
  }
  if (end < 0 || !allIds.length) return null;
  return <div className="space-y-4">
    <section className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {canPair && <select aria-label="Show on timeline" className="field-control max-w-full px-2 text-sm"
            value={paired ? 'pair' : 'all'} onChange={e => setPairMode(e.target.value === 'pair')}>
            <option value="all">All scenarios</option><option value="pair">Compare two</option>
          </select>}
          {paired && <>
            <select aria-label="First scenario" className="field-control max-w-48 px-2 text-sm" value={a} onChange={e => changePair(0, e.target.value)}>
              {allIds.map(id => <option key={id} value={id}>{names[id]}</option>)}
            </select>
            <ArrowLeftRight size={15} className="text-muted" aria-hidden="true"/>
            <select aria-label="Second scenario" className="field-control max-w-48 px-2 text-sm" value={b} onChange={e => changePair(1, e.target.value)}>
              {allIds.map(id => <option key={id} value={id}>{names[id]}</option>)}
            </select>
          </>}
        </div>
        <div role="group" aria-label="Timeline metric" className="segments">
          {timelineMetrics.map(m => m.key !== 'burden' && <button key={m.key} className="segment" aria-pressed={tab === m.key} onClick={() => changeMetric(m.key)}>{m.label}</button>)}
        </div>
      </div>
      <div role="group" aria-label="Scenario legend" className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        {ids.map(id => <span key={id} className="inline-flex items-center gap-1.5">
          <svg width="20" height="8" aria-hidden="true"><line x1="0" x2="20" y1="4" y2="4" stroke={scenarioColor(id)} strokeWidth="2.5" strokeDasharray={scenarioDash(result, id)}/></svg>
          {names[id]}{!result.scenarios[id] && ' · no history'}
        </span>)}
        {flowMetric(metric) && <span className="inline-flex items-center gap-1.5"><i className="w-5 border-t-2 border-dashed border-[var(--finance-budget)]"/>Budget</span>}
        {tab === 'payments' ? <div className="inline-flex items-center gap-1">
          <label className="inline-flex min-h-7 cursor-pointer items-center gap-1.5 text-ink">
            <input type="checkbox" checked={showZones} onChange={event => setShowZones(event.target.checked)}/>
            Housing burden zones
          </label>
          <HelpTooltip label="Housing burden zones" content={<div className="space-y-1">
            <p className="mb-2">Housing payments as a share of each month’s net income</p>
            <p className="flex justify-between"><strong className="inline-flex items-center gap-1.5 text-(--burden-safe-ink)"><i aria-hidden="true" className="size-2 rounded-xs bg-(--burden-safe)" />Safe</strong> Below {burdenThresholds.moderate}%</p>
            <p className="flex justify-between"><strong className="inline-flex items-center gap-1.5 text-(--burden-moderate-ink)"><i aria-hidden="true" className="size-2 rounded-xs bg-(--burden-moderate)" />Moderate</strong> {burdenThresholds.moderate}% to under {burdenThresholds.risky}%</p>
            <p className="flex justify-between"><strong className="inline-flex items-center gap-1.5 text-(--burden-risky-ink)"><i aria-hidden="true" className="size-2 rounded-xs bg-(--burden-risky)" />Risky</strong> {burdenThresholds.risky}% and above</p>
          </div>}/>
        </div> : <span>{info.guidance}</span>}
        {tab === 'payments' && <PaymentUnitSwitch label="Timeline payment units" className="ml-auto"/>}
      </div>
      <TimelinePlot result={result} ids={ids} names={names} metric={metric} timeUnit={timeUnit} month={at} onMonth={setMonth} showZones={showZones} pair={paired}/>
      {events.length > 0 && <div aria-label="Timeline events" className="mt-2 flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
        {events.map((event, i) => <button key={i} className={`control control-secondary min-h-7 text-xs ${event.kind === 'stop' ? 'text-caution' : 'text-accent'}`}
          onClick={() => {
            setMonth(Math.min(end, Math.max(start, event.month)));
            if (event.kind === 'stop' && event.id) {
              const last = (result.scenarios[event.id]?.netWorth.length ?? 1) - 1;
              setSelection({ source: result, data: { id: event.id, month: last, metric } });
            }
          }}>
          {timelineLabel(event.month, 'month')} · {event.label}
        </button>)}
      </div>}
    </section>
    <section className="border-t border-edge pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button className="control control-secondary px-1.5" aria-label="Previous month" disabled={at <= start} onClick={() => setMonth(at - 1)}><ChevronLeft size={17}/></button>
          <strong className="text-sm">{timelineLabel(at, 'month')}{at > 0 && at % 12 === 0 ? ' · Year ' + at / 12 : ''}</strong>
          <button className="control control-secondary px-1.5" aria-label="Next month" disabled={at >= end} onClick={() => setMonth(at + 1)}><ChevronRight size={17}/></button>
        </div>
        <p role="status" className="text-sm font-semibold">
          {rank.first && !!rank.gap && <ScenarioMarker id={rank.first.id} />}{outcome}
        </p>
      </div>
      <input type="range" min={start} max={Math.max(start, end)} value={at} aria-label="Selected month"
        aria-valuetext={timelineLabel(at, 'month')} className="my-2 block h-5 w-full cursor-pointer"
        onChange={e => setMonth(e.target.valueAsNumber)}/>
      <div className="overflow-x-auto">
        <table className="w-full text-right text-sm tabular-nums">
          <thead className="text-xs text-muted"><tr>
            <th scope="col" className="py-2 text-left">Metric</th>
            {ids.map(id => <th key={id} scope="col" className="min-w-28 px-2 py-2">
              <ScenarioMarker id={id} />{names[id]}
            </th>)}
          </tr></thead>
          <tbody className="divide-y divide-edge">
            {timelineMetrics.map(m => <tr key={m.key} className={m.key === metric ? 'bg-soft' : ''}>
              <th scope="row" className="py-1.5 text-left font-medium">{m.label}</th>
              {ids.map(id => {
                const value = timelineValue(result, id, m.key, at);
                return <td key={id} className="px-2 py-1">
                  {value === undefined ? <span className="text-muted">—</span> : <button
                    className="control control-quiet min-h-7 px-1.5 text-ink underline decoration-edge underline-offset-2"
                    aria-label={names[id] + ' · ' + m.label + ' · ' + timelineLabel(at, 'month')}
                    onClick={() => setSelection({ source: result, data: { id, month: at, metric: m.key } })}>
                    {timelineFormat(value, m.key, exact)}
                    {tab === 'payments' && m.key === 'burden' && <span className="ml-1.5 inline-block capitalize" style={{ color: `var(--burden-${getAffordabilityStatus(value)}-ink)` }}>{getAffordabilityStatus(value)}</span>}
                  </button>}
                </td>;
              })}
            </tr>)}
          </tbody>
        </table>
      </div>
      {ids.filter(id => !result.scenarios[id]).map(id => {
        const state = result.availability[id];
        return <p key={id} className="mt-1 text-xs text-caution">{names[id]} · {state?.status === 'insufficient'
          ? 'Could not start. Required ' + formatMoney(state.required) + ' · missing ' + formatMoney(state.missing)
          : 'No history available'}</p>;
      })}
      {at > 0 && <p className="mt-2 text-xs text-muted">Net income {timelineFormat(result.schedule.income[at], 'netWorth', exact)} · Housing & investing budget {timelineFormat(result.schedule.budget[at], 'netWorth', exact)}
        {result.schedule.short[at] > 0 ? ' · Living expenses from portfolio ' + timelineFormat(result.schedule.short[at], 'netWorth', exact) : ''}
        {metric === 'burden' && !result.schedule.income[at] ? ' · Housing burden is unavailable without income.' : ''}
      </p>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <button className="control control-edit" onClick={() => setExact(!exact)}>{exact ? 'Round to whole zł' : 'Show exact amounts'}</button>
        <div className="flex flex-wrap gap-2">
          {ids.length === 2 && metric === 'netWorth' && rank.gap !== undefined && <button className="control control-secondary" onClick={() => setGapOpen(true)}>Explain net worth gap</button>}
          <button className="control control-secondary" disabled={exportDisabled} onClick={() => downloadCSV(exportToCSV(result), 'housing-analysis-' + new Date().toISOString().slice(0, 10) + '.csv')}>
            <Download size={15}/> Export CSV
          </button>
        </div>
      </div>
      <details className="mt-3 border-t border-edge pt-2">
        <summary className="cursor-pointer text-sm font-medium text-accent">Exact data table</summary>
        <div className="mt-3"><DetailedTable result={result} timeUnit={timeUnit} exportDisabled={exportDisabled} embedded onAnalysis={onAnalysis}/></div>
      </details>
    </section>
    {selection?.source === result && <TimelineDetail result={result} input={input} selection={selection.data}
      previous={exportDisabled} onClose={() => setSelection(null)} onAnalysis={onAnalysis}/>}
    {gapOpen && ids.length === 2 && <GapExplanation result={result} first={ids[0]} second={ids[1]} month={at} names={names} onClose={() => setGapOpen(false)}/>}
  </div>;
}
