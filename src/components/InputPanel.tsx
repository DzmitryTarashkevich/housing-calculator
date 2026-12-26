import { useState } from 'react';
import { AdvancedPlanning } from './planning/AdvancedPlanning';
import { staticPlan } from '../logic/planning';
import { useFieldIssue } from './ui/fieldIssue';
import { ChartLine, Wallet, Plus, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import type { PropertyInputs, SimulationInput, SimulationResult } from '../models/types';
import { displayNames } from '../config/constants';
import { applicableSettings } from '../logic/engine';
import { formatMoney, formatRate, formatWholeMoney } from '../utils/helpers';
import { Field, Input } from './ui/Input';
import { SettingsDisclosure } from './ui/SettingsDisclosure';
import { action, fieldGrid as grid, fields, rowAction, select } from './ui/settingsFields';

export interface InputPersistence {
  remember: boolean;
  status?: string;
  saved: boolean;
  resetStep: 'idle' | 'confirm' | 'undo';
  onRemember: (remember: boolean) => void;
  onResetRequest: () => void;
  onResetConfirm: () => void;
  onResetCancel: () => void;
  onUndo: () => void;
}

interface InputPanelProps {
  input: SimulationInput;
  onChange: (next: SimulationInput) => void;
  result?: SimulationResult;
  current: boolean;
  persistence: InputPersistence;
}

const section = 'space-y-2.5 border-t border-edge pt-3';
const heading = 'text-sm font-semibold';
const groupLabel = 'eyebrow';

export function InputPanel({ input, onChange, result, current, persistence }: InputPanelProps) {
  const { user, scenarios, properties, tax, macro } = input;
  const [editing, setEditing] = useState(false);
  const automatic = !user.plan && user.maxHousingBudget === undefined;
  const planIssue = useFieldIssue('common-maxHousingBudget');
  const { hasBuyers, hasDelay, hasMortgage, used } = applicableSettings(input);
  const names = displayNames(scenarios);
  const propertyNames = displayNames(properties);
  const profile = fields('common', user, user => onChange({ ...input, user }));
  const market = fields('common', macro, macro => onChange({ ...input, macro }));
  const taxes = fields('common', tax, tax => onChange({ ...input, tax }));
  const temporary = fields('temporary', input.temporaryRent, temporaryRent => onChange({ ...input, temporaryRent }));

  function propertyEditor(p: PropertyInputs) {
    const links = scenarios.filter(s => s.kind !== 'rent' && s.propertyId === p.id);
    const scope = `property-${p.id}`;
    const update = (next: PropertyInputs) => onChange({ ...input, properties: properties.map(x => x.id === p.id ? next : x) });
    const field = fields(scope, p, update);
    const points = p.maintenance.points;
    const setPoints = (points: typeof p.maintenance.points) => update({ ...p, maintenance: { points } });
    return <SettingsDisclosure key={p.id} id={`${scope}-summary`} title={<>
      <span className="block font-semibold [overflow-wrap:anywhere]">{propertyNames[p.id]}</span>
      {p.locationLabel && <span className="block text-xs font-normal text-muted [overflow-wrap:anywhere]">{p.locationLabel}</span>}
      <span className="block text-xs font-normal tabular-nums text-muted [overflow-wrap:anywhere]">
        {Number.isFinite(p.propertyPrice) ? formatMoney(p.propertyPrice) : '—'} ·{' '}
        {Number.isFinite(p.sizeSqm) ? `${p.sizeSqm} m²` : '—'} ·{' '}
        HOA {Number.isFinite(p.hoaMonthly) ? `${formatMoney(p.hoaMonthly)}/mo` : '—'}
      </span>
      <span className="mt-0.5 block text-xs font-normal text-muted [overflow-wrap:anywhere]">
        {links.length ? `Used by: ${links.map(s => names[s.id]).join(', ')}` : 'Not linked'}
      </span>
    </>}>
      {used.has(p.id) ? <>
        {links.length > 1 && <p className="text-xs text-muted">Changes apply to all linked scenarios. To edit just one, use Copy property in that scenario.</p>}
        <h4 className={groupLabel}>Property details</h4>
        <Input id={`${scope}-name`} label="Property name" tooltip="Identifies this home for all linked offers."
          value={p.name} onChange={e => update({ ...p, name: e.target.value })} />
        <Input label="Location" tooltip="Optional description. Does not affect costs or tax rules."
          value={p.locationLabel ?? ''} onChange={e => update({ ...p, locationLabel: e.target.value })} />
        <div className={grid}>
          {field('propertyPrice', 'Price', 'PLN', 'Market value before any cash discount. Sets the basis for appreciation.')}
          {field('sizeSqm', 'Size', 'm²', 'Area used when property tax is per square metre.')}
        </div>
        <h4 className={groupLabel}>Transaction costs</h4>
        <div className={grid}>
          {field('buyClosingCostsPct', 'Buy Costs', '%', 'One-time fees on the actual price paid, including any discount.')}
          {field('sellClosingCostsPct', 'Sell Costs', '%', 'Share of market value deducted from proceeds when estimating equity.')}
        </div>
        <h4 className={groupLabel}>Ownership</h4>
        <div className={grid}>
          {field('hoaMonthly', 'HOA', 'PLN/mo', 'Monthly building fees from move-in, adjusted by CPI.')}
          {field('moveInDelayMonths', 'Move-in Delay', 'months', 'For up to 24 months pay temporary rent instead of HOA and maintenance. Taxes and any mortgage start immediately.')}
        </div>
        <div className="space-y-2 border-t border-edge pt-2">
          <h5 className={groupLabel}>Maintenance</h5>
          <p className="text-xs text-muted">Rates depend on years since purchase. No points means no maintenance costs.</p>
          {points.map((point, i) => {
            const set = (value: typeof point) => setPoints(points.map((x, j) => i === j ? value : x));
            return <div key={i} className="form-grid grid-cols-[repeat(2,minmax(0,1fr))_auto] gap-x-2">
              <Input id={`${scope}-age-${i}`} label="Age" type="number" step="any" suffix="years" value={point.ageYears}
                tooltip="Years since closing, including any move-in delay."
                onChange={e => set({ ...point, ageYears: e.target.valueAsNumber })} />
              <Input id={`${scope}-rate-${i}`} label="Annual rate" type="number" step="any" suffix="%" value={Number((point.annualRate * 100).toPrecision(12))}
                tooltip="Annual maintenance as a share of market value at this age."
                onChange={e => set({ ...point, annualRate: e.target.valueAsNumber / 100 })} />
              <div className="form-field">
                <button className={rowAction} aria-label="Remove maintenance point" title="Remove maintenance point"
                  onClick={() => setPoints(points.filter((_, j) => j !== i))}><X size={15} aria-hidden="true" /></button>
              </div>
            </div>;
          })}
          <button className={action} onClick={() => setPoints([...points, { ageYears: 0, annualRate: 0 }])}><Plus size={14} aria-hidden="true"/>Add maintenance point</button>
        </div>
      </> : links.length ? <p className="text-xs">Use Add scenario to bring back a linked scenario and edit this property.</p> :
        <button className={action} onClick={() => onChange({ ...input, properties: properties.filter(x => x.id !== p.id) })}>Remove property</button>}
    </SettingsDisclosure>;
  }

  return <aside aria-labelledby="shared-settings-title" className="work-panel form-scroll min-w-0 space-y-3 p-4 lg:sticky lg:top-3 lg:max-h-[calc(100dvh-1.5rem)] lg:overflow-y-auto">
    <h2 id="shared-settings-title" className="flex items-center gap-2 text-base font-semibold">
      <SlidersHorizontal size={17} aria-hidden="true" className="text-muted" />Shared settings
    </h2>
    <section className={section}>
      <h3 className={heading}>Finances</h3>
      <div className={grid}>
        {profile('initialSavings', 'Savings', 'PLN', 'Each alternative starts with the same capital before any transaction.')}
        {fields('common', input, onChange)('horizonYears', 'Time Horizon', 'years', 'Use the same comparison period for all scenarios.')}
      </div>
      {scenarios.some(s => s.enabled && s.kind === 'mortgage' && (input.lockedTerms?.mortgageTermYears ?? s.mortgageTermYears) > input.horizonYears) &&
        <p className="text-xs text-muted">The comparison ends before a mortgage term. Net worth includes any remaining debt.</p>}
    </section>
    <section className={section}>
      <h3 className={`${heading} flex items-center gap-2`}><Wallet size={16} aria-hidden="true" className="text-muted" />Income &amp; budget</h3>
      <div className={grid}>
        <Input id="common-monthlyNetIncome" type="number" step="any" label="Monthly Income" suffix="PLN/mo"
          tooltip="Starting net pay before scheduled changes. All scenarios share one plan."
          value={user.monthlyNetIncome} onChange={e => {
            const income = e.currentTarget.valueAsNumber;
            onChange({ ...input, user: { ...user, monthlyNetIncome: income, plan: user.plan && { ...user.plan, income } } });
          }} />
        {user.plan || automatic ? <Field label="Budget" tooltip={automatic
          ? 'Auto uses the highest mandatory first payment among offers you can start, assuming immediate move-in. It excludes temporary rent and extra principal.'
          : 'Month 1 after scheduled changes. This amount is shared across scenarios and covers housing and investing.'}>
          <div className={`field-control flex items-center px-2.5 text-sm font-medium tabular-nums [overflow-wrap:anywhere] ${current && result && result.schedule.budget[1] < 0 ? 'text-danger' : ''}`}>
            {current && result ? formatWholeMoney(result.schedule.budget[1]) + '/mo' : '—'}
          </div>
        </Field> : profile('maxHousingBudget', 'Monthly Budget', 'PLN/mo', 'Fixed amount for housing and investing, capped at net income. Use Advanced planning to schedule changes.')}
      </div>
      {user.plan ? user.plan.events.length > 0 && <p className="text-xs text-muted">
        {user.plan.events.length} scheduled {user.plan.events.length === 1 ? 'change' : 'changes'}
      </p> : <div className="flex items-center justify-between gap-2 text-xs text-muted">
        <span>{automatic ? 'Automatic budget' : result?.incomeLimited ? 'Applied budget' : 'Fixed amount'} <strong className="font-semibold tabular-nums text-ink">
          {current && result?.incomeLimited && !automatic ? formatMoney(result.budgetBase) : ''}
        </strong></span>
        {automatic ? <button id="common-maxHousingBudget" disabled={!current || !result}
          title="Keep the applied budget fixed." className={`${action} shrink-0`}
          onClick={() => current && result && onChange({ ...input, user: { ...user, maxHousingBudget: result.budgetBase } })}>Lock budget</button>
          : <button className={`${action} shrink-0`} title="Base the budget on the active offers"
            onClick={() => onChange({ ...input, user: { ...user, maxHousingBudget: undefined } })}>Auto</button>}
      </div>}
      {current && result?.incomeLimited && !user.plan && <p role="status" className="text-xs text-muted">
        Limited by Monthly Income (requested: {formatMoney(result.requestedBudget)}).
      </p>}
      <button type="button" id={user.plan ? 'common-maxHousingBudget' : undefined}
        className="control control-secondary w-full" aria-haspopup="dialog"
        disabled={!Number.isInteger(input.horizonYears) || input.horizonYears < 3 || input.horizonYears > 30 || (automatic && !current)}
        onClick={() => setEditing(true)}>
        <ChartLine size={15} aria-hidden="true" />Advanced planning
      </button>
      {user.plan && planIssue && <p role="alert" className="text-xs text-danger">{planIssue}</p>}
      {editing && <AdvancedPlanning months={input.horizonYears * 12}
        plan={user.plan ?? staticPlan(user.monthlyNetIncome, user.maxHousingBudget ?? result?.budgetBase ?? 0)}
        onClose={() => setEditing(false)} onApply={plan => {
          const fixed = plan.mode === 0 && !plan.events.length && !plan.stored.some(items => items.length);
          onChange({ ...input, user: { ...user, monthlyNetIncome: plan.income,
            maxHousingBudget: plan.amounts[0], plan: fixed ? undefined : plan } });
          setEditing(false);
        }} />}
    </section>
    {scenarios.some(s => s.kind !== 'rent') && <section className={section}>
      <h3 className={heading}>Properties</h3>
      <div className="-mx-2.5 divide-y divide-edge">{properties.map(propertyEditor)}</div>
      {used.size > 1 && <p className="text-xs text-muted">Utilities are excluded, even when properties differ.</p>}
      {hasDelay && <div className="space-y-2">
        <h4 className={groupLabel}>Before move-in</h4>
        <div className={grid}>
          {temporary('initialMonthlyRent', 'Temporary Rent', 'PLN/mo', 'Your current monthly rent, independent of the rental offers. No new deposit or insurance.')}
          {temporary('rentInflationAnnual', 'Temporary Growth', '%/yr', 'Annual change in temporary rent after 12 payments.')}
        </div>
      </div>}
    </section>}
    <SettingsDisclosure title={<>
      <span className="block font-semibold">Market assumptions</span>
      <span className="mt-1 block text-xs font-normal text-muted tabular-nums">
        Net return {current && result ? formatRate(result.effectiveInvestmentRate) : '—'}/yr
        {hasBuyers && <span className="mt-0.5 block">Home growth {Number.isFinite(macro.homeAppreciationAnnual) ? formatRate(macro.homeAppreciationAnnual) : '—'} · CPI {Number.isFinite(macro.cpiAnnual) ? formatRate(macro.cpiAnnual) : '—'}</span>}
      </span>
    </>} className="-mx-2.5 border-t border-edge pt-1">
      <h3 className={groupLabel}>Investments</h3>
      <div className={grid}>
        {market('investmentReturnAnnualPreTax', 'Investment Return', '%/yr', 'Expected annual return before investment taxes and turnover costs.')}
        {taxes('taxRateInvestments', 'Investment Tax', '%', 'Tax on investment gains, reducing the effective return.')}
        {market('taxDragTurnoverPct', 'Turnover Drag', '%/yr', 'Annual reduction in net portfolio return due to turnover.')}
      </div>
      {hasBuyers && <>
        <h3 className={groupLabel}>Property market</h3>
        <div className={grid}>
          {market('homeAppreciationAnnual', 'Home Appreciation', '%/yr', 'Each home grows at this annual rate divided by twelve each month.')}
          {market('cpiAnnual', 'CPI Inflation', '%/yr', 'From month 13, indexes property tax, owner insurance and HOA, not maintenance.')}
        </div>
        <Field id="common-propertyTaxMode" label="Property tax basis">
          <select id="common-propertyTaxMode" className={select} value={tax.propertyTaxMode}
            onChange={e => onChange({ ...input, tax: { ...tax, propertyTaxMode: e.target.value === 'perSqm' ? 'perSqm' : 'pctOfPrice' } })}>
            <option value="perSqm">Per square metre</option><option value="pctOfPrice">Share of list price</option>
          </select>
        </Field>
        {tax.propertyTaxMode === 'perSqm'
          ? taxes('propertyTaxPerSqmYear', 'Property Tax', 'PLN/m²', 'Annual tax per square metre of each property.')
          : taxes('propertyTaxPctOfPrice', 'Property Tax Rate', '%/yr', 'Annual share of each property’s list price.', 0)}
        <div className={grid}>
          {taxes('capitalGainsTaxRate', 'Capital Gains Tax', '%', 'Applied on sale to positive gains after selling costs.')}
          {taxes('capitalGainsExemptionAfterYears', 'Tax Exemption', 'years', 'Years of ownership before the sale tax no longer applies.')}
        </div>
      </>}
      {hasMortgage && <>
        <label className="flex min-h-6 cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={tax.mortgageInterestDeductionEnabled}
          onChange={e => onChange({ ...input, tax: { ...tax, mortgageInterestDeductionEnabled: e.target.checked } })} />Interest Tax Deduction</label>
        {tax.mortgageInterestDeductionEnabled && <div className={grid}>
          {taxes('mortgageInterestDeductionRate', 'Deduction Rate', '%', 'Refund on eligible interest after each full paid year.')}
          {taxes('mortgageInterestDeductionCapYear', 'Annual Cap', 'PLN', 'Maximum annual eligible interest. Zero means uncapped.', 0)}
        </div>}
      </>}
    </SettingsDisclosure>
    <div className={`${section} text-xs [&_.control]:px-1`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex min-h-6 cursor-pointer items-center gap-2">
          <input type="checkbox" checked={persistence.remember} onChange={e => persistence.onRemember(e.target.checked)} />
          Remember on this device
        </label>
        <button type="button" className="control control-quiet" onClick={persistence.onResetRequest}>
          <RotateCcw size={14} aria-hidden="true" />Reset
        </button>
      </div>
      {persistence.status && <p role="status" className={persistence.saved ? 'text-muted' : 'text-caution'}>{persistence.status}</p>}
      {persistence.resetStep === 'confirm' && <div role="group" aria-label="Confirm reset" className="space-y-2 text-sm">
        <p id="reset-confirm">Reset to the demo pair and clear saved numbers on this device? The theme and other site data stay.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={action} aria-describedby="reset-confirm" onClick={persistence.onResetConfirm}>Reset demo data</button>
          <button type="button" className={action} onClick={persistence.onResetCancel}>Cancel</button>
        </div>
      </div>}
      {persistence.resetStep === 'undo' && <p role="status">
        Demo pair restored. <button type="button" className={action} onClick={persistence.onUndo}>Undo reset</button>
      </p>}
    </div>
  </aside>;
}
