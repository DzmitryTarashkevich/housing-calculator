import { useMemo } from 'react';
import { Layers, Landmark, Wallet, CalendarDays, type LucideIcon } from 'lucide-react';
import type { Scenario, ScenarioId, SimulationInput, SimulationResult } from '../../models/types';
import { cents } from '../../logic/engine';
import { formatWholeMoney as formatMoney } from '../../utils/helpers';
import { HelpTooltip } from '../ui/HelpTooltip';
import { ScenarioAvailability } from '../ScenarioAvailability';
import { NetWorthValue, UpfrontLegend, UpfrontValue } from './OverviewValues';
import { usePaymentUnit } from '../paymentUnit';
import { PaymentUnitSwitch } from '../PaymentUnitSwitch';
import { PaymentChart } from './PaymentChart';
import { overviewPaymentData } from './paymentData';

const detailRows = [
  ['equity', 'Home Equity', 'Home value less mortgage balance, selling costs and applicable capital gains tax.', 'var(--finance-housing)'],
  ['portfolioValue', 'Investment Portfolio', 'Savings left after closing, adjusted for returns, contributions, withdrawals and interest deductions.', 'var(--finance-investments)'],
  ['depositAsset', 'Recoverable Deposit', 'An asset from the start. Counted once and unavailable for monthly payments.', 'var(--finance-deposit)'],
  ['sunkCosts', 'Total Sunk Costs', 'Purchase or agent fees plus running costs including interest, PMI and temporary rent. Not deducted again.', 'var(--finance-other-expenses)'],
] as const;

function RowTitle({ icon: Icon, title, help, caption, children }: {
  icon: LucideIcon; title: string; help: string; caption?: string; children?: React.ReactNode;
}) {
  return <th scope="row" className="px-3 py-2 align-top text-left text-xs font-medium text-muted sm:px-4">
    <div className="flex items-start gap-1">
      <Icon size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-muted" />
      <span className="min-w-0 flex-1 text-[0.8125rem] font-semibold text-ink">{title}</span>
      <HelpTooltip label={title} content={help} />
    </div>
    {caption && <p className="mt-0.5 text-xs font-normal text-muted">{caption}</p>}
    {children}
  </th>;
}

function Band({ title, count }: { title: string; count: number }) {
  return <tr className="border-y border-edge bg-soft">
    <th colSpan={count + 1} scope="rowgroup" className="px-3 py-1.5 text-left text-xs font-semibold text-ink sm:px-4">{title}</th>
  </tr>;
}

interface Props {
  scenarios: Scenario[];
  names: Record<ScenarioId, string>;
  result?: SimulationResult;
  resultInput: SimulationInput;
  current: boolean;
  expanded: boolean;
  selectedId?: ScenarioId;
  goTo: (field: string, scenarioId?: ScenarioId) => void;
}

