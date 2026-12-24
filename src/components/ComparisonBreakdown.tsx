import { lazy, Suspense, useContext, useState } from 'react';
import { ChartColumn, ChevronDown, ChevronUp, Pencil, Plus, X } from 'lucide-react';
import type { SimulationResult, SimulationInput, Scenario, ScenarioId, ScenarioKind } from '../models/types';
import { formatMoney, formatRate } from '../utils/helpers';
import { displayNames, scenarioColor, SCENARIO_LABELS } from '../config/constants';
import { ActiveLocks } from './TermLocks';
import { effectiveScenario, type TermKey } from '../logic/lockedTerms';
import { getAffordabilityStatus } from '../logic/engine';
import { ScenarioAvailability } from './ScenarioAvailability';
import { Modal } from './ui/Modal';
import { HelpTooltip } from './ui/HelpTooltip';
import { SettingsMenu } from './ui/SettingsDisclosure';
import { InputIssueContext } from './ui/fieldIssue';

function DetailsUnavailable() {
  return <p role="status" className="p-4 text-sm">Could not load scenario details. Reload the page to try again.</p>;
}

const ScenarioDeepDive = lazy(() => import('./ScenarioDeepDive').then(
  module => ({ default: module.ScenarioDeepDive }),
  () => ({ default: DetailsUnavailable }),
));

export interface ComparisonSnapshot {
  result: SimulationResult;
  input: SimulationInput;
}

interface ComparisonBreakdownProps {
  input: SimulationInput;
  snapshot?: ComparisonSnapshot;
  selectedId?: ScenarioId;
  onEdit: (id: ScenarioId) => void;
  onUnlock: (key: TermKey) => void;
  onToggle: (scenario: Scenario) => void;
  onDelete: (id: ScenarioId) => void;
  onAdd: (kind: ScenarioKind) => void;
  goTo: (field: string, scenarioId?: ScenarioId) => void;
}

const rows = [
  ['equity', 'Home Equity', 'Home value less mortgage balance, selling costs and applicable capital gains tax.'],
  ['portfolioValue', 'Investment Portfolio', 'Savings left after closing, adjusted for returns, contributions, withdrawals and interest deductions.'],
  ['depositAsset', 'Recoverable Deposit', 'An asset from the start. Counted once and unavailable for monthly payments.'],
  ['sunkCosts', 'Total Sunk Costs', 'Purchase or agent fees plus running costs including interest, PMI and temporary rent. Not deducted again.'],
] as const;

const burdenColor = {
  safe: 'text-positive',
  moderate: 'text-caution',
  risky: 'text-danger',
};

function burdenLabel(burden: number) {
  const rounded = burden.toFixed(1);
  return getAffordabilityStatus(Number(rounded)) === getAffordabilityStatus(burden)
    ? `${rounded}%` : `<${Number(rounded)}%`;
}

function offerSummary(s: Scenario) {
  const rate = (n?: number) => n !== undefined && Number.isFinite(n) ? formatRate(n) : '—';
  if (s.kind === 'mortgage') {
    return <>
      {rate(s.mortgageRateNominal)} · {Number.isFinite(s.mortgageTermYears) ? `${s.mortgageTermYears} years` : '—'} · {rate(s.downPaymentPct)} down
      {(s.introductoryTermYears ?? 0) > 0 && <span className="block">Intro: {rate(s.introductoryRate)} · {s.introductoryTermYears} years</span>}
    </>;
  }
  if (s.kind === 'cash') return `${rate(s.cashDiscountPct)} discount`;
  return <>{Number.isFinite(s.initialMonthlyRent) ? `${formatMoney(s.initialMonthlyRent)}/mo` : '—'}
    {' · '}{s.rentInflationAnnual > 0 ? '+' : ''}{rate(s.rentInflationAnnual)}/yr</>;
}

