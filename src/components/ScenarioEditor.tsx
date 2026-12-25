import { useContext, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpRight, Copy, Ellipsis, Pencil, Plus, X } from 'lucide-react';
import type { TermKey } from '../logic/lockedTerms';
import { displayNames, scenarioColor, TERM_LABELS } from '../config/constants';
import { costAtStart } from '../logic/comparison';
import { formatMoney } from '../utils/helpers';
import type { PropertyId, PropertyInputs, Scenario, SimulationResult } from '../models/types';
import { TermLock, type TermControls } from './TermLocks';
import { Field, Input } from './ui/Input';
import { Modal } from './ui/Modal';
import { SettingsDisclosure, SettingsMenu } from './ui/SettingsDisclosure';
import { InputIssueContext, useFieldIssue } from './ui/fieldIssue';
import { action, fieldRow, fields, rowAction, select } from './ui/settingsFields';

interface ScenarioEditorProps extends TermControls {
  scenario: Scenario;
  result?: SimulationResult;
  name: string;
  properties: PropertyInputs[];
  index: number;
  count: number;
  onChange: (scenario: Scenario) => void;
  onClose: () => void;
  onDuplicate: () => void;
  onMove: (by: -1 | 1) => void;
  onEditProperty: (id: PropertyId) => void;
  onAddProperty: (original?: PropertyInputs) => void;
}

function isNumericTerm(key: string): key is Exclude<TermKey, 'paymentType'> {
  return key !== 'paymentType' && Object.hasOwn(TERM_LABELS, key);
}

function numericLocks(controls: TermControls) {
  return (key: string) => isNumericTerm(key)
    ? { value: controls.locks?.[key], button: <TermLock term={key} {...controls} /> }
    : undefined;
}

