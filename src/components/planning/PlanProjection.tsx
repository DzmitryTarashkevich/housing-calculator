import { useLayoutEffect, useRef, useState } from 'react';
import { HelpTooltip } from '../ui/HelpTooltip';
import { ChevronRight } from 'lucide-react';
import { lastEventMonth } from '../../logic/planning';
import type { BudgetSchedule, FinancialPlan, PlanEvent } from '../../models/types';
import { amountNames, eventDescription, money } from './planningEditor';

interface Props {
  plan: FinancialPlan;
  schedule: BudgetSchedule;
  months: number;
  month: number;
  onMonth: (month: number) => void;
  onRule: (index: number) => void;
}

const incomeColor = 'var(--finance-income)';
const budgetColor = 'var(--finance-budget)';
const expenseColor = 'var(--finance-other-expenses)';
const short = (n: number) => Math.abs(n) >= 1e6 ? +(n / 1e6).toPrecision(3) + 'M' :
  Math.abs(n) >= 1000 ? +(n / 1000).toPrecision(3) + 'k' : +n.toPrecision(3);

function Rules({ events, mode, onRule }: {
  events: { event: PlanEvent; index: number }[];
  mode: FinancialPlan['mode'];
  onRule: (index: number) => void;
}) {
  if (!events.length) return null;
  return <ul className="planning-rules">
    {events.map(({ event, index }) => {
      const { name, rule } = eventDescription(event, index, mode);
      return <li key={index}><button type="button" onClick={() => onRule(index)} aria-label={'Edit ' + name + ' ' + rule}>
        <span>{name} <small>{rule}</small></span><ChevronRight size={14} aria-hidden="true" />
      </button></li>;
    })}
  </ul>;
}