export function OverviewRows({ scenarios, names, result, resultInput, current, expanded, selectedId, goTo }: Props) {
  const [unit] = usePaymentUnit();
  const ids = useMemo(() => scenarios.map(s => s.id), [scenarios]);
  const data = useMemo(() => result ? overviewPaymentData(result, ids, unit) : undefined, [result, ids, unit]);
  const hasBalance = !!result && ids.some(id => {
    const balance = result.scenarios[id]?.mortgageBalance[result.horizonMonths];
    return balance !== undefined && cents(balance) > 0;
  });
  const selected = (id: ScenarioId) => selectedId === id ? 'bg-accent-soft/50' : '';
  return <tbody>
    {expanded && detailRows.map(([key, label, help, color]) => <tr key={key} className="border-t border-edge">
      <th scope="row" className="px-3 py-1.5 text-left text-xs font-medium text-muted sm:px-4">
        <span className="inline-flex items-center gap-1.5">
          <i aria-hidden="true" className="size-2 shrink-0 rounded-xs" style={{ background: color }} />
          {label}<HelpTooltip label={label} content={help} />
        </span>
      </th>
      {scenarios.map(({ id, kind }) => {
        const applicable = key === 'equity' ? kind !== 'rent' : key !== 'depositAsset' || kind === 'rent';
        const value = result && applicable ? result.scenarios[id]?.[key][result.horizonMonths] : undefined;
        return <td key={id} className={`border-l border-edge px-3 py-1.5 text-sm ${selected(id)}`}>{value === undefined ? '—' : formatMoney(value)}</td>;
      })}
    </tr>)}
    <tr className="border-t border-edge">
      <RowTitle icon={Layers} title="Net Worth" caption={`After ${resultInput.horizonYears} years`}
        help="Stronger shading indicates a larger share of net worth. At the chosen horizon, add investments and recoverable deposits to home equity after mortgage debt, sale fees and tax." />
      {scenarios.map(s => {
        const state = result?.availability[s.id];
        const value = result?.metrics.finalNetWorth[s.id];
        return <td key={s.id} className={`border-l border-edge px-3 py-2.5 align-top [overflow-wrap:anywhere] ${selected(s.id)}`}>
          {value !== undefined ? <>
              <NetWorthValue id={s.id} scenario={s} result={result} />
              {result?.metrics.loss[s.id] !== undefined && <p className="mt-1 text-xs text-caution">
                {formatMoney(result.metrics.loss[s.id]!)} below starting savings
              </p>}
            </>
            : state && state.status !== 'complete' ? <ScenarioAvailability name={names[s.id]} scenario={s} state={state} goTo={current ? goTo : undefined} />
              : <span className="text-muted">—</span>}
        </td>;
      })}
    </tr>
    <Band title="Housing costs" count={scenarios.length} />
    {hasBalance && <tr className="border-t border-edge">
      <RowTitle icon={Landmark} title="Mortgage balance" help="Principal still owed at the horizon. This debt is already deducted from net worth." />
      {scenarios.map(({ id, kind }) => {
        const balance = kind === 'mortgage' && result ? result.scenarios[id]?.mortgageBalance[result.horizonMonths] : undefined;
        return <td key={id} className={`border-l border-edge px-3 py-2 text-sm ${selected(id)}`}>
          {balance === undefined ? '—' : cents(balance) > 0 ? formatMoney(balance) : 'Paid off'}
        </td>;
      })}
    </tr>}
    <tr className="border-t border-edge">
      <RowTitle icon={Wallet} title="Upfront cash" caption={`Savings · ${formatMoney(resultInput.user.initialSavings)}`}
        help="Cash needed at signing, including the down payment or cash price and purchase fees, or the rental deposit and agent fee. The rest starts in investments.">
        <UpfrontLegend />
      </RowTitle>
      {scenarios.map(({ id }) => <td key={id} className={`border-l border-edge px-3 py-2 align-top ${selected(id)}`}>
        <UpfrontValue id={id} result={result} input={resultInput} />
      </td>)}
    </tr>
    <tr className="border-t border-edge">
      <RowTitle icon={CalendarDays} title="Monthly payments vs budget"
        help="Hover over the chart or use the arrow keys to explore each month. The left gauge shows housing payments as a share of net income. The green dashed line shows the monthly budget for housing and investing. Investment discipline sets how much of a surplus goes into the portfolio. Withdrawals cover the full shortfall.">
        <PaymentUnitSwitch label="Monthly payment units" className="mt-1.5"/>
        <p className="mt-1.5 text-xs font-normal text-muted"><span className="block"><i aria-hidden="true" className="mr-1 inline-block size-2 rounded-xs bg-(--finance-investments)" />Available to invest</span>
          <span className="block"><i aria-hidden="true" className="mr-1 inline-block size-2 rounded-xs bg-danger" />From portfolio</span></p>
      </RowTitle>
      {scenarios.map(({ id }) => {
        const points = data?.series[id] ?? [];
        return <td key={id} className={`relative border-l border-edge px-3 py-2 align-top ${selected(id)}`}>
          {data && result && <PaymentChart points={points} scale={data} unit={unit}
            name={names[id]} horizon={result.horizonMonths} current={current} />}
        </td>;
      })}
    </tr>
  </tbody>;
}
