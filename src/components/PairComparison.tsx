import { useId, useState } from 'react';
import { ArrowLeftRight, X } from 'lucide-react';
import type { SimulationResult } from '../models/types';
import { cents } from '../logic/engine';
import { comparePair, comparableIds } from '../logic/comparison';
import { displayNames, scenarioColor } from '../config/constants';
import { formatCurrencyShort, formatMoney, timelineLabel } from '../utils/helpers';
import { Modal } from './ui/Modal';

const signed = (amount: number) => (amount > 0 ? '+' : '') + formatMoney(amount);

function GapChart({ values, month, first, second }: { values: number[]; month: number; first: string; second: string }) {
  const gradient = useId();
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const x = (n: number) => n * 600 / (values.length - 1);
  const y = (v: number) => max === min ? 50 : 8 + (max - v) * 84 / (max - min);
  const path = values.map((v, i) => (i ? 'L' : 'M') + x(i) + ',' + y(v)).join(' ');
  const ticks = [max, 0, min].filter((v, i, all) =>
    all.indexOf(v) === i && (!v || Math.abs(y(v) - y(0)) >= 15));
  return <div className="relative ml-13">
    {ticks.map(v => <span className="absolute right-full mr-2 w-max -translate-y-1/2 text-[0.6875rem] whitespace-nowrap text-muted"
      key={v} style={{ top: y(v) + '%' }}>{v > 0 && '+'}{formatCurrencyShort(v)}</span>)}
    <svg viewBox="0 0 600 100" preserveAspectRatio="none" aria-hidden="true" className="h-24 w-full overflow-visible">
      <defs>
        <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="100">
          <stop offset={y(0) / 100} stopColor={first} />
          <stop offset={y(0) / 100} stopColor={second} />
        </linearGradient>
      </defs>
      <path d={path + 'L600,' + y(0) + 'L0,' + y(0) + 'Z'} fill={`url(#${gradient})`} opacity=".13"/>
      <path d={`M0,${y(0)} H600`} stroke="var(--app-muted)" strokeDasharray="4 4" />
      <path d={path} fill="none" stroke={`url(#${gradient})`} strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      <path d={`M${x(month)},0 V100`} stroke="currentColor" />
      <circle cx={x(month)} cy={y(values[month])} r="4" fill="currentColor" stroke="var(--app-panel)" strokeWidth="2" />
    </svg>
  </div>;
}