function offerFields(s: Scenario, scope: string, update: (next: Scenario) => void, controls: TermControls): { terms: ReactNode; details?: ReactNode } {
  if (s.kind === 'cash') {
    return { terms: fields(scope, s, update)('cashDiscountPct', 'Cash Discount', '%', 'Reduces the price paid and purchase fees, not the market value. Zero means no discount.') };
  }
  if (s.kind === 'rent') {
    const field = fields(scope, s, update, numericLocks(controls));
    return {
      terms: <>
        <div className={fieldRow}>
          {field('initialMonthlyRent', 'Rent', 'PLN/mo', 'Monthly rent for this lease only, separate from temporary rent before move-in.')}
          {field('rentInflationAnnual', 'Rent Growth', '%/yr', 'Annual change from months 13, 25 and so on.')}
        </div>
        <section className="space-y-2" aria-labelledby={`${scope}-fees`}>
          <h3 id={`${scope}-fees`} className="text-sm font-semibold">Deposit and fees</h3>
          <div className={fieldRow}>
            {field('rentDepositMonths', 'Deposit', 'months', 'Paid up front in full. Only the recoverable share remains an asset.')}
            {field('depositReturnRate', 'Deposit Return', '%', 'Recoverable share counted once, not available for monthly expenses.')}
            {field('rentAgentFeeMonths', 'Agent Fee', 'months', 'Non-refundable one-time fee in months of initial rent.')}
          </div>
        </section>
      </>,
      details: field('renterInsuranceYear', 'Renter Insurance', 'PLN/yr', 'Fixed annual premium, charged in monthly instalments.'),
    };
  }
  const field = fields(scope, s, update, numericLocks(controls));
  const extras = s.lumpSumPrepayments;
  const setExtras = (lumpSumPrepayments: typeof extras) => update({ ...s, lumpSumPrepayments });
  return {
    terms: <div className="form-grid min-[440px]:grid-cols-2" role="group" aria-label="Loan terms">
      {field('mortgageRateNominal', 'Interest Rate', '%/yr', 'Nominal annual rate after the introductory period or from month one.')}
      {field('mortgageTermYears', 'Term', 'years', 'Contractual loan length, independent of the comparison horizon.')}
      {field('downPaymentPct', 'Down Payment', '%', 'Percentage paid upfront. The balance is borrowed.')}
      <Field id={`${scope}-paymentType`} label="Payment Type" labelAction={<TermLock term="paymentType" {...controls} />} className="w-full">
        <select id={`${scope}-paymentType`} className={`${select} disabled:bg-accent-soft disabled:text-accent`}
          disabled={controls.locks?.paymentType !== undefined} value={controls.locks?.paymentType ?? s.paymentType}
          onChange={e => update({ ...s, paymentType: e.target.value === 'linear' ? 'linear' : 'annuity' })}>
          <option value="annuity">Annuity (equal)</option><option value="linear">Linear (decreasing)</option>
        </select>
      </Field>
    </div>,
    details: <>
      <section className="space-y-2" aria-labelledby={`${scope}-repayment`}>
        <h3 id={`${scope}-repayment`} className="text-sm font-semibold">Early repayment</h3>
        {field('extraMonthlyPrincipal', 'Extra Payment', 'PLN/mo', 'Extra principal, capped at the debt left. Does not increase the budget.')}
        {extras.map((payment, i) => {
          const set = (value: typeof payment) => setExtras(extras.map((x, j) => i === j ? value : x));
          return <div key={i} className="form-grid max-w-sm grid-cols-[minmax(0,8rem)_minmax(0,12rem)_auto] gap-x-2">
            <Input id={`${scope}-month-${i}`} label="Payment Month" type="number" value={payment.monthIndex}
              tooltip="Month after closing, starting at 1. No payment is made after payoff."
              onChange={e => set({ ...payment, monthIndex: e.target.valueAsNumber })} />
            <Input id={`${scope}-amount-${i}`} label="Prepayment" type="number" suffix="PLN" value={payment.amount}
              tooltip="One-time extra principal, on top of any monthly extra payment."
              onChange={e => set({ ...payment, amount: e.target.valueAsNumber })} />
            <div className="form-field">
              <button aria-label="Remove prepayment" title="Remove prepayment" className={rowAction}
                onClick={() => setExtras(extras.filter((_, j) => j !== i))}><X size={15} aria-hidden="true" /></button>
            </div>
          </div>;
        })}
        <button className={action} onClick={() => setExtras([...extras, { monthIndex: 1, amount: 0 }])}><Plus size={14} aria-hidden="true"/>Add prepayment</button>
      </section>
      <section className="space-y-2 border-t border-edge pt-3" aria-labelledby={`${scope}-intro`}>
        <h3 id={`${scope}-intro`} className="text-sm font-semibold">Introductory rate</h3>
        <div className={fieldRow}>
          {field('introductoryTermYears', 'Intro Period', 'years', 'Years at the initial rate. Set to zero to use the regular rate from the start.', 0)}
          {(s.introductoryTermYears ?? 0) > 0 && field('introductoryRate', 'Intro Rate', '%/yr', 'Enter the introductory rate explicitly, including zero if applicable.')}
        </div>
      </section>
      <section className="space-y-2 border-t border-edge pt-3" aria-labelledby={`${scope}-insurance`}>
        <h3 id={`${scope}-insurance`} className="text-sm font-semibold">Insurance</h3>
        {field('ownerInsuranceYear', 'Property Insurance', 'PLN/yr', 'Annual property premium charged monthly, indexed by CPI. Continues after payoff.')}
        <label className="flex min-h-6 cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={s.pmiEnabled}
          onChange={e => update({ ...s, pmiEnabled: e.target.checked })} />PMI (Mortgage Insurance)</label>
        {s.pmiEnabled && <div className={fieldRow}>
          {field('pmiRateAnnual', 'PMI Rate', '%/yr', 'Annual premium on the outstanding loan.')}
          {field('pmiCancelLtvThreshold', 'PMI Cancel LTV', '%', 'Charged when opening debt exceeds this share of month-end value.')}
        </div>}
      </section>
    </>,
  };
}

