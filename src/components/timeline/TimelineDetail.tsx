import { eventDescription } from '../planning/planningEditor';
import { ChartNoAxesCombined, X } from 'lucide-react';
import type { SimulationInput, SimulationResult } from '../../models/types';
import { ScenarioMarker } from './ScenarioMarker';
import { displayNames } from '../../config/constants';
import { timelineFormat, timelineMetrics, timelinePlanRules, timelineValue, type TimelineMetric } from '../../logic/timeline';
import { formatMoney, timelineLabel } from '../../utils/helpers';
import { Modal } from '../ui/Modal';

function Rows({ items }: { items: [string, number][] }) {
  return <dl className="divide-y divide-edge text-sm tabular-nums">
    {items.map(([label, amount]) => <div key={label} className="flex items-start justify-between gap-3 py-1.5">
      <dt>{label}</dt><dd className={amount < 0 ? 'shrink-0 text-danger' : 'shrink-0 font-medium'}>{formatMoney(amount)}</dd>
    </div>)}
  </dl>;
}

export interface TimelineDetailSelection { id: string; month: number; metric: TimelineMetric }

export function TimelineDetail({ result, input, selection, onClose, onAnalysis, previous }: {
  result: SimulationResult; input: SimulationInput; selection: TimelineDetailSelection;
  onClose: () => void; onAnalysis?: (id: string, t: number) => void; previous?: boolean;
}) {
  const { id, month: t, metric } = selection;
  const s = result.scenarios[id];
  const b = s?.breakdown[t];
  if (!s || !b) return null;
  const name = displayNames(result.scenarioList)[id];
  const state = result.availability[id];
  const income = result.schedule.income[t];
  const budget = result.schedule.budget[t];
  const metricLabel = timelineMetrics.find(m => m.key === metric)!.label;
  const rules = timelinePlanRules(input.user.plan?.events ?? [], t);
  const paymentParts: [string, number][] = [
    ['Principal repaid', b.principalPaid], ['Extra principal', b.extraPrincipal], ['Interest', b.interestPaid],
    ['Mortgage insurance', b.pmiPaid], ['Rent', b.rentPaid], ['Property tax', b.propertyTax],
    ['Insurance', b.insurance], ['Building fees', b.hoa], ['Maintenance', b.maintenanceCost],
  ].filter(([, n]) => n !== 0) as [string, number][];
  const net = <>
    <h3 className="mt-3 font-semibold">Net worth components</h3>
    {s.homeValue[t] > 0 && <Rows items={[
      ['Home value', s.homeValue[t]], ['Mortgage balance', -s.mortgageBalance[t]],
      ['Selling costs', -b.sellClosingCosts], ['Sale tax', -b.capitalGainsTax], ['Home equity', s.equity[t]],
    ]} />}
    {s.depositAsset[t] > 0 && <Rows items={[['Recoverable deposit', s.depositAsset[t]]]} />}
    <Rows items={[['Investment portfolio', s.portfolioValue[t]], ['Net worth', s.netWorth[t]]]} />
    {t > 0 && <>
      <h3 className="mt-3 font-semibold">Changes this month</h3>
      <Rows items={[
        ['Opening net worth', s.netWorth[t - 1]], ['Investment gain', b.investmentGain],
        ['Portfolio contribution', b.contribution], ['Interest tax savings', b.interestDeduction],
        ['Home appreciation', b.homeAppreciation], ['Debt reduction', b.principalPaid + b.extraPrincipal],
        ['Change in sale costs', s.breakdown[t - 1].sellClosingCosts - b.sellClosingCosts],
        ['Change in sale tax', s.breakdown[t - 1].capitalGainsTax - b.capitalGainsTax],
        ['Portfolio rounding', b.portfolioRounding], ['Closing net worth', s.netWorth[t]],
      ].filter(([, n]) => n !== 0) as [string, number][]} />
    </>}
  </>;
  const payments = <>
    <h3 className="mt-3 font-semibold">Monthly payments</h3>
    {t ? <><Rows items={[...paymentParts, ['Housing payments', s.cashFlow[t]]]} />
      <p className="mt-2 text-xs text-muted">Principal reduces the loan balance. The other payments add to sunk costs.</p>
    </> : <p className="text-sm text-muted">Monthly payments begin in month 1.</p>}
  </>;
  const sunk = <>
    <h3 className="mt-3 font-semibold">{t ? 'Sunk costs this month' : 'At closing'}</h3>
    <Rows items={t ? paymentParts.filter(([label]) => label !== 'Principal repaid' && label !== 'Extra principal')
      : [['Purchase fees', b.buyClosingCosts], ['Agent fee', b.agentFee]]} />
    <Rows items={[['Total sunk costs to date', s.sunkCosts[t]]]} />
    <p className="mt-2 text-xs text-muted">Sunk costs exclude principal, recoverable deposits and future selling costs. They already affect net worth.</p>
  </>;
  const burden = <>
    <h3 className="mt-3 font-semibold">Housing burden</h3>
    {t ? <><Rows items={[['Net income', income], ['Housing payments', s.cashFlow[t]]]} />
      <p className="mt-1 text-sm">{income > 0 ? timelineFormat(timelineValue(result, id, 'burden', t), 'burden', true) + ' of net income'
        : 'Percentage unavailable because net income is zero.'}</p>
    </> : <p className="text-sm text-muted">Housing burden begins in month 1.</p>}
  </>;
  return <Modal title={name + ' · ' + timelineLabel(t, 'month') + ' · ' + metricLabel} className="max-h-[90dvh] max-w-lg overflow-hidden" onClose={onClose}>
    <header className="dialog-heading">
      <h2 className="min-w-0 font-semibold"><ScenarioMarker id={id} />{name} · {timelineLabel(t, 'month')} · {metricLabel}</h2>
      <button className="control control-quiet" onClick={onClose} aria-label="Close breakdown" autoFocus><X size={18}/></button>
    </header>
    <div className="max-h-[70dvh] overflow-y-auto p-4 text-sm">
      {previous && <p className="text-caution">Previous results</p>}
      {metric === 'netWorth' ? <>{net}{sunk}</> : metric === 'sunk' ? <>{sunk}{net}</>
        : metric === 'payments' ? <>{payments}{burden}</> : <>{burden}{payments}</>}
      {!t && <>
        <h3 className="mt-3 font-semibold">At start</h3>
        <Rows items={[['Starting savings', input.user.initialSavings], ['Down payment', b.downPayment],
          ['Purchase fees', b.buyClosingCosts], ['Deposit paid', b.depositPaid], ['Agent fee', b.agentFee],
          ['Invested at start', s.portfolioValue[0]]].filter(([, n]) => n !== 0) as [string, number][]} />
      </>}
      {t > 0 && <>
        <h3 className="mt-3 font-semibold">Income & budget</h3>
        <Rows items={[['Net income', income], ['Housing & investing budget', budget],
          ...(result.schedule.short[t] > 0 ? [['Living expenses from portfolio', result.schedule.short[t]] as [string, number]] : []),
          ['Portfolio contribution / withdrawal', s.investContribution[t]]]} />
        {budget < 0 && <p className="mt-2 text-danger">Living expenses exceed income. The portfolio covers the shortfall when funds are available.</p>}
        {rules.length > 0 && <ul className="mt-2 space-y-1 text-xs text-muted">
          {rules.map((rule, i) => {
            const description = eventDescription(rule, i, input.user.plan?.mode ?? 0);
            return <li key={i}>{description.name} {description.rule}</li>;
          })}
        </ul>}
      </>}
      {state?.status === 'shortfall' && t === s.netWorth.length - 1 &&
        <p className="mt-3 text-caution">Stopped in month {state.month} · {formatMoney(state.missing)} missing. Figures above show the last funded date.</p>}
    </div>
    {onAnalysis && <footer className="border-t border-edge px-4 py-2">
      <button className="control control-edit" onClick={() => { onClose(); onAnalysis(id, t); }}>
        <ChartNoAxesCombined size={16}/> View analysis
      </button>
    </footer>}
  </Modal>;
}
