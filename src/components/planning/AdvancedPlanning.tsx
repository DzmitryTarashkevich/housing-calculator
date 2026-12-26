import { useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Banknote, ChevronDown, Equal, Plus, Receipt, Trash2, Wallet, X } from 'lucide-react';
import { familyExample, freePeriods, makeSchedule, planError } from '../../logic/planning';
import type { FinancialPlan, PlanEvent } from '../../models/types';
import { Modal } from '../ui/Modal';
import { PeriodEditor } from './PeriodEditor';
import { PlanProjection } from './PlanProjection';
import { amountLabels, amountNames, asEvent, cadence, complete, endOf, methods, switchMethod, type DraftEvent, type DraftPlan } from './planningEditor';
import { HelpTooltip } from '../ui/HelpTooltip';
import './planning.css';

interface Props {
  plan: FinancialPlan;
  months: number;
  onApply: (plan: FinancialPlan) => void;
  onClose: () => void;
}

const clone = <T,>(value: T): T => structuredClone(value);
const numberValue = (n: number) => Number.isFinite(n) ? Math.abs(n) : '';

function Select({ label, value, options, onChange, disabled, icon, help }: {
  label: string;
  value: string;
  options: { value: string; label: string; disabled?: boolean }[];
  onChange: (value: string) => void;
  disabled?: boolean;
  icon?: React.ReactNode;
  help?: string;
}) {
  return <div className="planning-label"><span className="flex items-center gap-1">{label}{help && <HelpTooltip label={label} content={help} />}</span>
    <span className="planning-select">{icon && <span className="planning-select-icon">{icon}</span>}
      <select aria-label={label} value={value} onChange={ev => onChange(ev.currentTarget.value)} disabled={disabled}
        className={icon ? 'has-icon' : ''}>
        {options.map(o => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
      </select><ChevronDown size={14} aria-hidden="true" />
    </span>
  </div>;
}

export function AdvancedPlanning({ plan, months, onApply, onClose }: Props) {
  const [draft, setDraft] = useState<DraftPlan>(() => clone(plan));
  const [backup, setBackup] = useState<DraftPlan | null>(null);
  const [month, setMonth] = useState(1);
  const [highlight, setHighlight] = useState<number[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const rows = useRef(new Map<number, HTMLDivElement>());
  const addButton = useRef<HTMLButtonElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const horizon = Math.min(360, Math.max(months, ...draft.events.map(e =>
    Math.max(e.start || 1, e.until || 1))));
  const normalized = useMemo<FinancialPlan>(() => ({
    ...draft,
    events: draft.events.filter((e): e is PlanEvent => complete(e, draft.mode)).map(e => ({ ...e })),
    stored: draft.stored.map((events, i) => events.filter((e): e is PlanEvent => complete(e, i as FinancialPlan['mode'])).map(e => ({ ...e }))),
  }), [draft]);
  const incomplete = draft.events.some(e => !complete(e, draft.mode)) ||
    draft.stored.some((events, i) => events.some(e => !complete(e, i as FinancialPlan['mode'])));
  const error = planError(normalized, months);
  const schedule = useMemo(() => error ? undefined : makeSchedule(normalized, months), [normalized, months, error]);

  function updateEvent(index: number, event: DraftEvent, nextMonth?: number) {
    setDraft(p => ({ ...p, events: p.events.map((e, i) => i === index ? event : e) }));
    if (nextMonth !== undefined) setMonth(Math.max(1, Math.min(months, nextMonth)));
  }
  function focusRow(index: number, field: 'field' | 'value') {
    setHighlight([index]);
    requestAnimationFrame(() => {
      const row = rows.current.get(index);
      row?.querySelector<HTMLElement>(field === 'field' ? 'select' : '[data-control="value"] input')?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: 'nearest' });
    });
  }
  function blockers(indexes: number[]) {
    if (!indexes.length) return;
    setHighlight(indexes);
    requestAnimationFrame(() => {
      const row = rows.current.get(indexes[0]);
      row?.querySelector<HTMLElement>('select')?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: 'nearest' });
    });
  }
  function changeShape(index: number, key: 'field' | 'direction' | 'unit' | 'frequency', value: string) {
    const e = draft.events[index];
    let next: DraftEvent = { ...e };
    if (key === 'field') next.field = value as DraftEvent['field'];
    if (key === 'direction') next.direction = value as DraftEvent['direction'];
    const share = next.field === 'amount' && draft.mode === 1;
    const wasShare = e.field === 'amount' && draft.mode === 1;
    const exact = next.direction === 'set';
    const oldExact = e.direction === 'set';
    let frequency = key === 'frequency' ? value : cadence(e);
    if (exact) frequency = 'period';
    const kind = frequency === 'once' ? 'delta' : frequency === 'period' ? 'offset' : 'rate';
    next = { ...next, kind, unit: exact || share ? 'cash' : key === 'unit' ? value as PlanEvent['unit'] : oldExact || wasShare ? 'percent' : e.unit };
    if (kind === 'rate') next.step = frequency === 'monthly' ? 1 : 12;
    else delete next.step;
    if (kind === 'delta') delete next.until;
    else if (e.kind === 'delta' || !e.until && kind === 'offset') next.until = kind === 'rate' ? 0 : next.start;
    else next.until = e.until;
    if (next.unit !== e.unit || exact !== oldExact || share !== wasShare) next.value = NaN;
    else if (Number.isFinite(e.value)) next.value = Math.abs(e.value) * (next.direction === 'down' ? -1 : 1);
    const needsFit = next.field !== e.field || next.kind !== e.kind || exact !== oldExact;
    if (needsFit && next.field && next.direction) {
      const candidate = asEvent(next);
      const others = draft.events.filter((x, i) => i !== index && x.field && x.direction).map(asEvent);
      const gaps = freePeriods([...others, candidate], candidate, horizon);
      if (!gaps.length) return;
      const gap = gaps.find(([a, b]) => a <= next.start && next.start <= b) ??
        gaps.find(([a]) => a >= next.start) ?? gaps[0];
      next.start = Math.max(gap[0], Math.min(next.start, gap[1]));
      if (kind !== 'delta') {
        const duration = e.kind === 'delta' && kind === 'rate' ? horizon :
          e.kind === 'delta' && kind === 'offset' ? (draft.clock === 'years' ? 12 : 1) :
          Math.max(1, endOf(e, horizon) - e.start + 1);
        const until = Math.min(gap[1], next.start + duration - 1);
        next.until = kind === 'rate' && until === horizon ? 0 : until;
      }
    }
    updateEvent(index, next);
  }

  function add() {
    const index = draft.events.length;
    const event: DraftEvent = { field: '', direction: '', kind: 'delta', unit: 'percent', value: NaN, start: month };
    setDraft(p => ({ ...p, events: [...p.events, event] }));
    requestAnimationFrame(() => rows.current.get(index)?.querySelector('select')?.focus());
  }
  function remove(index: number) {
    setDraft(p => ({ ...p, events: p.events.filter((_, i) => i !== index) }));
    setHighlight([]);
    requestAnimationFrame(() => {
      const row = rows.current.get(Math.min(index, draft.events.length - 2));
      if (row) row.querySelector('select')?.focus();
      else addButton.current?.focus();
    });
  }
  function apply() {
    setSubmitted(true);
    if (incomplete || error) {
      requestAnimationFrame(() => errorRef.current?.focus());
      return;
    }
    const result = clone(normalized);
    for (const events of [result.events, ...result.stored])
      for (const e of events) if (e.name !== undefined) e.name = e.name.trim();
    onApply(result);
  }
  const starting = (n: number) => Number.isFinite(n) ? n : '';
  return <Modal title="Income & budget over time" className="planning-dialog form-scroll" onClose={onClose} dismissOnBackdrop={false}>
    <form noValidate onSubmit={ev => { ev.preventDefault(); apply(); }}
      onPointerDown={ev => { if (!(ev.target as HTMLElement).closest('.planning-highlight')) setHighlight([]); }}>
      <header className="planning-header">
        <div><h2>Income &amp; budget over time</h2><p className="planning-caption">Shared plan · {months / 12} years</p></div>
        <button type="button" className="control control-quiet" aria-label="Close without applying" onClick={onClose}><X size={19} /></button>
      </header>
      <article className="planning-body">
        <div className="planning-base">
          <Select label="Budget method" help="Choose how much net income goes to housing and investing each month. Fixed amounts and shares are capped at net income." value={String(draft.mode)} options={methods.map((label, i) => ({ value: String(i), label }))}
            onChange={v => setDraft(p => switchMethod(p, Number(v) as FinancialPlan['mode']))} />
          <label className="planning-label">Net income (PLN/mo)
            <input type="number" min={0} step=".01" value={starting(draft.income)}
              onChange={ev => { const income = ev.currentTarget.valueAsNumber; setDraft(p => ({ ...p, income })); }} />
          </label>
          <label className="planning-label">{amountLabels[draft.mode]}
            <input type="number" min={0} max={draft.mode === 1 ? 100 : undefined} step=".01" value={starting(draft.amounts[draft.mode])}
              onChange={ev => {
                const value = ev.currentTarget.valueAsNumber;
                setDraft(p => ({ ...p, amounts: p.amounts.map((n, i) => i === p.mode ? value : n) as FinancialPlan['amounts'] }));
              }} />
          </label>
        </div>
        {schedule ? <PlanProjection plan={normalized} schedule={schedule} months={months} month={month}
          onMonth={setMonth} onRule={i => {
            const original = draft.events.filter(e => complete(e, draft.mode))[i];
            const index = draft.events.indexOf(original);
            if (index >= 0) focusRow(index, 'value');
          }} /> : <p className="planning-error" role="alert">{error}</p>}
        <div className="planning-schedule-head">
          <h3>Scheduled changes</h3>
          <div className="planning-actions">
            <div className="segments" role="group" aria-label="Schedule periods">
              {(['years', 'months'] as const).map(clock => <button key={clock} type="button" className="segment"
                aria-pressed={draft.clock === clock} onClick={() => setDraft(p => ({ ...p, clock }))}>
                {clock === 'years' ? 'Years' : 'Months'}
              </button>)}
            </div>
            {months >= 36 && (backup || (!draft.events.length && !draft.stored.some(a => a.length))) &&
              <button type="button" className="control control-quiet" onClick={() => {
                if (backup) { setDraft(backup); setBackup(null); }
                else { setBackup(clone(draft)); const example = familyExample(); setDraft(p => ({ ...p, ...example, clock: p.clock })); }
              }}>{backup ? 'Undo example' : 'Try a family example'}</button>}
            <button type="button" ref={addButton} className="control control-secondary text-accent" onClick={add}><Plus size={16} /> Add change</button>
          </div>
        </div>
        {months >= 36 && months < 300 && !backup && !draft.events.length && !draft.stored.some(a => a.length) && <p className="planning-caption">The family example previews through your horizon and keeps future rules.</p>}
        {backup && months < 300 && <p className="planning-caption">The preview ends at your horizon. Future example rules remain saved.</p>}
        <div className="planning-changes">
          {draft.events.map((e, i) => {
            const share = e.field === 'amount' && draft.mode === 1;
            const exact = e.direction === 'set';
            const event = asEvent(e);
            const others = draft.events.filter((x, j) => i !== j && x.field && x.direction).map(asEvent);
            const available = (override: Partial<PlanEvent>) => {
              const candidate = { ...event, ...override };
              return freePeriods([...others, candidate], candidate, horizon).length > 0;
            };
            const freq = cadence(e);
            const target = e.field === 'income' ? 'var(--finance-income)' : e.field === 'amount'
              ? draft.mode === 2 ? 'var(--finance-other-expenses)' : 'var(--finance-budget)' : 'var(--app-muted)';
            const icon = e.field === 'income' ? <Banknote size={15} /> : e.field === 'amount' ?
              draft.mode === 2 ? <Receipt size={15} /> : <Wallet size={15} /> : undefined;
            const actionIcon = e.direction === 'up' ? <ArrowUp size={14} /> : e.direction === 'down' ? <ArrowDown size={14} /> : exact ? <Equal size={14} /> : undefined;
            return <div key={i} ref={node => { if (node) rows.current.set(i, node); else rows.current.delete(i); }}
              style={{ '--target': target } as React.CSSProperties}
              className={'planning-change' + (highlight.includes(i) ? ' planning-highlight' : '')}
              onBlur={ev => {
                if (!(ev.relatedTarget as HTMLElement | null)?.closest('.planning-highlight')) setHighlight([]);
              }}>
              <div data-control="field">
                <Select label="Applies to" value={e.field} icon={icon} options={[
                  { value: '', label: 'Choose…' },
                  { value: 'income', label: 'Net income', disabled: e.field !== 'income' && !available({ field: 'income' }) },
                  { value: 'amount', label: amountNames[draft.mode], disabled: e.field !== 'amount' && !available({ field: 'amount' }) },
                ]} onChange={v => changeShape(i, 'field', v)} />
              </div>
              <Select label="Change" value={e.direction} icon={actionIcon} options={[
                { value: '', label: 'Choose…' }, { value: 'up', label: 'Increase' }, { value: 'down', label: 'Decrease' },
                { value: 'set', label: 'Set to', disabled: !exact && !!e.field && !available({ direction: 'set', kind: 'offset' }) },
              ]} onChange={v => changeShape(i, 'direction', v)} />
              <Select label="Unit" value={e.unit} disabled={exact || share} options={share ? [{ value: 'cash', label: exact ? '%' : 'pp' }] :
                exact ? [{ value: 'cash', label: 'PLN' }] : [{ value: 'percent', label: '%' }, { value: 'cash', label: 'PLN' }]}
                onChange={v => changeShape(i, 'unit', v)} />
              <label className="planning-label" data-control="value">Value
                <input type="number" step=".01" min={exact ? 0 : .01}
                  max={share || e.unit === 'percent' && e.direction === 'down' ? 100 : 1000000}
                  aria-label={'Value for change ' + (i + 1)} value={numberValue(e.value)}
                  onChange={ev => updateEvent(i, { ...e, value: ev.currentTarget.valueAsNumber * (e.direction === 'down' ? -1 : 1) })} />
              </label>
              <Select label="Frequency" value={freq} disabled={exact} options={[
                { value: 'once', label: 'Once' }, { value: 'monthly', label: 'Monthly', disabled: freq !== 'monthly' && !!e.field && !available({ kind: 'rate' }) },
                { value: 'annual', label: 'Yearly', disabled: freq !== 'annual' && !!e.field && !available({ kind: 'rate' }) },
                { value: 'period', label: 'Temporary', disabled: freq !== 'period' && !!e.field && !available({ kind: 'offset' }) },
              ]} onChange={v => changeShape(i, 'frequency', v)} />
              <label className="planning-label planning-note">Change note
                <input type="text" maxLength={32} placeholder="Optional" aria-label={'Optional note for change ' + (i + 1)}
                  value={e.name ?? ''} onChange={ev => updateEvent(i, { ...e, name: ev.currentTarget.value })} />
              </label>
              <PeriodEditor event={e} index={i} events={draft.events} horizon={horizon} months={months} clock={draft.clock}
                onChange={(next, t) => updateEvent(i, next, t)} onBlockers={blockers} />
              <button type="button" className="control control-quiet planning-delete" aria-label={'Remove change ' + (i + 1)}
                onClick={() => remove(i)}><Trash2 size={16} /></button>
            </div>;
          })}
        </div>
        <p className="planning-caption">{draft.events.length ?
          'Drag the handles or enter dates. Select a free section to move the period, or a striped section to show the blocking changes.' :
          'Add a change to model income or budget over time.'}</p>
        {draft.events.some(e => e.direction === 'set') && <p className="planning-caption">Set to holds the value for the entire period. Other changes to the same metric need a separate period.</p>}
      </article>
      <footer className="planning-footer">
        {(incomplete || submitted && error) && <p ref={errorRef} tabIndex={-1} role="status" className="planning-warning">
          {incomplete ? 'Complete each change to include it in the projection and apply the plan.' : error}
        </p>}
        {!!draft.events.length && <button type="button" className="control control-quiet planning-clear" onClick={() => {
          setDraft(p => ({ ...p, events: [] })); setHighlight([]); addButton.current?.focus();
        }}>Clear changes</button>}
        <div className="planning-actions">
          <button type="button" className="control control-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="control control-primary">Apply changes</button>
        </div>
      </footer>
    </form>
  </Modal>;
}