function EditorPreview({ result, id }: { result?: SimulationResult; id: string }) {
  if (!result) return <p role="status" className="text-xs text-muted">Updating preview…</p>;
  const state = result.availability[id];
  const metrics = [
    ['At signing', costAtStart(result, id)],
    ['First month', result.scenarios[id]?.cashFlow[1]],
    [`Net worth · yr ${result.horizonMonths / 12}`, result.metrics.finalNetWorth[id]],
  ] as const;
  return <div role="status" aria-label="Scenario preview" className="min-w-0 flex-1 text-xs text-muted">
    {state?.status === 'insufficient' || state?.status === 'shortfall'
      ? <p className="font-medium text-caution">{state.status === 'shortfall' ? `Stopped in month ${state.month}` : 'Not enough savings'}. Short by {formatMoney(state.missing)} of {formatMoney(state.required)} {state.status === 'shortfall' ? 'due' : 'upfront'}.</p>
      : <dl className="grid gap-1 min-[440px]:grid-cols-3">
        {metrics.map(([label, amount]) => <div key={label} className="flex flex-wrap justify-between min-[440px]:block">
          <dt>{label}</dt>
          <dd className="font-semibold text-ink tabular-nums [overflow-wrap:anywhere] min-[440px]:mt-1">{amount === undefined ? '—' : formatMoney(amount)}</dd>
        </div>)}
      </dl>}
  </div>;
}

