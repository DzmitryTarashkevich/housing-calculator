import { useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import type { InputIssue, PropertyInputs, Scenario, ScenarioKind, SimulationInput, SimulationResult } from '../models/types';
import { newProperty, newScenario } from '../config/defaults';
import { displayNames, scenarioColor } from '../config/constants';
import { applicableSettings, getAffordabilityStatus } from '../logic/engine';
import { formatMoney } from '../utils/helpers';
import { ScenarioAvailability } from './ScenarioAvailability';
import { Input } from './ui/Input';

interface InputPanelProps {
  input: SimulationInput;
  onChange: (next: SimulationInput) => void;
  error?: InputIssue;
  result?: SimulationResult;
  persistence: {
    remember: boolean;
    status?: string;
    saved: boolean;
    resetStep: 'idle' | 'confirm' | 'undo';
    onRemember: (remember: boolean) => void;
    onResetRequest: () => void;
    onResetConfirm: () => void;
    onResetCancel: () => void;
    onUndo: () => void;
  };
}

const action = 'rounded border border-gray-300 dark:border-gray-600 text-xs font-medium px-2 py-1.5 hover:bg-blue-50 dark:hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed';
const grid = 'grid grid-cols-2 gap-3';
const section = 'space-y-3 border-t border-gray-200 dark:border-gray-700 pt-4';
const heading = 'min-w-0 text-base font-semibold break-words';
const select = 'rounded border border-gray-300 dark:border-gray-600 p-2 w-full text-sm bg-white dark:bg-gray-800';

type NumericKey<T> = { [K in keyof T]-?: T[K] extends number | undefined ? K : never }[keyof T] & string;

function fields<T extends object>(scope: string, model: T, update: (next: T) => void) {
  return (key: NumericKey<T>, label: string, suffix: string, tooltip: string, fallback?: number) => {
    const value = model[key] as number | undefined ?? fallback;
    const scale = suffix.startsWith('%') ? 100 : 1;
    return <Input id={`${scope}-${key}`} type="number" step="any" label={label} suffix={suffix} tooltip={tooltip}
      value={value === undefined ? '' : scale === 1 ? value : Number((value * scale).toPrecision(12))}
      onChange={e => update({ ...model, [key]: e.currentTarget.valueAsNumber / scale })} />;
  };
}

function uniqueName(items: { name: string }[], base: string) {
  const names = new Set(items.map(s => s.name.trim()));
  let name = base;
  for (let n = 2; names.has(name); n++) name = `${base} ${n}`;
  return name;
}

export function InputPanel({ input, onChange, error, result, persistence }: InputPanelProps) {
  const { user, scenarios, properties, tax, macro } = input;
  const { hasBuyers, hasDelay, hasMortgage, used } = applicableSettings(input);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const counter = useRef(scenarios.length + 1);
  const names = displayNames(scenarios);
  const propertyNames = displayNames(properties);
  const profile = fields('common', user, user => onChange({ ...input, user }));
  const market = fields('common', macro, macro => onChange({ ...input, macro }));
  const taxes = fields('common', tax, tax => onChange({ ...input, tax }));
  const temporary = fields('temporary', input.temporaryRent, temporaryRent => onChange({ ...input, temporaryRent }));

  function more(key: string, children: ReactNode) {
    return <>
      <button className="text-xs font-medium text-blue-600 dark:text-blue-300" aria-expanded={!!expanded[key]}
        onClick={() => setExpanded({ ...expanded, [key]: !expanded[key] })}>{expanded[key] ? 'Less' : 'More'}</button>
      <div data-more={key} hidden={!expanded[key]} className="space-y-3">{children}</div>
    </>;
  }

  function goTo(field: string) {
    const element = document.getElementById(field);
    const key = element?.closest<HTMLElement>('[data-more]')?.dataset.more;
    if (key) flushSync(() => setExpanded({ ...expanded, [key]: true }));
    element?.focus();
    element?.scrollIntoView?.({ block: 'center' });
  }

  function nextId(prefix: string) {
    let id: string;
    do { id = `${prefix}${counter.current++}`; }
    while (scenarios.some(s => s.id === id) || properties.some(p => p.id === id));
    return id;
  }

  function add(kind: ScenarioKind, original?: Scenario) {
    const homes = kind !== 'rent' && !properties.length ? [newProperty(nextId('p'), 'Property 1')] : properties;
    const id = nextId('s');
    const item = original ? { ...structuredClone(original), id } : newScenario(kind, id, homes[0]?.id);
    item.name = uniqueName(scenarios, item.name || kind);
    const next = [...scenarios];
    next.splice(original ? scenarios.indexOf(original) + 1 : next.length, 0, item);
    onChange({ ...input, properties: homes, scenarios: next });
  }

  function updateScenario(next: Scenario, homes = properties) {
    onChange({ ...input, properties: homes, scenarios: scenarios.map(s => s.id === next.id ? next : s) });
  }

  function move(index: number, by: number) {
    const next = [...scenarios];
    next.splice(index + by, 0, ...next.splice(index, 1));
    onChange({ ...input, scenarios: next });
  }

  function propertyEditor(p: PropertyInputs) {
    const links = scenarios.filter(s => s.kind !== 'rent' && s.propertyId === p.id);
    const scope = `property-${p.id}`;
    const update = (next: PropertyInputs) => onChange({ ...input, properties: properties.map(x => x.id === p.id ? next : x) });
    const field = fields(scope, p, update);
    const points = p.maintenance.points;
    const setPoints = (points: typeof p.maintenance.points) => update({ ...p, maintenance: { points } });
    return <section key={p.id} className={section}>
      <div className="flex items-center justify-between gap-2">
        <h3 className={heading}>{propertyNames[p.id]}</h3>
        <button className={action} aria-label="Remove property" disabled={!!links.length}
          title={links.length ? 'Switch or remove linked scenarios first' : 'Remove unused property'}
          onClick={() => onChange({ ...input, properties: properties.filter(x => x.id !== p.id) })}><Trash2 size={14} /></button>
      </div>
      <p className="text-xs break-words">{links.length ? `Edits apply to: ${links.map(s => names[s.id]).join(', ')}.` : 'Not linked.'}
        {links.length > 1 && ' To change only one offer, use Copy property in that scenario.'}</p>
      {used.has(p.id) && <>
        <Input id={`${scope}-name`} label="Property name" tooltip="Identifies this home for all linked offers."
          value={p.name} onChange={e => update({ ...p, name: e.target.value })} />
        <div className={grid}>
          {field('propertyPrice', 'Price', 'PLN', 'Market value before any cash discount. Sets the basis for appreciation.')}
          {field('buyClosingCostsPct', 'Buy Costs', '%', 'One-time fees on the actual price paid, including any discount.')}
          {field('sizeSqm', 'Size', 'm²', 'Area used when property tax is per square metre.')}
          {field('hoaMonthly', 'HOA', 'PLN', 'Monthly building fees from move-in, adjusted by CPI.')}
        </div>
        {field('moveInDelayMonths', 'Move-in Delay', 'months', 'For up to 24 months pay temporary rent instead of HOA and maintenance. Taxes and any mortgage start immediately.')}
        {more(scope, <>
          <Input label="Location" tooltip="Optional description. Does not affect costs or tax rules."
            value={p.locationLabel ?? ''} onChange={e => update({ ...p, locationLabel: e.target.value })} />
          {field('sellClosingCostsPct', 'Sell Costs', '%', 'Share of market value deducted from proceeds when estimating equity.')}
          <p className="text-xs">Maintenance by years since purchase. Rates are interpolated. No points means no maintenance.</p>
          {points.map((point, i) => {
            const set = (value: typeof point) => setPoints(points.map((x, j) => i === j ? value : x));
            return <div key={i} className="flex gap-2 items-end">
              <Input id={`${scope}-age-${i}`} label="Age" type="number" step="any" suffix="years" value={point.ageYears}
                tooltip="Years since closing, including any move-in delay."
                onChange={e => set({ ...point, ageYears: e.target.valueAsNumber })} />
              <Input id={`${scope}-rate-${i}`} label="Annual rate" type="number" step="any" suffix="%" value={Number((point.annualRate * 100).toPrecision(12))}
                tooltip="Annual maintenance as a share of market value at this age."
                onChange={e => set({ ...point, annualRate: e.target.valueAsNumber / 100 })} />
              <button className={action} aria-label="Remove maintenance point" onClick={() => setPoints(points.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
            </div>;
          })}
          <button className={action} onClick={() => setPoints([...points, { ageYears: 0, annualRate: 0 }])}>Add maintenance point</button>
        </>)}
      </>}
    </section>;
  }

  function terms(s: Scenario, scope: string) {
    const discipline = fields(scope, s, updateScenario)('investmentDiscipline', 'Investment Discipline', '%',
      'Share of positive monthly surplus invested. Deficits always draw the full amount from the portfolio.');
    if (s.kind === 'cash') return <>
      {fields(scope, s, updateScenario)('cashDiscountPct', 'Cash Discount', '%', 'Reduces price paid and purchase fees, not market value. Set to zero for no discount.')}
      {discipline}
    </>;
    if (s.kind === 'rent') {
      const field = fields(scope, s, updateScenario);
      return <>
        <div className={grid}>
          {field('initialMonthlyRent', 'Rent', 'PLN', 'Monthly rent for this lease only, separate from temporary rent before move-in.')}
          {field('rentInflationAnnual', 'Rent Growth', '%/yr', 'Annual change from months 13, 25 and so on.')}
        </div>
        {more(scope, <>
          <div className={grid}>
            {field('rentDepositMonths', 'Deposit', 'months', 'Paid in full at the start. Only the recoverable share remains an asset.')}
            {field('rentAgentFeeMonths', 'Agent Fee', 'months', 'Non-refundable one-time fee in months of initial rent.')}
            {field('depositReturnRate', 'Deposit Return', '%', 'Recoverable share counted once, not available for monthly expenses.')}
            {field('renterInsuranceYear', 'Renter Insurance', 'PLN/yr', 'Fixed annual premium, charged in monthly instalments.')}
          </div>
          {discipline}
        </>)}
      </>;
    }
    const field = fields(scope, s, updateScenario);
    const extras = s.lumpSumPrepayments;
    const setExtras = (payments: typeof extras) => updateScenario({ ...s, lumpSumPrepayments: payments });
    return <>
      <div className={grid}>
        {field('downPaymentPct', 'Down Payment', '%', 'Percentage paid upfront. The balance is borrowed.')}
        {field('mortgageTermYears', 'Term', 'years', 'Contractual loan length, independent of the comparison horizon.')}
      </div>
      {field('mortgageRateNominal', 'Interest Rate', '%/yr', 'Nominal annual rate after the introductory period or from month one.')}
      {more(scope, <>
        <div className="flex gap-2 items-center text-sm">Payment Type
          {(['annuity', 'linear'] as const).map(type => <button key={type} className={`${action} capitalize aria-pressed:bg-blue-600 aria-pressed:text-white`}
            aria-pressed={s.paymentType === type} onClick={() => updateScenario({ ...s, paymentType: type })}>{type === 'annuity' ? 'Annuity' : 'Linear'}</button>)}
        </div>
        {field('extraMonthlyPrincipal', 'Extra Payment', 'PLN/mo', 'Extra principal, capped at the debt left. Does not increase the budget.')}
        {extras.map((payment, i) => {
          const set = (value: typeof payment) => setExtras(extras.map((x, j) => i === j ? value : x));
          return <div key={i} className="flex items-end gap-2">
            <Input id={`${scope}-month-${i}`} label="Payment Month" type="number" value={payment.monthIndex}
              tooltip="Month after closing, starting at 1. No payment is made after payoff."
              onChange={e => set({ ...payment, monthIndex: e.target.valueAsNumber })} />
            <Input id={`${scope}-amount-${i}`} label="Prepayment" type="number" suffix="PLN" value={payment.amount}
              tooltip="One-time extra principal, on top of any monthly extra payment."
              onChange={e => set({ ...payment, amount: e.target.valueAsNumber })} />
            <button aria-label="Remove prepayment" className={action} onClick={() => setExtras(extras.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
          </div>;
        })}
        <button className={action} onClick={() => setExtras([...extras, { monthIndex: 1, amount: 0 }])}>Add prepayment</button>
        <div className={grid}>
          {field('introductoryTermYears', 'Intro Period', 'years', 'Years at the initial rate. Set to zero to use the regular rate from the start.', 0)}
          {(s.introductoryTermYears ?? 0) > 0 && field('introductoryRate', 'Intro Rate', '%/yr', 'Enter the introductory rate explicitly, including zero if applicable.')}
        </div>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={s.pmiEnabled}
          onChange={e => updateScenario({ ...s, pmiEnabled: e.target.checked })} />PMI (Mortgage Insurance)</label>
        {s.pmiEnabled && <div className={grid}>
          {field('pmiRateAnnual', 'PMI Rate', '%/yr', 'Annual premium on the outstanding loan.')}
          {field('pmiCancelLtvThreshold', 'PMI Cancel LTV', '%', 'Charged when opening debt exceeds this share of month-end value.')}
        </div>}
        {field('ownerInsuranceYear', 'Property Insurance', 'PLN/yr', 'Annual property premium charged monthly, indexed by CPI. Continues after payoff.')}
        {discipline}
      </>)}
    </>;
  }

  function scenarioEditor(s: Scenario, index: number) {
    const scope = `scenario-${s.id}`;
    const color = scenarioColor(s.id);
    function copyProperty(original?: PropertyInputs) {
      if (s.kind === 'rent') return;
      const id = nextId('p');
      const name = uniqueName(properties, original ? `${original.name} copy` : 'Property');
      const home = original ? { ...structuredClone(original), id, name } : newProperty(id, name);
      updateScenario({ ...s, propertyId: id }, [...properties, home]);
    }
    return <section key={s.id} className={section} style={{ borderTopColor: color }}>
      <div className="flex flex-wrap gap-2 justify-between items-center">
        <h3 className={heading} style={{ color }}>{names[s.id]}</h3>
        <div className="flex gap-1">
          <button className={action} onClick={() => add(s.kind, s)}>Duplicate</button>
          <button className={action} aria-label="Move up" disabled={!index} onClick={() => move(index, -1)}><ArrowUp size={14} /></button>
          <button className={action} aria-label="Move down" disabled={index === scenarios.length - 1} onClick={() => move(index, 1)}><ArrowDown size={14} /></button>
          <button className={action} aria-label="Remove scenario" disabled={scenarios.length === 1}
            onClick={() => onChange({ ...input, scenarios: scenarios.filter(x => x.id !== s.id) })}><Trash2 size={14} /></button>
        </div>
      </div>
      <div className="flex items-end gap-2">
        <Input className="grow" id={`${scope}-name`} label="Scenario name" tooltip="Label used in comparisons, charts and CSV."
          value={s.name} onChange={e => updateScenario({ ...s, name: e.target.value })} />
        <label className="flex gap-1 mb-2 text-sm capitalize"><input type="checkbox" aria-label={`Enable ${names[s.id]}`}
          checked={s.enabled} onChange={e => updateScenario({ ...s, enabled: e.target.checked })} />{s.kind}</label>
      </div>
      {s.kind !== 'rent' && <>
        <label className="text-sm block">Property
          <select id={`${scope}-propertyId`} className={select} value={s.propertyId}
            onChange={e => updateScenario({ ...s, propertyId: e.target.value })}>
            {properties.map(p => <option key={p.id} value={p.id}>{propertyNames[p.id]}</option>)}
          </select>
        </label>
        <div className="flex gap-2">
          <button className={action} onClick={() => copyProperty(properties.find(p => p.id === s.propertyId))}>Copy property</button>
          <button className={action} onClick={() => copyProperty()}>New property</button>
        </div>
      </>}
      {s.enabled && terms(s, scope)}
      <ScenarioAvailability name={names[s.id]} scenario={s} state={result?.availability[s.id]} goTo={goTo} />
    </section>;
  }

  return <div className="space-y-5 p-4 bg-gray-50 dark:bg-gray-900 rounded-lg h-full overflow-y-auto text-gray-900 dark:text-white">
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-xl font-bold">Settings</h2>
      <button type="button" className={action} onClick={persistence.onResetRequest}>Reset</button>
    </div>
    <div className="space-y-2">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={persistence.remember} onChange={e => persistence.onRemember(e.target.checked)} />
        Remember on this device
      </label>
      {persistence.status && <p role="status" className={`text-sm ${persistence.saved ? 'text-green-800 dark:text-green-300' : 'text-amber-900 dark:text-amber-200'}`}>{persistence.status}</p>}
      {persistence.resetStep === 'confirm' && <div role="group" aria-label="Confirm reset" className="space-y-2 text-sm">
        <p id="reset-confirm">Reset to the demo pair and clear saved numbers on this device? The theme and other site data stay.</p>
        <div className="flex gap-2">
          <button type="button" className={action} aria-describedby="reset-confirm" onClick={() => { setExpanded({}); persistence.onResetConfirm(); }}>Reset demo data</button>
          <button type="button" className={action} onClick={persistence.onResetCancel}>Cancel</button>
        </div>
      </div>}
      {persistence.resetStep === 'undo' && <p role="status" className="text-sm">
        Demo pair restored. <button type="button" className={action} onClick={persistence.onUndo}>Undo reset</button>
      </p>}
    </div>
    {error && <div role="alert" className="sticky top-0 z-10 rounded bg-red-100 p-3 text-sm text-red-900">
      {error.message} <button className="underline font-semibold" onClick={() => goTo(error.field)}>Go to field</button>
    </div>}
    <section className={section}>
      <h3 className={heading}>Profile</h3>
      {profile('initialSavings', 'Savings', 'PLN', 'Each alternative starts with the same capital before any transaction.')}
      <div className={grid}>
        {profile('monthlyNetIncome', 'Monthly Income', 'PLN', 'Net monthly income caps the budget. Income outside the budget is not automatically invested.')}
        {fields('common', input, onChange)('horizonYears', 'Time Horizon', 'years', 'Use the same comparison period for all scenarios.')}
      </div>
      {user.maxHousingBudget === undefined ? <div className="space-y-2 text-sm">
        <p>Auto budget changes with the available offers.</p>
        <button id="common-maxHousingBudget" className={action} disabled={!result}
          onClick={() => result && onChange({ ...input, user: { ...user, maxHousingBudget: result.budgetBase } })}>Lock budget</button>
      </div> : <div className="flex items-end gap-2">
        <div className="grow">{profile('maxHousingBudget', 'Monthly Budget', 'PLN', 'Fixed amount for housing and investing. Editing other offers will not change this amount.')}</div>
        <button className={action} onClick={() => onChange({ ...input, user: { ...user, maxHousingBudget: undefined } })}>Auto</button>
      </div>}
      {result && <p className="text-sm">Shared monthly budget: <strong>{formatMoney(result.budgetBase)}</strong>
        {result.incomeLimited && <span role="status" className="block text-amber-800 dark:text-amber-300">
          Limited by Monthly Income (before cap: {formatMoney(result.requestedBudget)}). Any gap must come from the portfolio.
        </span>}
      </p>}
    </section>
    <section className={section}>
      <h3 className={heading}>Shared assumptions</h3>
      {market('investmentReturnAnnualPreTax', 'Investment Return', '%/yr', 'Expected annual return before investment taxes and turnover costs.')}
      {hasBuyers && market('homeAppreciationAnnual', 'Home Appreciation', '%/yr', 'Each home grows at this annual rate divided by twelve each month.')}
      {more('common', <>
        <div className={grid}>
          {taxes('taxRateInvestments', 'Investment Tax', '%', 'Tax on investment gains, reducing the effective return.')}
          {market('taxDragTurnoverPct', 'Turnover Drag', '%/yr', 'Annual reduction in net portfolio return due to turnover.')}
        </div>
        {hasBuyers && <>
          {market('cpiAnnual', 'CPI Inflation', '%/yr', 'From month 13, indexes property tax, owner insurance and HOA, not maintenance.')}
          <label className="text-sm block">Property tax basis
            <select className={select} value={tax.propertyTaxMode} onChange={e => onChange({ ...input, tax: { ...tax, propertyTaxMode: e.target.value === 'perSqm' ? 'perSqm' : 'pctOfPrice' } })}>
              <option value="perSqm">Per square metre</option><option value="pctOfPrice">Share of list price</option>
            </select>
          </label>
          {tax.propertyTaxMode === 'perSqm'
            ? taxes('propertyTaxPerSqmYear', 'Property Tax', 'PLN/m²', 'Annual tax per square metre of each property.')
            : taxes('propertyTaxPctOfPrice', 'Property Tax Rate', '%/yr', 'Annual share of each property’s list price.', 0)}
          <div className={grid}>
            {taxes('capitalGainsTaxRate', 'Capital Gains Tax', '%', 'Applied on sale to positive gains after selling costs.')}
            {taxes('capitalGainsExemptionAfterYears', 'Tax Exemption', 'years', 'Years of ownership before the sale tax no longer applies.')}
          </div>
        </>}
        {hasMortgage && <>
          <label className="flex gap-2 text-sm"><input type="checkbox" checked={tax.mortgageInterestDeductionEnabled}
            onChange={e => onChange({ ...input, tax: { ...tax, mortgageInterestDeductionEnabled: e.target.checked } })} />Interest Tax Deduction</label>
          {tax.mortgageInterestDeductionEnabled && <div className={grid}>
            {taxes('mortgageInterestDeductionRate', 'Deduction Rate', '%', 'Refund on eligible interest after each full paid year.')}
            {taxes('mortgageInterestDeductionCapYear', 'Annual Cap', 'PLN', 'Maximum annual eligible interest. Zero means uncapped.', 0)}
          </div>}
        </>}
      </>)}
    </section>
    {scenarios.some(s => s.kind !== 'rent') && properties.map(propertyEditor)}
    {used.size > 1 && <p className="text-xs">Utilities are excluded, even when properties differ.</p>}
    {hasDelay && <section className={section}>
      <h3 className={heading}>Before move-in</h3>
      <div className={grid}>
        {temporary('initialMonthlyRent', 'Temporary Rent', 'PLN', 'Your current monthly rent, independent of the rental offers. No new deposit or insurance.')}
        {temporary('rentInflationAnnual', 'Temporary Growth', '%/yr', 'Annual change in temporary rent after 12 payments.')}
      </div>
    </section>}
    <div id="add-scenario" tabIndex={-1} className={section}>
      <h2 className="text-lg font-bold">Scenarios</h2>
      <div className="flex gap-2 flex-wrap">
        <button className={action} onClick={() => add('mortgage')}>Add Mortgage</button>
        <button className={action} onClick={() => add('rent')}>Add Rent</button>
        <button className={action} onClick={() => add('cash')}>Add Cash</button>
      </div>
    </div>
    {scenarios.map(scenarioEditor)}
    {result && result.historyLength > 0 && <section className={section}>
      <h4 className={heading}>Housing Burden</h4>
      {result.scenarioList.map(({ id }) => {
        const burden = result.housingBurden[id];
        const status = burden === undefined ? undefined : getAffordabilityStatus(burden);
        return <div key={id} className="flex justify-between gap-2 text-xs">
          <span className="break-words">{names[id]}</span>
          <strong className={status === 'safe' ? 'text-green-600' : status === 'moderate' ? 'text-yellow-600' : status ? 'text-red-600' : ''}>
            {burden === undefined ? 'N/A' : `${burden.toFixed(1)}%`}
          </strong>
        </div>;
      })}
      <p className="text-xs">First monthly payment / income · &lt;30% Safe · 30–&lt;40% Moderate · ≥40% Risky</p>
    </section>}
  </div>;
}
