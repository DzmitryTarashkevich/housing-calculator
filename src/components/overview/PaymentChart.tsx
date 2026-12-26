import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarDays, Wallet, Banknote, House, TrendingUp, Gauge, type LucideIcon } from 'lucide-react';
import { burdenThresholds, getAffordabilityStatus } from '../../logic/engine';
import { formatRate, formatWholeMoney } from '../../utils/helpers';
import { HelpTooltip } from '../ui/HelpTooltip';
import type { OverviewPaymentData, PaymentPoint, PaymentUnit } from './paymentData';

const short = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

interface PaymentChartProps {
  points: PaymentPoint[];
  scale: Pick<OverviewPaymentData, 'domain' | 'ticks'>;
  unit: PaymentUnit;
  name: string;
  horizon: number;
  current: boolean;
}

const housingColor = 'var(--finance-housing)';
const burdenColors = { safe: 'text-(--burden-safe-ink)', moderate: 'text-(--burden-moderate-ink)', risky: 'text-(--burden-risky-ink)' };

function burdenLabel(burden: number) {
  const rounded = burden.toFixed(1);
  return getAffordabilityStatus(Number(rounded)) === getAffordabilityStatus(burden)
    ? `${rounded}%` : `<${Number(rounded)}%`;
}

function PaymentRow({ icon: Icon, label, amount, color }: {
  icon: LucideIcon; label: string; amount: number; color: string;
}) {
  return <span className="flex items-center justify-between gap-2">
    <span className="inline-flex items-center gap-1.5 text-muted">
      <Icon aria-hidden="true" size={14} style={{ color }} />{label}
    </span>
    <strong className="font-semibold tabular-nums">{formatWholeMoney(amount)}</strong>
  </span>;
}

function PaymentSummary({ point, name }: { point: PaymentPoint; name: string }) {
  const { month, burden, housing, contribution, income, budgetAmount, discipline } = point;
  const status = burden === undefined ? undefined : getAffordabilityStatus(burden);
  return <div className="grid gap-2 text-xs" aria-live="polite">
    <div className="flex items-center gap-1.5 border-b border-edge pb-2 font-semibold">
      <CalendarDays size={15} aria-hidden="true" />Month {month} · {name}
    </div>
    <PaymentRow icon={Banknote} label="Net income" amount={income} color="var(--finance-income)" />
    <PaymentRow icon={Wallet} label="Budget" amount={budgetAmount} color="var(--finance-budget)" />
    {housing === undefined || contribution === undefined
      ? <p className="text-muted">Month {month} not funded</p>
      : <>
        <PaymentRow icon={House} label="Housing payments" amount={housing} color={housingColor} />
        <PaymentRow icon={TrendingUp} label={contribution < 0 ? 'From portfolio' : 'Invested'}
          amount={Math.abs(contribution)} color={contribution < 0 ? 'var(--app-danger)' : 'var(--finance-investments)'} />
        {discipline !== undefined && discipline < 1 && <p className="text-muted">{formatRate(discipline)} of the surplus is invested.</p>}
        <div className="flex items-center justify-between gap-2 border-t border-edge pt-2">
          <span className="inline-flex items-center gap-1.5 text-muted"><Gauge size={14} />Housing burden</span>
          {status ? <strong className={`capitalize ${burdenColors[status]}`}>{status}</strong> : 'N/A'}
        </div>
        {status ? <div className="grid grid-cols-3 text-center text-[11px] text-muted">
          <span className="border-t-2 border-(--burden-safe) pt-1">Safe<br />&lt;{burdenThresholds.moderate}%</span>
          <span className="border-t-2 border-(--burden-moderate) pt-1">Moderate<br />{burdenThresholds.moderate}–&lt;{burdenThresholds.risky}%</span>
          <span className="border-t-2 border-(--burden-risky) pt-1">Risky<br />≥{burdenThresholds.risky}%</span>
        </div> : <p className="text-muted">No net income this month.</p>}
      </>}
  </div>;
}

export function PaymentChart(props: PaymentChartProps) {
  const { points, name, current } = props;
  const [index, setIndex] = useState(0);
  const reset = useCallback(() => setIndex(0), []);
  const point = points[Math.min(index, points.length - 1)];
  if (!point) return null;
  const burden = current ? point.burden : undefined;
  const status = burden === undefined ? undefined : getAffordabilityStatus(burden);
  const position = Math.min(60, Math.max(0, burden ?? 0)) / 60 * 100;
  const chart = <span className="absolute inset-0 flex">
    <span className="flex w-10 shrink-0 flex-col items-center pt-[9px]">
      <span aria-hidden="true" className={`relative grid min-h-0 w-6 flex-1 grid-rows-[2fr_1fr_3fr] gap-px ${status ? '' : 'invisible'}`}>
        <span className="rounded-t-sm bg-(--burden-risky)" />
        <span className="bg-(--burden-moderate)" />
        <span className="rounded-b-sm bg-(--burden-safe)" />
        <span className="absolute -left-1 h-1 w-8 translate-y-1/2 rounded-full border border-panel bg-muted dark:bg-ink"
          style={{ bottom: `${position}%` }} />
      </span>
      <span className={`flex h-[22px] items-end justify-center whitespace-nowrap text-[11px] font-semibold tabular-nums ${status ? burdenColors[status] : 'text-muted'}`}>
        {burden !== undefined ? burdenLabel(burden) : current ? 'N/A' : '—'}
      </span>
    </span>
    <span className="min-w-0 flex-1">
      <PaymentPlot {...props} active={point} select={setIndex} />
    </span>
  </span>;
  return <div className="absolute inset-x-3 inset-y-2">
    {current ? <HelpTooltip label={`${name} monthly payments`} content={<PaymentSummary name={name} point={point} />}
      triggerClassName="relative block size-full cursor-crosshair rounded-sm" onDismiss={reset}
      onKeyDown={event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          const step = event.key === 'ArrowLeft' ? -1 : 1;
          setIndex(Math.max(0, Math.min(points.length - 1, point.month - 1 + step)));
        }
      }}>{chart}</HelpTooltip> : chart}
  </div>;
}

