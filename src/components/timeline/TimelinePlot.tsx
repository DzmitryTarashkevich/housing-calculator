import { useEffect, useMemo, useRef, useState } from 'react';
import { scenarioColor } from '../../config/constants';
import type { SimulationResult } from '../../models/types';
import { formatCurrencyShort, timelineLabel } from '../../utils/helpers';
import { burdenThresholds } from '../../logic/engine';
import { flowMetric, scenarioDash, timelineRank, timelineValue, type TimelineMetric } from '../../logic/timeline';

interface Props {
  result: SimulationResult;
  ids: string[];
  names: Record<string, string>;
  metric: TimelineMetric;
  timeUnit: 'year' | 'month';
  month: number;
  onMonth: (month: number) => void;
  showZones: boolean;
  pair: boolean;
}

function niceStep(span: number) {
  const scale = 10 ** Math.floor(Math.log10(Math.max(span, 0.000001)));
  return ([1, 2, 2.5, 5, 10].find(n => n * scale >= span) ?? 10) * scale;
}

// Each month owns the area halfway to its neighbours. Merge equal months so
// a fixed income produces continuous bands without seams between SVG rectangles.
function paymentBands(months: number[], result: SimulationResult, metric: TimelineMetric) {
  const bands: { first: number; last: number; base: number }[] = [];
  if (!flowMetric(metric)) return bands;
  for (const month of months) {
    const income = result.schedule.income[month];
    if (!month || !(income > 0)) continue;
    const base = metric === 'burden' ? 100 : income;
    const last = bands.at(-1);
    if (last && last.base === base && last.last === month - 1) last.last = month;
    else bands.push({ first: month, last: month, base });
  }
  return bands;
}