export function PlanProjection({ plan, schedule, months, month, onMonth, onRule }: Props) {
  const plot = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(760);
  useLayoutEffect(() => {
    const node = plot.current;
    if (!node) return;
    const measure = () => setWidth(Math.max(240, node.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const spending = plan.mode === 2;
  const secondary = spending ? schedule.living : schedule.outside;
  const context = spending ? 'Living expenses' : 'Outside budget';
  const peak = Math.max(1, ...schedule.income.slice(1, months + 1), ...secondary.slice(1, months + 1));
  const scale = 10 ** Math.floor(Math.log10(peak));
  const max = Math.ceil(peak / scale * 2) * scale / 2;
  const left = width < 365 ? 38 : 52, right = width - 12, unit = (right - left) / months;
  const x = (t: number) => left + unit * (t - .5);
  const y = (n: number) => 220 - 208 * n / max;
  const step = (values: number[]) => {
    let path = 'M' + left + ' ' + y(values[1]);
    for (let t = 2; t <= months; t++) if (values[t] !== values[t - 1]) path += ' H' + (x(t) - unit / 2) + ' V' + y(values[t]);
    return path + ' H' + right;
  };
  const labels = Array.from({ length: months }, (_, i) => i + 1);
  const period = (t: number) => plan.clock === 'years' ? 'Year ' + Math.ceil(t / 12) : 'Month ' + t;
  const intervals = Math.max(2, Math.floor((right - left) / 84));
  const jump = plan.clock === 'years' ? Math.ceil(months / 12 / intervals) * 12 :
    ([3, 6, 12, 24, 36, 48, 60, 72, 120, 180, 360].find(v => v >= months / intervals) ?? months);
  const selected = plan.events.flatMap((event, index) =>
    event.start <= month && month <= lastEventMonth(event, months) ? [{ event, index }] : []);
  const income = schedule.income[month], budget = schedule.budget[month], other = secondary[month];
  const date = 'Month ' + month + ' · Year ' + Math.ceil(month / 12);
  const changeAt = (clientX: number) => {
    const box = plot.current?.getBoundingClientRect();
    if (box) onMonth(Math.max(1, Math.min(months, Math.floor((clientX - box.left - left) / unit) + 1)));
  };
  const capped = schedule.capped.flatMap((v, t) => v && t > 0 && t <= months ? [t] : []);
  const first = capped[0], last = capped[capped.length - 1];
  const when = capped.length === months ? 'every month' : first === last ? 'in month ' + first :
    last - first + 1 === capped.length ? 'in months ' + first + '–' + last : 'in ' + capped.length + ' months, starting in month ' + first;

  return <section className="planning-projection" aria-label="Plan projection">
    <div className="planning-between"><h3>Monthly projection</h3><span className="planning-caption">PLN per month</span></div>
    <div ref={plot} className="planning-plot" onPointerMove={ev => { if (ev.pointerType === 'mouse') changeAt(ev.clientX); }}
      onPointerDown={ev => changeAt(ev.clientX)}>
      <svg viewBox={'0 0 ' + width + ' 250'} width="100%" height="250" aria-hidden="true">
        {labels.map(t => {
          const iy = y(schedule.income[t]), oy = y(secondary[t]);
          const deficit = schedule.budget[t] < 0;
          return <g key={t} shapeRendering="crispEdges">
            <rect x={left + (t - 1) * unit} y={oy} width={unit} height={Math.max(0, y(0) - oy)} fill={expenseColor} opacity=".18" />
            <rect x={left + (t - 1) * unit} y={Math.min(iy, oy)} width={unit} height={Math.abs(iy - oy)}
              fill={deficit ? 'var(--app-danger)' : budgetColor} opacity={deficit ? .34 : .22} />
          </g>;
        })}
        {[0, max / 4, max / 2, max * .75, max].map(n => <g key={n}>
          <path d={'M' + left + ' ' + y(n) + ' H' + right} stroke="var(--app-edge)" strokeDasharray="3 3" />
          <text x={left - 6} y={y(n) + 4} textAnchor="end" fill="var(--app-muted)" fontSize="11">{short(n)}</text>
        </g>)}
        <path d={step(schedule.income)} stroke={incomeColor} strokeWidth="2.25" fill="none" />
        <path d={step(secondary)} stroke={expenseColor} strokeWidth="2.25" strokeDasharray="6 3" fill="none" />
        <path d={'M' + x(month) + ' 6 V223'} stroke="var(--app-ink)" />
        {[[income, incomeColor], [other, expenseColor]].map(([n, color]) =>
          <circle key={color} cx={x(month)} cy={y(Number(n))} r="4" fill={String(color)} stroke="var(--app-panel)" strokeWidth="1.5" />)}
        {[1, ...labels.filter(t => t > 1 && t < months && (t - 1) % jump === 0 && period(t) !== period(months) && x(t) > left + 60 && x(t) < right - 60), months].map((t, i, arr) =>
          <text key={i} x={i === 0 ? left : i === arr.length - 1 ? right : x(t)} y="243"
            textAnchor={i === 0 ? 'start' : i === arr.length - 1 ? 'end' : 'middle'} fill="var(--app-muted)" fontSize="11">{period(t)}</text>)}
      </svg>
      <input className="planning-range" type="range" min={1} max={months} value={month} step={1}
        aria-label="Projection month" aria-controls="planning-selected-month"
        aria-valuetext={date + ', income ' + money(income) + ', housing and investing budget ' + money(budget) + ', ' + context + ' ' + money(other)}
        onChange={ev => onMonth(Number(ev.currentTarget.value))} />
    </div>
    <section id="planning-selected-month" className="planning-selected" aria-label="Selected month">
      <div className="planning-between">
        <h3>Selected month</h3>
        <div className="planning-stepper">
          <button type="button" className="control control-secondary" disabled={month === 1} aria-label="Previous projection month" onClick={() => onMonth(month - 1)}>‹</button>
          <strong>{date}</strong>
          <button type="button" className="control control-secondary" disabled={month === months} aria-label="Next projection month" onClick={() => onMonth(month + 1)}>›</button>
        </div>
      </div>
      <div className="planning-readings">
        <div className="planning-metric" style={{ '--metric': incomeColor } as React.CSSProperties}>
          <small><i />Net income</small><strong>{money(income)}</strong>
          <Rules events={selected.filter(x => x.event.field === 'income')} mode={plan.mode} onRule={onRule} />
        </div>
        <div className={budget < 0 ? 'planning-metric is-negative' : 'planning-metric'} style={{ '--metric': budget < 0 ? 'var(--app-danger)' : budgetColor } as React.CSSProperties}>
          <small><i />Housing &amp; investing budget
            <HelpTooltip label="Housing and investing budget" content="This amount covers housing payments and investing. A negative amount means living expenses alone exceed income. The portfolio covers the gap if it has enough funds." />
          </small><strong>{money(budget)}</strong>
          {!spending && <Rules events={selected.filter(x => x.event.field === 'amount')} mode={plan.mode} onRule={onRule} />}
          {budget < 0 && <small>Shortfall drawn from investments when available.</small>}
        </div>
        <div className="planning-metric" style={{ '--metric': expenseColor } as React.CSSProperties}>
          <small><i />{context}</small><strong>{money(other)}</strong>
          {spending && <Rules events={selected.filter(x => x.event.field === 'amount')} mode={plan.mode} onRule={onRule} />}
        </div>
      </div>
    </section>
    {!!capped.length && <p className="planning-warning">Budget capped at {plan.mode === 1 ? '100% of net income' : 'net income'} {when}.</p>}
    <span className="sr-only">{amountNames[plan.mode]}</span>
  </section>;
}