export function ScenarioEditor({ result, scenario: s, name, properties, index, count, onChange, onClose, onDuplicate, onMove, onEditProperty, onAddProperty, ...controls }: ScenarioEditorProps) {
  const error = useContext(InputIssueContext);
  const [renaming, setRenaming] = useState(!s.name.trim());
  const scope = `scenario-${s.id}`;
  const ownIssue = error?.scenarioId === s.id && error.field.startsWith(scope + '-');
  const propertyField = `${scope}-propertyId`;
  const propertyIssue = useFieldIssue(propertyField);
  const property = s.kind === 'rent' ? undefined : properties.find(p => p.id === s.propertyId);
  const propertyNames = displayNames(properties);
  const { terms, details } = s.enabled ? offerFields(s, scope, onChange, controls) : {};
  return <Modal id="scenario-editor" title={`Edit ${name}`}
    className="max-h-[calc(100dvh-2rem)] max-w-lg flex-col overflow-hidden open:flex" onClose={onClose} dismissOnBackdrop={false}>
    <header className="relative z-10 flex shrink-0 items-center justify-between gap-2 border-b border-edge px-4 py-3 sm:px-5">
      <div className="flex min-w-0 items-center gap-2.5">
        <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: scenarioColor(s.id) }} />
        <h2 id="scenario-editor-title" tabIndex={-1} className={renaming ? 'sr-only' : 'min-w-0 text-lg font-semibold [overflow-wrap:anywhere]'}>Edit {name}</h2>
        {renaming && <Input autoFocus id={`${scope}-name`} label="Scenario name" className="w-full max-w-56"
          value={s.name} onChange={e => onChange({ ...s, name: e.target.value })}
          onKeyDown={e => {
            if (e.key !== 'Enter' || !s.name.trim()) return;
            setRenaming(false);
            document.getElementById('scenario-editor-title')?.focus();
          }} />}
      </div>
      <div className="flex items-center gap-1">
        <SettingsMenu label={<Ellipsis size={18} aria-hidden="true" />} ariaLabel={`Actions for ${name}`}>
          <button className="flex items-center gap-2" onClick={() => {
            if (renaming) document.getElementById(`${scope}-name`)?.focus();
            else setRenaming(true);
          }}><Pencil size={14} aria-hidden="true" />Rename</button>
          <button className="flex items-center gap-2" onClick={onDuplicate}><Copy size={14} aria-hidden="true" />Duplicate</button>
          <button className="flex items-center gap-2" onClick={() => onMove(-1)} disabled={index <= 0}>
            <ArrowUp size={14} aria-hidden="true" />Move up
          </button>
          <button className="flex items-center gap-2" onClick={() => onMove(1)} disabled={index < 0 || index === count - 1}>
            <ArrowDown size={14} aria-hidden="true" />Move down
          </button>
        </SettingsMenu>
        <button className="control control-quiet" title="Close editor" onClick={onClose}>
          <X size={17} aria-hidden="true" /><span className="sr-only">Close editor</span>
        </button>
      </div>
    </header>
    <div className="form-scroll min-h-0 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
      {s.enabled && s.kind !== 'cash' && <p className="text-xs leading-5 text-muted">
        Lock terms for all {s.kind === 'mortgage' ? 'mortgages' : 'rentals'}. Unlock to restore each offer’s values.
      </p>}
      {s.enabled ? terms : <p className="text-sm text-muted">Use Add scenario to bring this scenario back and edit its financial terms.</p>}
      {s.kind !== 'rent' && <div className="form-grid items-start justify-start gap-x-2 min-[440px]:grid-cols-[minmax(0,13rem)_auto]">
        <Field id={propertyField} label="Property" tooltip="All offers linked to the same property share its price and costs. Use Property actions to copy it for this offer." note={propertyIssue
          && <p id={`${propertyField}-error`} role="alert" className="text-xs text-danger [overflow-wrap:anywhere]">{propertyIssue}</p>}>
          <select id={propertyField} className={`${select}${propertyIssue ? ' field-invalid' : ''}`} value={s.propertyId}
            aria-invalid={Boolean(propertyIssue)} aria-describedby={propertyIssue ? `${propertyField}-error` : undefined}
            onChange={e => onChange({ ...s, propertyId: e.target.value })}>
            {!property && <option value={s.propertyId} disabled>Select a property</option>}
            {properties.map(p => <option key={p.id} value={p.id}>{propertyNames[p.id]}</option>)}
          </select>
        </Field>
        <div className="form-field">
          <div className="row-start-2 flex items-center gap-1">
            {property && <button className="control control-quiet" onClick={() => onEditProperty(property.id)}>
              <ArrowUpRight size={14} aria-hidden="true" />Edit property
            </button>}
            <SettingsMenu label={<Ellipsis size={16} aria-hidden="true" />} ariaLabel="Property actions">
              {property && <button className="flex items-center gap-2" onClick={() => onAddProperty(property)}>
                <Copy size={14} aria-hidden="true" />Copy property
              </button>}
              <button className="flex items-center gap-2" onClick={() => onAddProperty()}>
                <Plus size={14} aria-hidden="true" />New property
              </button>
            </SettingsMenu>
          </div>
        </div>
      </div>}
      {property && Number.isFinite(property.propertyPrice) && <p className="-mt-3 text-xs text-muted [overflow-wrap:anywhere]">
        {formatMoney(property.propertyPrice)}{property.locationLabel && ` · ${property.locationLabel}`}
        {property.moveInDelayMonths > 0 && ` · Temporary rent for ${property.moveInDelayMonths} mo`}
      </p>}
      {s.enabled && <SettingsDisclosure title="Advanced" className="rounded-lg border border-edge">
        {details}
        <section className={`space-y-2${details ? ' border-t border-edge pt-3' : ''}`} aria-labelledby={`${scope}-investing`}>
          <h3 id={`${scope}-investing`} className="text-sm font-semibold">Investing</h3>
          <p className="text-xs text-muted">Only the invested share of any surplus counts toward net worth. Lock this share across all scenarios.</p>
          {fields(scope, s, onChange, numericLocks(controls))('investmentDiscipline', 'Investment Discipline', '%',
            'Share of positive monthly surplus invested. Deficits always draw the full amount from the portfolio.')}
        </section>
      </SettingsDisclosure>}
    </div>
    <footer className="flex min-h-20 shrink-0 items-center justify-between gap-3 border-t border-edge bg-soft px-4 py-3 sm:px-5">
      <div className="min-w-0 flex-1">
        {error ? <div className="text-xs text-caution [overflow-wrap:anywhere]">
          {ownIssue
            ? <button className="min-h-7 cursor-pointer font-medium underline underline-offset-2" onClick={() => {
              const field = document.getElementById(error.field);
              const group = field?.closest('details');
              if (group) group.open = true;
              field?.focus();
            }}>Review highlighted field to update preview</button>
            : <p role="status">{error.message}</p>}
        </div> : <>
          <EditorPreview id={s.id} result={result} />
          <p className="mt-1 text-xs text-muted">Changes apply automatically when valid.</p>
        </>}
      </div>
      <button className="control control-primary shrink-0" onClick={onClose}>Done</button>
    </footer>
  </Modal>;
}