export function PairComparison({ result, exemptionYears, onClose }: { result: SimulationResult; exemptionYears: number; onClose: () => void }) {
  const ids = comparableIds(result);
  const [[a, b], setPair] = useState([ids[0], ids[1]]);
  const [month, setMonth] = useState<number>();
  const names = displayNames(result.scenarioList);
  const pair = comparePair(result, a, b, month);
  if (!pair) return null;
  const { at, gap, last, drivers, events, history } = pair;
  const exempt = exemptionYears * 12;
  const affected = exempt > 0 && exempt <= last ? [a, b].filter(id => {
    const history = result.scenarios[id]!.breakdown;
    return history[exempt - 1].capitalGainsTax > 0 && history[exempt].capitalGainsTax === 0;
  }) : [];
  const taxBeforeExemption = (id: string) => result.scenarios[id]!.breakdown[exempt - 1].capitalGainsTax;
  const showExemption = affected.length > 0 && cents(taxBeforeExemption(a)) !== cents(taxBeforeExemption(b));
  const max = Math.max(0, ...drivers.map(d => Math.abs(d.amount)));
  const swap = () => setPair([b, a]);
  const side = (id: string, value: number) => <div className="min-w-0">
    <div className="flex items-center gap-1.5">
      <span className="size-2 shrink-0 rounded-full" style={{ background: scenarioColor(id) }} />
      <select aria-label={id === a ? 'First scenario' : 'Second scenario'} value={id} title={names[id]}
        className="field-control min-w-0 flex-1 truncate px-2 text-sm font-medium"
        onChange={e => {
          const next = e.target.value;
          if (next === a || next === b) return swap();
          setPair(id === a ? [next, b] : [a, next]);
          setMonth(undefined);
        }}>
        {ids.map(key => <option key={key} value={key}>{names[key]}</option>)}
      </select>
    </div>
    <p className="mt-1 text-center text-base font-semibold tracking-tight sm:text-xl">{formatMoney(value)}</p>
  </div>;
  return <Modal title="Compare two" className="max-h-[94dvh] max-w-3xl" onClose={onClose}>
    <header className="dialog-heading">
      <h2 className="text-lg font-semibold">Compare two</h2>
      <button className="control control-quiet" aria-label="Close comparison" onClick={onClose}><X size={18}/></button>
    </header>
    <div className="space-y-4 p-4 text-sm tabular-nums [overflow-wrap:anywhere] sm:px-6 sm:pb-5">
      <div>
        <p className="eyebrow mb-2">Net worth · {timelineLabel(at, 'month')}</p>
        <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-1 sm:gap-4">
          {side(a, pair.left)}
          <button className="control control-secondary size-9 px-1" title="Swap scenarios" aria-label="Swap scenarios" onClick={swap}><ArrowLeftRight size={16}/></button>
          {side(b, pair.right)}
        </div>
      </div>
      <div className="rounded-lg border border-edge bg-soft px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <p role="status" className="text-base font-semibold">{gap ? <>{names[gap > 0 ? a : b]} leads by {formatMoney(Math.abs(gap))}</> : 'Equal net worth'}</p>
          <span className="text-xs text-muted">Gap in PLN · first − second</span>
        </div>
        {last > 0 && <>
          <div className="mx-1.5 mt-1">
            <GapChart values={history} month={at} first={scenarioColor(a)} second={scenarioColor(b)} />
          </div>
          <input type="range" min={0} max={last} value={at} aria-label="Comparison month"
            aria-valuetext={timelineLabel(at, 'month')} className="ml-13 block h-6 w-[calc(100%-3.25rem)] cursor-pointer"
            onChange={e => setMonth(e.target.valueAsNumber)} />
          <div className="ml-13 flex justify-between text-xs text-muted">
            <button className="min-h-6 cursor-pointer hover:underline" onClick={() => setMonth(0)}>Start</button>
            <button className="min-h-6 cursor-pointer hover:underline" onClick={() => setMonth(last)}>Month {last}</button>
          </div>
          <div className="flex max-h-20 flex-wrap items-center justify-center gap-x-3 overflow-y-auto border-t border-edge pt-1 text-xs text-muted empty:hidden">
            {events.map(({year, winner}) => {
              const t = Math.round(year * 12);
              return <button key={t} className="min-h-6 cursor-pointer px-1.5 font-medium text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent" onClick={() => setMonth(t)}>
                Month {t} · {names[winner]} takes the lead
              </button>;
            })}
            {showExemption && <button className="min-h-6 cursor-pointer px-1.5 font-medium text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent" onClick={() => setMonth(exempt)}>
              Month {exempt} · Sale tax drops to zero for {affected.map(id => names[id]).join(' and ')}
            </button>}
          </div>
        </>}
        {last < result.horizonMonths && <p className="mt-2 text-xs text-caution">Only {last ? `months 1–${last}` : 'the start'} available for both. At least one scenario runs out of funds before month {result.horizonMonths}.</p>}
      </div>
      <section>
        <h3 className="font-semibold">What explains the gap?</h3>
        <p className="mt-1 mb-3 text-xs text-muted">{at ? `Through month ${at}` : 'At signing'}, positive differences favour {names[a]} and negative ones favour {names[b]}.</p>
        <dl className="divide-y divide-edge text-[0.8125rem]">
          {drivers.map(({label, amount}) =>
            <div key={label} className="flex items-center justify-between gap-2 py-1.5">
              <dt className="flex-1 sm:flex-none sm:basis-48">{label}</dt>
              <dd className="flex items-center justify-end gap-2 sm:flex-1">
                <div aria-hidden="true" className="relative hidden h-3 flex-1 rounded bg-soft sm:block">
                  <div className="absolute left-1/2 h-full border-l border-muted"/>
                  <div className="absolute top-0.5 h-2 rounded-sm" style={{ [amount < 0 ? 'right' : 'left']: '50%', width: Math.abs(amount) * 50 / max + '%', background: scenarioColor(amount < 0 ? b : a) }}/>
                </div>
                <span className="text-right font-medium sm:w-36">{signed(amount)}</span>
              </dd>
            </div>)}
          <div className="flex justify-between gap-3 pt-2 font-semibold"><dt>Net worth gap</dt><dd>{signed(gap)}</dd></div>
        </dl>
        <p className="mt-3 text-xs leading-5 text-muted">Starting net worth includes fees and estimated sale costs. Later housing payments affect portfolio deposits and debt. Subtracting them again would count costs twice.</p>
      </section>
    </div>
  </Modal>;
}