export function TimelinePlot({ result, ids, names, metric, timeUnit, month, onMonth, showZones, pair }: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(700);
  useEffect(() => {
    const node = holder.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(entries => {
      const w = entries[0]?.contentRect.width;
      if (w) setWidth(Math.max(260, Math.round(w)));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const end = result.historyLength - 1;
  const start = flowMetric(metric) && end > 0 ? 1 : 0;
  const months = useMemo(() => Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => i + start), [end, start]);
  const values = useMemo(() => ids.map(id => months.map(t => timelineValue(result, id, metric, t))), [result, ids, months, metric]);
  const ref = months.map(t => {
    if (!flowMetric(metric) || !t) return undefined;
    if (metric === 'payments') return result.schedule.budget[t];
    const income = result.schedule.income[t];
    return income > 0 ? result.schedule.budget[t] / income * 100 : undefined;
  });
  const all = [...values.flat(), ...ref].filter((n): n is number => n !== undefined && Number.isFinite(n));
  const min = Math.min(0, ...all);
  const bands = useMemo(() => showZones ? paymentBands(months, result, metric) : [], [months, result, metric, showZones]);
  const max = Math.max(0, ...all);
  const step = niceStep((max - min || 1) / 4);
  const low = Math.floor(min / step) * step;
  const high = Math.max(low + step, Math.ceil(max / step) * step);
  const left = width < 440 ? 47 : 64;
  const right = width - 12;
  const showGap = !flowMetric(metric);
  const top = 14, bottom = showGap ? 174 : 276;
  const gapTop = 218, gapBottom = 276;
  const x = (t: number) => left + (t - start) / Math.max(1, end - start) * (right - left);
  const y = (v: number) => bottom - (v - low) / (high - low) * (bottom - top);
  const limits = (base: number) => ({
    moderate: Math.max(top, y(base * burdenThresholds.moderate / 100)),
    risky: Math.max(top, y(base * burdenThresholds.risky / 100)),
  });
  const ranks = useMemo(() => showGap ? months.map(t => timelineRank(result, ids, metric, t)) : [],
    [showGap, months, result, ids, metric]);
  const leads = useMemo(() => {
    const periods: { id: string; first: number; last: number }[] = [];
    ranks.forEach((rank, i) => {
      if (!rank.gap || !rank.first) return;
      const t = months[i];
      const previous = periods.at(-1);
      if (previous && previous.id === rank.first.id && previous.last === t - 1) previous.last = t;
      else periods.push({ id: rank.first.id, first: t, last: t });
    });
    return periods;
  }, [months, ranks]);
  const signedGaps = ranks.map(rank => rank.gap === undefined ? undefined : pair && rank.first?.id !== ids[0] ? -rank.gap : rank.gap);
  const plus = Math.max(0, ...signedGaps.map(v => v ?? 0));
  const minus = Math.max(0, ...signedGaps.map(v => -(v ?? 0)));
  const gapScale = plus + minus || 1;
  const baseline = gapTop + plus / gapScale * (gapBottom - gapTop);
  const gapY = (v: number) => baseline - v / gapScale * (gapBottom - gapTop);
  const ticks = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step);
  const short = (v: number) => metric === 'burden' ? Number(v.toPrecision(4)) + '%' : formatCurrencyShort(v);
  const path = (points: (number | undefined)[]) => {
    let connected = false;
    return points.map((v, i) => {
      if (v === undefined || !Number.isFinite(v)) { connected = false; return ''; }
      const command = connected ? 'L' : 'M';
      connected = true;
      return command + x(months[i]) + ',' + y(v);
    }).join(' ');
  };
  const nTicks = Math.max(2, Math.floor((right - left) / 90));
  const rawStride = Math.max(1, (end - start) / nTicks);
  const stride = timeUnit === 'year' ? Math.max(12, Math.ceil(rawStride / 12) * 12)
    : Math.max(1, Math.ceil(rawStride / (rawStride > 12 ? 12 : 1)) * (rawStride > 12 ? 12 : 1));
  const axis = [start];
  for (let t = Math.ceil((start + 1) / stride) * stride; t < end; t += stride) {
    if (x(t) - x(start) > 55 && x(end) - x(t) > 55) axis.push(t);
  }
  if (end > start) axis.push(end);
  const markers = new Map<number, typeof result.metrics.crossovers>();
  if (metric === 'netWorth') for (const cross of result.metrics.crossovers) {
    if (!ids.includes(cross.winner) || !ids.includes(cross.loser)) continue;
    const t = Math.round(cross.year * 12);
    markers.set(t, [...(markers.get(t) ?? []), cross]);
  }
  const selected = Math.max(start, Math.min(end, month));
  const barWidth = Math.max(1, Math.min(12, (right - left) / Math.max(1, end - start) * 0.72));
  return <div ref={holder} className="min-w-0">
    <svg viewBox={`0 0 ${width} 305`} className="block w-full touch-pan-y" role="img"
      aria-label={`Timeline chart${showGap ? ' and gap between scenarios' : ''}. Use the month selector to explore values.${bands.length ? ' Housing burden zones are shown.' : ''}`}
      onPointerDown={event => {
        const rect = event.currentTarget.getBoundingClientRect();
        const pos = (event.clientX - rect.left) * width / rect.width;
        onMonth(Math.max(start, Math.min(end, Math.round(start + (pos - left) / (right - left) * (end - start)))));
      }}>
      {bands.length > 0 && <g aria-label="Housing burden zones" fillOpacity={0.24}>
        {bands.map(({ first, last, base }) => {
          const from = first === start ? left : x(first - 0.5);
          const to = last === end ? right : x(last + 0.5);
          const { moderate, risky } = limits(base);
          return <g key={first}>
            <rect x={from} width={to - from} y={top} height={risky - top} fill="var(--burden-risky)"/>
            <rect x={from} width={to - from} y={risky} height={moderate - risky} fill="var(--burden-moderate)" fillOpacity={0.36}/>
            <rect x={from} width={to - from} y={moderate} height={y(0) - moderate} fill="var(--burden-safe)"/>
          </g>;
        })}
      </g>}
      {ticks.map(v => <g key={v}>
        <line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke="var(--app-edge)" strokeDasharray="3 4" />
        <text x={left - 6} y={y(v) + 4} textAnchor="end" fill="var(--app-muted)" fontSize="11">{short(v)}</text>
      </g>)}
      {!all.length && <text x={(left + right) / 2} y={(top + bottom) / 2} textAnchor="middle" fill="var(--app-muted)" fontSize="12">
        {metric === 'burden' ? 'No income to calculate a percentage' : 'No funded data'}
      </text>}
      {metric === 'burden' && months.map(t => !result.schedule.income[t] && t > 0
        ? <rect key={t} x={x(t) - barWidth / 2} y={top} width={barWidth} height={bottom - top} fill="var(--app-edge)" opacity=".6"><title>Month {t} · no income</title></rect> : null)}
      {[...markers].map(([t, crosses], i, allMarkers) => {
        const color = scenarioColor(crosses[0].winner);
        const offset = i > 0 && x(t) - x(allMarkers[i - 1][0]) < 18 ? (i % 3) * 13 : 0;
        return <g key={t}>
          <title>{crosses.map(c => 'Month ' + t + ' · ' + names[c.winner] + ' overtakes ' + names[c.loser]).join('\n')}</title>
          <line x1={x(t)} x2={x(t)} y1={top} y2={bottom} stroke={color} strokeDasharray="4 4" opacity=".65"/>
          <circle cx={x(t)} cy={top + 2 + offset} r="7" fill="var(--app-panel)" stroke={color}/>
          <text x={x(t)} y={top + 6 + offset} textAnchor="middle" fill={color} fontSize="11">⇄</text>
        </g>;
      })}
      {flowMetric(metric) && <path d={path(ref)} fill="none" stroke="var(--finance-budget)" strokeWidth="1.7" strokeDasharray="5 4" />}
      {ids.map((id, i) => <g key={id}>
        <path d={path(values[i])} fill="none" stroke={scenarioColor(id)} strokeWidth="2.5" strokeLinejoin="round" strokeDasharray={scenarioDash(result, id)} />
        {values[i].filter(v => v !== undefined).length === 1 && values[i].map((v, j) => v === undefined ? null
          : <circle key={j} cx={x(months[j])} cy={y(v)} r="3" fill={scenarioColor(id)} />)}
      </g>)}
      {showGap && <g aria-label="Scenario gap">
        <line x1={left} x2={right} y1="196" y2="196" stroke="var(--app-edge)" />
        <text x={left} y="211" fill="var(--app-ink)" fontWeight="600" fontSize="12">
          {metric === 'netWorth' ? 'Net worth lead' : 'Sunk cost gap'}
        </text>
        {width > 510 && <text x={right} y="211" textAnchor="end" fill="var(--app-muted)" fontSize="11">{pair ? 'Gap between scenarios' : 'Gap to second place'}</text>}
        <g aria-label="Leader background" fillOpacity={0.15} pointerEvents="none">
          {leads.map(({ id, first, last }) => {
            // Match the nearest-month rounding used by the pointer and the monthly bars.
            const from = first === start ? left : x(first - 0.5);
            const to = last === end ? right : x(last + 0.5);
            return <rect key={first} x={from} y={gapTop} width={to - from} height={gapBottom - gapTop} fill={scenarioColor(id)}/>;
          })}
        </g>
        <line x1={left} x2={right} y1={baseline} y2={baseline} stroke="var(--app-muted)" />
        <text x={left - 6} y={baseline + 4} textAnchor="end" fill="var(--app-muted)" fontSize="11">0</text>
        {plus > 0 && <text x={left - 6} y={gapTop + 4} textAnchor="end" fill="var(--app-muted)" fontSize="10">{formatCurrencyShort(plus)}</text>}
        {minus > 0 && <text x={left - 6} y={gapBottom} textAnchor="end" fill="var(--app-muted)" fontSize="10">−{formatCurrencyShort(minus)}</text>}
        {signedGaps.map((gap, i) => gap && ranks[i].first ? <rect key={months[i]}
          x={Math.max(left, x(months[i]) - barWidth / 2)} y={Math.min(baseline, gapY(gap))}
          width={Math.min(barWidth, right - Math.max(left, x(months[i]) - barWidth / 2))}
          height={Math.abs(baseline - gapY(gap))} fill={scenarioColor(ranks[i].first!.id)} opacity={months[i] === selected ? 1 : .75}>
          <title>Month {months[i]} · {names[ranks[i].first!.id]} leads</title>
        </rect> : null)}
        <line x1={x(selected)} x2={x(selected)} y1={gapTop} y2={gapBottom + 4} stroke="var(--app-ink)" />
      </g>}
      <line x1={x(selected)} x2={x(selected)} y1="7" y2={bottom} stroke="var(--app-ink)" strokeWidth="1" />
      {ids.map((id, i) => {
        const v = values[i][selected - start];
        return v === undefined ? null : <circle key={id} cx={x(selected)} cy={y(v)} r="4.5"
          fill={scenarioColor(id)} stroke="var(--app-panel)" strokeWidth="1.5" />;
      })}
      {axis.map(t => <text key={t} x={x(t)} y="298" textAnchor={t === start ? 'start' : t === end ? 'end' : 'middle'}
        fill="var(--app-muted)" fontSize="11">{timelineLabel(t, timeUnit)}</text>)}
    </svg>
  </div>;
}