export function ComparisonBreakdown({ input, snapshot, selectedId, onEdit, onUnlock, onToggle, onDelete, onAdd, goTo }: ComparisonBreakdownProps) {
  const error = useContext(InputIssueContext);
  const result = snapshot?.result;
  const { comparison, ranking = [], loss } = result?.metrics ?? {};
  const current = snapshot?.input === input;
  const included = input.scenarios.filter(s => s.enabled);
  const existing = input.scenarios.filter(s => !s.enabled);
  const draftNames = displayNames(included);
  const savedNames = displayNames(input.scenarios);
  const propertyNames = displayNames(input.properties);
  const titles = displayNames(result?.scenarioList ?? []);
  const [deleteId, setDeleteId] = useState<ScenarioId>();
  const [expanded, setExpanded] = useState(false);
  const [detail, setDetail] = useState<{ id: ScenarioId; source: SimulationResult }>();
  const names = (ids: ScenarioId[]) => ids.map(id => titles[id]).join(' and ');

  return (
    <section aria-labelledby="comparison-title" className="work-panel scroll-mt-3">
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
        <h2 id="comparison-title" className="text-base font-semibold">Comparison</h2>
        <SettingsMenu id="add-scenario" primary label={<><Plus size={16} aria-hidden="true" />Add scenario</>}>
          {existing.length > 0 && <>
            <p id="existing-scenarios" className="px-2.5 pt-1.5 pb-1 text-xs font-medium text-muted">Existing scenarios</p>
            <div role="group" aria-labelledby="existing-scenarios" className="max-h-44 w-52 overflow-y-auto">
              {existing.map(s => {
                const name = savedNames[s.id];
                const last = input.scenarios.length === 1;
                return <div key={s.id} className="flex items-center gap-0.5">
                  <button className="min-w-0 flex-1 truncate" title={name} onClick={() => onToggle(s)}>{name}</button>
                  <button className="shrink-0 hover:text-danger" aria-label={`Delete ${name} permanently`}
                    title={last ? 'Keep at least one saved scenario' : `Delete ${name} permanently`}
                    disabled={last} onClick={() => setDeleteId(s.id)}><X size={15} aria-hidden="true" /></button>
                </div>;
              })}
            </div>
            <div className="my-1 border-t border-edge" />
          </>}
          <p className="px-2.5 pt-1.5 pb-1 text-xs font-medium text-muted">Create new</p>
          {(['mortgage', 'rent', 'cash'] as const).map(kind =>
            <button key={kind} onClick={() => onAdd(kind)}>Add {SCENARIO_LABELS[kind]}</button>)}
        </SettingsMenu>
        {error?.field === 'add-scenario' && <p role="alert" className="w-full text-sm text-danger">{error.message}</p>}
      </header>
      <ActiveLocks locks={input.lockedTerms} onUnlock={onUnlock} />
      <div role="region" aria-label="Comparison result"
        className="grid items-center gap-x-4 gap-y-1 border-y border-edge bg-soft px-4 py-2.5 sm:min-h-[4.375rem] sm:grid-cols-[minmax(0,1fr)_11rem] sm:px-5">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          {comparison?.kind === 'leader' && <>
            <p className="text-lg font-semibold tracking-tight tabular-nums">
              {titles[comparison.leader]} {loss?.[comparison.leader] !== undefined
                ? 'has the smallest loss.'
                : `is ahead by ${formatMoney(comparison.margin)}.`}
            </p>
            <p className="text-[0.8125rem] text-muted">
              After {snapshot?.input.horizonYears} years,{' '}
              {loss?.[comparison.leader] !== undefined ? `${formatMoney(comparison.margin)} ahead of ` : 'compared with '}
              {names(comparison.runnersUp)}.
            </p>
          </>}
          {comparison?.kind === 'tie' && <p className="text-sm font-semibold">Tie for highest net worth: {names(comparison.leaders)}.</p>}
          {!comparison && <p className="text-sm font-medium">
            {!included.length ? 'No scenarios in comparison. Use Add scenario to get started.'
              : !result ? error ? 'Review the highlighted input to start the comparison.' : 'Updating comparison…'
              : !result.historyLength ? 'No strategy can start. Review the amounts below.'
              : ranking.length === 0 ? 'No strategy reaches the selected horizon.'
                : `Only ${names(ranking)} reaches the selected horizon. No comparison is possible.`}
          </p>}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 sm:flex-col sm:items-end sm:gap-0">
          <div className="flex min-h-6 items-center gap-2 text-xs">
            <span role="status" className={error ? 'font-medium text-caution' : 'text-muted'}>
              {current ? 'Up to date' : result ? 'Previous results' : error ? 'Needs input' : 'Calculating…'}
              {result && !current && !error && ' · updating…'}
            </span>
            {error && <button className="cursor-pointer font-semibold text-accent underline underline-offset-2"
              title={error.message} onClick={() => goTo(error.field, error.scenarioId)}>Go to field</button>}
          </div>
        </div>
      </div>
      {included.length > 0 && <>
      <div className="overflow-x-auto overscroll-x-contain" tabIndex={0} role="region" aria-label="Comparison table">
        <table aria-label="Scenario comparison" className="w-full table-fixed text-left tabular-nums"
          style={{ minWidth: `${8.75 + included.length * 11.5}rem` }}>
          <thead>
            <tr className="border-b border-edge">
              <th scope="col" className="w-35 px-3 py-2 text-xs font-medium text-muted sm:px-5">Scenario</th>
              {included.map(s => {
                const { id, kind } = s;
                const name = draftNames[id];
                const kindLabel = SCENARIO_LABELS[kind];
                const home = s.kind !== 'rent' && Object.hasOwn(propertyNames, s.propertyId) ? propertyNames[s.propertyId] : undefined;
                const subtitle = [name !== kindLabel && kindLabel, home].filter(Boolean).join(' · ');
                return <th key={id} scope="col" aria-label={name}
                  className={`border-l border-edge px-3 pt-2.5 pb-2 align-top ${selectedId === id ? 'bg-accent-soft' : ''}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                      <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: scenarioColor(id) }} />
                      <span className="truncate" title={name}>{name}</span>
                    </div>
                    <div className="flex shrink-0 gap-0.5">
                      <button id={`edit-scenario-${id}`} className="control control-edit size-7 min-h-0 p-0"
                        aria-label={`Edit ${name}`} title={`Edit ${name}`} aria-haspopup="dialog"
                        aria-expanded={selectedId === id} aria-controls={selectedId === id ? 'scenario-editor' : undefined}
                        onClick={() => onEdit(id)}><Pencil size={15} aria-hidden="true" /></button>
                      <button className="control control-quiet size-7 min-h-0 p-0 hover:text-danger"
                        aria-label={`Remove ${name} from comparison`} title="Remove from comparison"
                        onClick={() => { setDetail(undefined); onToggle(s); }}><X size={15} aria-hidden="true" /></button>
                    </div>
                  </div>
                  <p aria-hidden={!subtitle} title={subtitle} className="min-h-4 truncate text-xs font-normal text-muted">{subtitle}</p>
                  <p className="mt-0.5 text-xs font-medium text-ink [overflow-wrap:anywhere]">{offerSummary(effectiveScenario(s, input.lockedTerms))}</p>
                </th>;
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map(([key, label, tooltip]) => (
              <tr key={key} className="text-sm" aria-hidden={!expanded}>
                <th scope="row" className="px-3 text-xs font-medium text-muted sm:px-5" title={tooltip}>
                  <div className={`overflow-hidden motion-safe:transition-all motion-safe:duration-400 ${expanded ? 'max-h-24 py-2' : 'max-h-0'}`}>{label}</div>
                </th>
                {included.map(({ id, kind }) => {
                  const applicable = key === 'equity' ? kind !== 'rent' : key !== 'depositAsset' || kind === 'rent';
                  const value = result && applicable ? result.scenarios[id]?.[key][result.horizonMonths] : undefined;
                  return <td key={id} className={`px-3 ${key === 'sunkCosts' ? 'text-danger' : ''}`}>
                    <div className={`overflow-hidden [overflow-wrap:anywhere] motion-safe:transition-all motion-safe:duration-400 ${expanded ? 'max-h-24 py-2' : 'max-h-0'}`}>
                      {value === undefined ? '—' : formatMoney(value)}
                    </div>
                  </td>;
                })}
              </tr>
            ))}
            <tr className={expanded ? 'border-t border-edge bg-soft' : ''}>
              <th scope="row" className="px-3 py-2.5 text-sm font-semibold sm:px-5">Net Worth</th>
              {included.map(s => {
                const { id } = s;
                const value = result?.metrics.finalNetWorth[id];
                const state = result?.availability[id];
                const savingsLoss = loss?.[id];
                return <td key={id} className={`border-l border-edge px-3 py-2.5 align-top [overflow-wrap:anywhere] ${selectedId === id ? 'bg-accent-soft' : ''}`}>
                  <div className="@container flex items-start justify-between gap-1">
                    <div className="min-w-0">
                      {value === undefined ? state
                        ? <ScenarioAvailability name={draftNames[id]} scenario={s} state={state} goTo={current ? goTo : undefined} />
                        : <span className="text-muted">—</span>
                        : <div className="text-xl font-semibold tracking-tight sm:text-2xl">{formatMoney(value)}</div>}
                      {savingsLoss !== undefined && <p className="mt-1 text-xs text-danger">
                        {formatMoney(savingsLoss)} below starting savings
                      </p>}
                    </div>
                    {result?.scenarios[id] && <button className="control control-quiet min-h-7 min-w-7 shrink-0 px-1.5"
                      aria-label={`Breakdown for ${draftNames[id]}`} title="Breakdown"
                      onClick={() => setDetail({ id, source: result })}>
                      <ChartColumn size={15} aria-hidden="true" />
                      <span className="hidden @min-[16rem]:inline">Breakdown</span>
                    </button>}
                  </div>
                </td>;
              })}
            </tr>
            <tr className="border-t border-edge text-xs">
              <th scope="row" className="py-2 pr-2 pl-3 font-medium text-muted sm:pl-5">
                <span className="inline-flex items-center">Housing Burden
                  <HelpTooltip label="Housing Burden" content="First monthly housing payment divided by monthly income. Below 30% is safe, 30% to under 40% is moderate, 40% and above is risky." />
                </span>
              </th>
              {included.map(({ id }) => {
                const burden = current ? result?.housingBurden[id] : undefined;
                const status = burden === undefined ? undefined : getAffordabilityStatus(burden);
                return <td key={id} className={`border-l border-edge px-3 py-2 ${selectedId === id ? 'bg-accent-soft' : ''}`}>
                  {status && burden !== undefined
                    ? <span className={`${burdenColor[status]} font-medium capitalize`}>{burdenLabel(burden)} · {status}</span>
                    : <span className="text-muted">{current ? 'N/A' : '—'}</span>}
                </td>;
              })}
            </tr>
          </tbody>
        </table>
      </div>
      {(ranking.length > 0 || expanded) && <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
        className="flex w-full cursor-pointer items-center justify-between rounded-b-xl border-t border-edge px-4 py-2 text-xs font-medium text-muted hover:bg-soft hover:text-ink sm:px-5">
        {expanded ? 'Hide capital & costs' : 'Show capital & costs'}
        {expanded ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
      </button>}
      </>}
      {deleteId && <Modal title="Delete scenario?" className="max-w-sm p-5" onClose={() => setDeleteId(undefined)}>
        <h3 className="text-base font-semibold">Delete scenario?</h3>
        <p className="mt-2 text-sm text-muted [overflow-wrap:anywhere]">
          This permanently removes <strong>{savedNames[deleteId]}</strong> and its terms. Shared properties and locks stay.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button className="control control-secondary" onClick={() => setDeleteId(undefined)}>Cancel</button>
          <button className="control bg-danger text-panel" onClick={() => {
            setDeleteId(undefined);
            onDelete(deleteId);
          }}>Delete scenario</button>
        </div>
      </Modal>}
      {detail && snapshot && detail.source === snapshot.result && (
        <Suspense fallback={<p role="status" className="p-4 text-sm">Loading scenario details…</p>}>
          <ScenarioDeepDive onClose={() => setDetail(undefined)} result={snapshot.result} input={snapshot.input} initialScenario={detail.id} />
        </Suspense>
      )}
    </section>
  );
}