function PaymentPlot({ points, scale, unit, name, horizon, active, select }: PaymentChartProps & {
  active: PaymentPoint; select: (index: number) => void;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [{ width, height }, setSize] = useState({ width: 240, height: 120 });
  useEffect(() => {
    const svg = ref.current;
    if (!svg || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setSize({ width: Math.round(width), height: Math.round(height) });
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);
  const tickLabel = (v: number) => unit === 'burden' ? short.format(v) + '%' : short.format(v);
  const left = Math.max(...scale.ticks.map(tick => tickLabel(tick).length)) * 6 + 7;
  const right = Math.max(left + 1, width - 8);
  const top = 9;
  const bottom = height - 22;
  const [min, max] = scale.domain;
  const x = (month: number) => left + (right - left) * (month - 1) / Math.max(1, horizon - 1);
  const y = (value: number) => bottom - (value - min) / (max - min) * (bottom - top);
  const line = (key: 'budget' | 'payment') => {
    let path = '';
    let connected = false;
    for (const point of points) {
      const value = point[key];
      if (value === undefined) { connected = false; continue; }
      path += (connected ? 'L' : 'M') + x(point.month) + ',' + y(value);
      connected = true;
    }
    return path;
  };
  let positive = '';
  let negative = '';
  const segment = (x1: number, x2: number, b1: number, b2: number, p1: number, p2: number) => {
    const shape = 'M' + x1 + ',' + y(b1) + 'L' + x2 + ',' + y(b2)
      + 'L' + x2 + ',' + y(p2) + 'L' + x1 + ',' + y(p1) + 'Z';
    if (b1 + b2 >= p1 + p2) positive += shape;
    else negative += shape;
  };
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (a.budget === undefined || b.budget === undefined || a.payment === undefined || b.payment === undefined) continue;
    const d1 = a.budget - a.payment, d2 = b.budget - b.payment;
    if (d1 === 0 && d2 === 0) continue;
    const x1 = x(a.month), x2 = x(b.month);
    if (d1 * d2 < 0) {
      const t = d1 / (d1 - d2);
      const crossX = x1 + (x2 - x1) * t;
      const crossY = a.budget + (b.budget - a.budget) * t;
      segment(x1, crossX, a.budget, crossY, a.payment, crossY);
      segment(crossX, x2, crossY, b.budget, crossY, b.payment);
    } else segment(x1, x2, a.budget, b.budget, a.payment, b.payment);
  }
  function inspect(event: React.PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const px = (event.clientX - rect.left) * width / rect.width;
    const ratio = Math.max(0, Math.min(1, (px - left) / (right - left)));
    select(Math.round(ratio * (horizon - 1)));
  }
  return <svg ref={ref} viewBox={`0 0 ${width} ${height}`} className="block size-full overflow-visible"
    onPointerMove={inspect} onPointerDown={inspect} onPointerLeave={() => select(0)}
    role="img" aria-label={`${name}: ${unit === 'money' ? 'monthly payments in PLN' : 'housing burden as a share of income'} over time. The green dashed line is the budget. Purple shows available surplus, red shows a shortfall.`}>
    {scale.ticks.map(tick => <g key={tick}>
      <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} stroke="var(--app-edge)" strokeDasharray="3 4" />
      <text x={left - 5} y={y(tick) + 3.5} textAnchor="end" fill="var(--app-muted)" fontSize="10">{tickLabel(tick)}</text>
    </g>)}
    <path d={positive} fill="var(--finance-investments)" opacity=".23" />
    <path d={negative} fill="var(--app-danger)" opacity=".25" />
    <path d={line('budget')} stroke="var(--finance-budget)" strokeWidth="1.5" strokeDasharray="4 4" fill="none" />
    <path d={line('payment')} stroke={housingColor} strokeWidth="2.3" strokeLinejoin="round" fill="none" />
    {active.month > 1 && <line x1={x(active.month)} x2={x(active.month)} y1={top} y2={bottom} stroke="var(--app-muted)" />}
    {active.payment !== undefined && <circle cx={x(active.month)} cy={y(active.payment)} r="3" fill={housingColor} />}
    <text x={left} y={height - 4} fill="var(--app-muted)" fontSize="10">Month 1</text>
    {horizon > 12 && <text x={right} y={height - 4} textAnchor="end" fill="var(--app-muted)" fontSize="10">Year {horizon / 12}</text>}
  </svg>;
}
