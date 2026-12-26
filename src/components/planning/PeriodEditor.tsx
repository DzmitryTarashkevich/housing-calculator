import { useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { blockedPeriodSegments, freePeriods, lastEventMonth, scheduleBounds } from '../../logic/planning';
import type { PlanEvent } from '../../models/types';
import { asEvent, endOf, type DraftEvent } from './planningEditor';

interface Props {
  event: DraftEvent;
  index: number;
  events: DraftEvent[];
  horizon: number;
  months: number;
  clock: 'years' | 'months';
  onChange: (event: DraftEvent, month: number) => void;
  onBlockers: (indexes: number[]) => void;
}

function DateNumber({ value, min, max, label, onChange }: {
  value: number; min: number; max: number; label: string; onChange: (value: number) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (input.current && document.activeElement !== input.current) input.current.value = String(value);
  }, [value]);
  return <input ref={input} type="number" min={min} max={max} step={1} defaultValue={value} aria-label={label}
    onChange={ev => {
      const n = ev.currentTarget.valueAsNumber;
      if (ev.currentTarget.validity.valid && Number.isInteger(n)) onChange(n);
    }} onBlur={ev => { ev.currentTarget.value = String(value); }} />;
}

export function PeriodEditor({ event, index, events, horizon, months, clock, onChange, onBlockers }: Props) {
  const drag = useRef<{ key: 'start' | 'until'; x: number; value: number; width: number } | null>(null);
  const peers = events.flatMap((e, i) => i !== index && e.field && e.direction ? [{ event: asEvent(e), index: i }] : []);
  const current = asEvent(event);
  const all: PlanEvent[] = [...peers.map(p => p.event), current];
  const bounds = scheduleBounds(all, current, horizon);
  const gaps = freePeriods(all, current, horizon);
  const blocks = blockedPeriodSegments(all, current, horizon);
  const single = event.kind === 'delta';
  const finish = lastEventMonth(current, horizon);
  const annual = clock === 'years' && (event.start - 1) % 12 === 0 &&
    (single || finish % 12 === 0) && horizon % 12 === 0;
  const step = annual ? 12 : 1;
  const unit = annual ? 'year' : 'month';
  const toUnit = (month: number) => Math.ceil(month / step);
  const first = bounds ? annual ? Math.ceil((bounds.first - 1) / 12) + 1 : bounds.first : toUnit(event.start);
  const last = bounds ? Math.floor(bounds.last / step) : toUnit(finish);
  const a = toUnit(event.start), b = single ? a : toUnit(finish);
  const length = Math.ceil(horizon / step);
  const startPct = single ? 100 * (event.start - .5) / horizon : 100 * (event.start - 1) / horizon;
  const endPct = single ? startPct : 100 * finish / horizon;
  const style = { '--start': startPct + '%', '--end': endPct + '%' } as CSSProperties;

  function move(key: 'start' | 'until', value: number) {
    const min = key === 'start' ? first : a;
    const max = key === 'start' && !single ? b : last;
    const n = Math.max(min, Math.min(max, Math.round(value)));
    if (!Number.isFinite(n)) return;
    const next = key === 'start' ? { ...event, start: (n - 1) * step + 1 } :
      { ...event, until: n === length && event.kind === 'rate' ? 0 : n * step };
    onChange(next, key === 'start' ? next.start : endOf(next, horizon));
  }
  function moveGap(gap: [number, number], preferred = gap[0]) {
    const duration = finish - event.start + 1;
    const start = Math.max(gap[0], Math.min(preferred, gap[1]));
    const until = Math.min(gap[1], start + duration - 1);
    const next = { ...event, start, ...(single ? {} : { until: until === horizon && event.kind === 'rate' ? 0 : until }) };
    onChange(next, start);
  }
  function keyDown(ev: KeyboardEvent<HTMLButtonElement>, key: 'start' | 'until') {
    const n = key === 'start' ? a : b;
    if (ev.key === 'PageUp' || ev.key === 'PageDown') {
      ev.preventDefault();
      const i = gaps.findIndex(([l, r]) => l <= event.start && event.start <= r);
      const gap = gaps[i + (ev.key === 'PageUp' ? -1 : 1)];
      if (gap) moveGap(gap);
      return;
    }
    const values: Record<string, number> = {
      ArrowLeft: n - 1, ArrowDown: n - 1, ArrowRight: n + 1, ArrowUp: n + 1,
      Home: key === 'start' ? first : a, End: key === 'start' && !single ? b : last,
    };
    if (ev.key in values) { ev.preventDefault(); move(key, values[ev.key]); }
  }
  function pointerDown(ev: PointerEvent<HTMLDivElement>) {
    if (ev.button !== 0 || (ev.target as HTMLElement).closest('[data-blocker], .planning-date-input')) return;
    const box = ev.currentTarget.getBoundingClientRect();
    if (!box.width) return;
    const handle = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-handle]');
    const t = Math.max(1, Math.min(horizon, Math.floor((ev.clientX - box.left) / box.width * horizon) + 1));
    if (!handle) {
      const gap = gaps.find(([l, r]) => l <= t && t <= r);
      if (!gap) return;
      if (event.start < gap[0] || event.start > gap[1]) { moveGap(gap, single ? t : gap[0]); return; }
    }
    const key = (handle?.dataset.handle as 'start' | 'until' | undefined) ??
      (single || t <= (event.start + finish) / 2 ? 'start' : 'until');
    ev.preventDefault();
    ev.currentTarget.querySelector<HTMLButtonElement>('[data-handle="' + key + '"]')?.focus();
    ev.currentTarget.setPointerCapture(ev.pointerId);
    drag.current = { key, x: ev.clientX, value: key === 'start' ? a : b, width: box.width };
    if (!handle) move(key, toUnit(t));
  }
  const numbers = (key: 'start' | 'until') => {
    const value = key === 'start' ? a : b;
    return <label className={'planning-date-input date-' + key + (single ? ' date-once' : '')}
      title={single ? 'Event date' : key === 'start' ? 'Start of period' : 'End of period'}>
      <span aria-hidden="true">{annual ? 'Y' : 'M'}</span>
      <DateNumber min={key === 'start' ? first : a} max={key === 'start' && !single ? b : last}
        value={value} label={(single ? 'Event ' : key === 'start' ? 'First ' : 'Last ') + unit + ' for change ' + (index + 1)}
        onChange={n => move(key, n)} />
    </label>;
  };
  return <div className="planning-period">
    <div className={'planning-track' + (!single && endPct - startPct < 5 ? ' together' : '')} style={style}
      onPointerDown={pointerDown}
      onPointerMove={ev => {
        const d = drag.current;
        if (d) move(d.key, d.value + Math.round((ev.clientX - d.x) / d.width * length));
      }}
      onLostPointerCapture={() => { drag.current = null; }}>
      {numbers('start')}{!single && numbers('until')}
      <span className="planning-track-base" />
      {horizon > months && <span className="planning-future" style={{ left: 100 * months / horizon + '%' }} title="Beyond the current projection" />}
      <span className="planning-track-fill" />
      {blocks.map(({ first: l, last: r, blockers }, i) => {
        const indexes = blockers.map(n => peers[n]?.index).filter((n): n is number => n !== undefined);
        const description = indexes.map(n => events[n].name?.trim() || 'Change ' + (n + 1)).join(', ');
        return <button type="button" className="planning-block" key={i} data-blocker="true"
          title={'Blocked by ' + description} aria-label={'Show blocking changes: ' + description}
          style={{ left: 100 * (l - 1) / horizon + '%', width: 100 * (r - l + 1) / horizon + '%' }}
          onClick={() => onBlockers(indexes)} />;
      })}
      {(single ? ['start'] as const : ['start', 'until'] as const).map(key =>
        <button key={key} type="button" role="slider" data-handle={key}
          className={'planning-handle ' + key} aria-label={(single ? 'Event ' : key === 'start' ? 'Start ' : 'End ') + unit + ' for change ' + (index + 1)}
          aria-valuemin={key === 'start' ? first : a} aria-valuemax={key === 'start' && !single ? b : last}
          aria-valuenow={key === 'start' ? a : b} aria-valuetext={(annual ? 'Year ' : 'Month ') + (key === 'start' ? a : b)}
          onKeyDown={ev => keyDown(ev, key)} />)}
    </div>
    {(event.start > months || finish > months && event.until !== 0) &&
      <span className="planning-caption">Extends beyond the current projection</span>}
  </div>;
}
