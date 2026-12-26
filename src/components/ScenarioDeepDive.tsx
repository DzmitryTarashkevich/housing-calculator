import { effectiveScenario } from '../logic/lockedTerms';
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { XAxis, YAxis, CartesianGrid, ResponsiveContainer, ComposedChart, Bar, Line, ReferenceLine, Cell, Tooltip } from 'recharts';
import type {
  Granularity, PeriodComponent, PeriodGroup, PeriodMode, Scenario, ScenarioId, ScenarioTimeSeries, SimulationInput, SimulationResult,
} from '../models/types';
import { aggregatePeriodSnapshots } from '../logic/engine';
import { formatCurrencyShort, formatMoney, formatRate, timelineLabel } from '../utils/helpers';
import { displayNames, scenarioColor, PERIOD_COLORS } from '../config/constants';
import { periodLabel, labels } from '../config/tooltipFormulas';
import { PeriodBreakdown } from './PeriodBreakdown';
import { methods } from './planning/planningEditor';
import { Modal } from './ui/Modal';

interface ScenarioDeepDiveProps {
  onClose: () => void;
  result: SimulationResult;
  input: SimulationInput;
  initialScenario: ScenarioId;
  initialMonth?: number;
  previous?: boolean;
}

const toggleStyle = 'segment';

function Parameters({ series: s, input, result, scenario }: Pick<ScenarioDeepDiveProps, 'input' | 'result'> & { series: ScenarioTimeSeries; scenario: Scenario }) {
  const { macro, tax } = input;
  const property = scenario.kind !== 'rent' ? input.properties.find(p => p.id === scenario.propertyId) : undefined;
  const rent = scenario.kind === 'rent' ? scenario : input.temporaryRent;
  const values: Record<string, string> = {
    'Initial Savings': formatMoney(s.breakdown[0].portfolioStart),
    Horizon: `${input.horizonYears} years`,
    ...(input.user.plan ? {
      'Budget Method': methods[input.user.plan.mode],
      'Scheduled Changes': String(input.user.plan.events.length),
    } : {
      'Requested Budget': `${formatMoney(result.requestedBudget)} (${input.user.maxHousingBudget === undefined ? 'automatic' : 'manual'})`,
    }),
    'Month 1 Budget': `${formatMoney(result.schedule.budget[1])}${result.incomeLimited ? ' · income cap' : ''}`,
    'Investment Discipline': formatRate(s.breakdown[0].investmentDiscipline),
    'Investment Return': formatRate(macro.investmentReturnAnnualPreTax),
    'Investment Tax': formatRate(tax.taxRateInvestments),
    'Turnover Drag': formatRate(macro.taxDragTurnoverPct),
    'Net Return': formatRate(result.effectiveInvestmentRate),
  };
  if (!property || property.moveInDelayMonths) {
    values[property ? 'Temporary Rent' : 'Monthly Rent'] = formatMoney(rent.initialMonthlyRent);
    values['Rent Growth'] = `${formatRate(rent.rentInflationAnnual)} · from month 13`;
  }
  if (property) {
    values.Property = displayNames(input.properties)[property.id];
    values['Property Price'] = formatMoney(property.propertyPrice);
    values['Home Appreciation'] = formatRate(macro.homeAppreciationAnnual);
    values['Buy / Sell Costs'] = `${formatRate(property.buyClosingCostsPct)} / ${formatRate(property.sellClosingCostsPct)}`;
    values['Sale Tax / Exemption'] = `${formatRate(tax.capitalGainsTaxRate)} / after ${tax.capitalGainsExemptionAfterYears} years`;
    values['Move-in Delay'] = `${property.moveInDelayMonths} months`;
    values['Property Tax'] = tax.propertyTaxMode === 'perSqm'
      ? `${formatMoney(tax.propertyTaxPerSqmYear)}/m² × ${property.sizeSqm} m²/yr`
      : `${formatRate(tax.propertyTaxPctOfPrice ?? 0)} of list price/yr`;
    values.HOA = `${formatMoney(property.hoaMonthly)}/month`;
    values.CPI = `${formatRate(macro.cpiAnnual)} · from month 13`;
    values.Maintenance = property.maintenance.points.map(pt => `${pt.ageYears}y: ${formatRate(pt.annualRate)}`).join(', ') || 'None';
  } else if (scenario.kind === 'rent') {
    values['Deposit / Agent Fee'] = `${scenario.rentDepositMonths} / ${scenario.rentAgentFeeMonths} months of rent`;
    values['Deposit Return'] = formatRate(scenario.depositReturnRate);
    values['Renter Insurance'] = `${formatMoney(scenario.renterInsuranceYear)}/year · fixed`;
  }
  if (scenario.kind === 'mortgage') {
    const loan = scenario;
    values['Mortgage Rate'] = formatRate(loan.mortgageRateNominal);
    values['Down Payment'] = formatRate(loan.downPaymentPct);
    values['Payment Type'] = `${loan.paymentType} · ${loan.mortgageTermYears} years`;
    if (loan.introductoryTermYears && loan.introductoryRate !== undefined) {
      values['Intro Rate'] = `${formatRate(loan.introductoryRate)} · ${loan.introductoryTermYears} yr`;
    }
    values['Extra Principal'] = `${formatMoney(loan.extraMonthlyPrincipal)}/month`;
    if (loan.lumpSumPrepayments.length) {
      values.Prepayments = loan.lumpSumPrepayments.map(x => `M${x.monthIndex}: ${formatMoney(x.amount)}`).join(', ');
    }
    values['Owner Insurance'] = `${formatMoney(loan.ownerInsuranceYear)}/year`;
    values.PMI = loan.pmiEnabled ? `${formatRate(loan.pmiRateAnnual)} above ${formatRate(loan.pmiCancelLtvThreshold)} LTV` : 'Off';
    values['Interest Deduction'] = tax.mortgageInterestDeductionEnabled
      ? `${formatRate(tax.mortgageInterestDeductionRate)} · ${tax.mortgageInterestDeductionCapYear ? formatMoney(tax.mortgageInterestDeductionCapYear) + ' cap' : 'uncapped'}`
      : 'Off';
  } else if (scenario.kind === 'cash') values['Cash Discount'] = formatRate(scenario.cashDiscountPct);

  return (
    <details className="border-t border-edge pt-3">
      <summary className="cursor-pointer py-1.5 text-sm font-semibold">Parameters Used in Calculation</summary>
      <div className="mt-2 grid gap-x-6 sm:grid-cols-2 text-[0.8125rem]">
        {Object.entries(values).map(([label, value]) => (
          <div key={label} className="flex justify-between gap-2 border-b border-edge py-1.5">
            <span className="text-muted">{label}</span>
            <span className="text-right">{value}</span>
          </div>
        ))}
      </div>
    </details>
  );
}

export function ScenarioDeepDive({ previous, onClose, result, input, initialScenario, initialMonth }: ScenarioDeepDiveProps) {
  const [selected, setSelected] = useState(initialScenario);
  const [index, setIndex] = useState(Math.max(0, (initialMonth ?? 1) - 1));
  const [mode, setMode] = useState<PeriodMode>('period');
  const [granularity, setGranularity] = useState<Granularity>(initialMonth ? 'monthly' : 'yearly');
  const [group, setGroup] = useState<PeriodGroup>('changes');
  const names = displayNames(result.scenarioList);
  const available = result.scenarioList.map(s => s.id).filter(id => result.scenarios[id]);
  const id = selected;
  const offer = input.scenarios.find(s => s.id === id);
  const scenario = offer && effectiveScenario(offer, input.lockedTerms);
  const s = result.scenarios[id];
  const periods = useMemo(() => aggregatePeriodSnapshots(s, result.horizonMonths, granularity, mode),
    [s, result.horizonMonths, granularity, mode]);
  if (!s || !scenario) return null;
  const last = s.netWorth.length - 1;
  const state = result.availability[id];
  const b = s.breakdown[0];
  const owner = s.homeValue[0] > 0;
  const cards = {
    [state.status === 'complete' ? 'Final Net Worth' : 'Last Net Worth']: s.netWorth[last],
    [owner ? 'Home Equity' : 'Recoverable Deposit']: owner ? s.equity[last] : s.depositAsset[last],
    Portfolio: s.portfolioValue[last], 'Total Sunk': s.sunkCosts[last],
  };
  const p = periods[index] ?? periods[0];
  const total = group === 'changes' ? 'deltaNetWorth' : 'housingOutflow';
  const values: Record<string, number>[] = periods.map(row => row[group]);
  const components = Object.keys(values[0] ?? {}).filter(key => values.some(row => row[key] !== 0)) as PeriodComponent[];

  return (
    <Modal title="Scenario analysis" className="max-w-5xl overflow-hidden [overflow-wrap:anywhere]" onClose={onClose}>
      <div className="flex max-h-[92dvh] flex-col">
        <header className="dialog-heading">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">Scenario analysis</h2>
            <div role="group" aria-label="Scenario" className="segments max-h-24 overflow-auto">
              {available.map(key => <button key={key} className="segment max-w-48" aria-pressed={key === id} title={names[key]}
                onClick={() => {
                  setSelected(key);
                  setIndex(Math.max(0, Math.ceil(Math.min(p?.monthEnd ?? 0, (result.scenarios[key]?.netWorth.length ?? 1) - 1)
                    / (granularity === 'yearly' ? 12 : 1)) - 1));
                }}><span aria-hidden="true" className="mr-1.5 size-2 shrink-0 rounded-full" style={{ background: scenarioColor(key) }}/><span className="truncate">{names[key]}</span></button>)}
            </div>
          </div>
          <button onClick={onClose} aria-label="Close scenario details" className="control control-quiet"><X size={20} aria-hidden="true" /></button>
        </header>
        <div className="form-scroll space-y-3 overflow-y-auto overscroll-contain p-4 sm:px-5">
          {previous && <p className="text-sm text-caution">Previous results. These figures use the last valid inputs.</p>}
          {state.status === 'shortfall' && <p className="text-sm text-caution">
            {last === 0 ? 'No monthly payments were covered. Showing initial balances only.' : `Paid through month ${last}.`}
            {' '}Stopped in month {state.month} with a shortfall of {formatMoney(state.missing)}. Excluded from the final comparison.
          </p>}
          <div>
            <h3 className="eyebrow mb-2">{last ? `${state.status === 'complete' ? 'At horizon' : 'Last funded month'} · month ${last}` : 'Initial balances'}</h3>
            <dl className="grid grid-cols-2 overflow-hidden rounded-lg border border-edge bg-soft md:grid-cols-4">
              {Object.entries(cards).map(([label, value]) => (
                <div key={label} className="px-3 py-2 first:bg-accent-soft first:text-accent">
                  <dt className="mb-0.5 text-xs text-muted">{label}</dt>
                  <dd className="font-semibold tabular-nums">{formatMoney(value)}</dd>
                </div>
              ))}
            </dl>
          </div>
          <details className="space-y-1 text-[0.8125rem] leading-5 text-muted" open={!last || initialMonth === 0}>
            <summary className="min-h-6 cursor-pointer font-medium text-accent">Start · Net Worth {formatMoney(s.netWorth[0])}</summary>
            <p>Savings {formatMoney(b.portfolioStart)}. {owner
              ? `${s.mortgageBalance[0] ? 'Down payment' : 'Purchase price'} ${formatMoney(b.downPayment)}. Purchase fees ${formatMoney(b.buyClosingCosts)}.`
              : `Deposit paid ${formatMoney(b.depositPaid)}. Agent fee ${formatMoney(b.agentFee)}.`} Remaining portfolio {formatMoney(s.portfolioValue[0])}.</p>
            <p>{owner
              ? `Home equity ${formatMoney(s.equity[0])} from a market value of ${formatMoney(s.homeValue[0])} less debt ${formatMoney(s.mortgageBalance[0])}, selling costs ${formatMoney(b.sellClosingCosts)} and sale tax ${formatMoney(b.capitalGainsTax)}.`
              : `Recoverable Deposit ${formatMoney(s.depositAsset[0])} counts once from the start. It is not available to pay rent.`}</p>
          </details>

          {p && <>
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-edge pt-3">
              <div className="segments" role="group" aria-label="Metric">
                <button className={toggleStyle} aria-pressed={group === 'changes'} onClick={() => setGroup('changes')}>Net Worth</button>
                <button className={toggleStyle} aria-pressed={group === 'payments'} onClick={() => setGroup('payments')}>Cash Flow</button>
              </div>
              <div className="segments" role="group" aria-label="Accumulation">
                <button className={toggleStyle} aria-pressed={mode === 'period'} onClick={() => setMode('period')}>Per Period</button>
                <button className={toggleStyle} aria-pressed={mode === 'cumulative'} onClick={() => setMode('cumulative')}>Cumulative</button>
              </div>
              <div className="segments" role="group" aria-label="Period length">
                <button className={toggleStyle} aria-pressed={granularity === 'yearly'} onClick={() => { setGranularity('yearly'); setIndex(0); }}>Yearly</button>
                <button className={toggleStyle} aria-pressed={granularity === 'monthly'} onClick={() => { setGranularity('monthly'); setIndex(0); }}>Monthly</button>
              </div>
            </div>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h3 className="font-semibold">{labels[total]} · {mode === 'period' ? 'per period' : 'since start'}</h3>
                <div className="flex min-w-0 items-center gap-1">
                  <button className="control control-secondary size-9 px-1" aria-label="Previous period" disabled={!index}
                    onClick={() => setIndex(index - 1)}><ChevronLeft size={16}/></button>
                  <select value={p.monthEnd} aria-label="Selected period" className="field-control min-w-0 px-2 text-sm"
                    onChange={e => setIndex(e.currentTarget.selectedIndex)}>
                    {periods.map(row => <option key={row.monthEnd} value={row.monthEnd}>{row.label}</option>)}
                  </select>
                  <button className="control control-secondary size-9 px-1" aria-label="Next period" disabled={index >= periods.length - 1}
                    onClick={() => setIndex(index + 1)}><ChevronRight size={16}/></button>
                </div>
              </div>
              <div className="h-52 text-xs">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={periods} stackOffset="sign" margin={{ top: 10, right: 15 }}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="var(--app-edge)" />
                    <XAxis dataKey="monthEnd" interval="preserveStartEnd" minTickGap={18} stroke="var(--app-muted)"
                      tickFormatter={end => timelineLabel(end, granularity === 'yearly' ? 'year' : 'month')} />
                    <YAxis width={48} stroke="var(--app-muted)" tickFormatter={formatCurrencyShort} />
                    <ReferenceLine y={0} stroke="var(--app-muted)" />
                    <Tooltip cursor={{ fill: 'var(--app-soft)' }} content={({ active, label, payload }) => active && payload.length ? (
                      <div className="work-panel p-3 shadow-lg">
                        <strong>{periods.find(row => row.monthEnd === label)?.label}</strong>
                        {payload.map(item => <div className="flex justify-between gap-3" key={String(item.dataKey)}>
                          <span>{item.name}</span><span>{formatMoney(Number(item.value))}</span>
                        </div>)}
                      </div>
                    ) : null} />
                    {components.map(key => (
                      <Bar key={key} dataKey={`${group}.${key}`} name={periodLabel(key, p)} fill={PERIOD_COLORS[key]}
                        stackId="period" isAnimationActive={false} onClick={(_, i) => setIndex(i)} cursor="pointer">
                        {periods.map(row => <Cell key={row.monthEnd} stroke={row === p ? 'var(--app-ink)' : 'none'} strokeWidth={2} />)}
                      </Bar>
                    ))}
                    <Line type="linear" dataKey={total} name={labels[total]} stroke={PERIOD_COLORS[total]} strokeWidth={2}
                      dot={periods.length === 1} isAnimationActive={false} pointerEvents="none" />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <ul aria-label="Chart legend" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                <li className="inline-flex items-center gap-1.5 font-semibold text-ink"><span className="h-0.5 w-4 bg-ink"/>{labels[total]}</li>
                {components.map(key => <li key={key} className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-xs" style={{ background: PERIOD_COLORS[key] }}/>{periodLabel(key, p)}
                </li>)}
              </ul>
              <p className="mt-2 text-xs text-muted">Select a bar or use the arrows to inspect a period. {group === 'changes' ? 'The line shows the net change in wealth.' : 'The line shows total housing payments as negative amounts.'}</p>
            </div>
            <dl className="grid gap-2 border-t border-edge pt-3 text-sm sm:grid-cols-3">
              {Object.entries({
                'Net income': result.schedule.income,
                'Housing & investing budget': result.schedule.budget,
                'Housing payments': s.cashFlow,
              }).map(([label, series]) => {
                const amount = series.slice(p.monthStart, p.monthEnd + 1).reduce((sum, n) => sum + n, 0);
                return <div key={label}>
                  <dt className="text-xs text-muted">{p.label} · {label}</dt>
                  <dd className={amount < 0 ? 'text-danger' : 'font-semibold'}>{formatMoney(amount)}</dd>
                </div>;
              })}
            </dl>
            <PeriodBreakdown key={`${id}-${group}-${granularity}-${mode}`} snapshot={p} mode={mode} group={group} series={s} result={result} input={input} scenario={scenario} />
          </>}
          <Parameters input={input} result={result} series={s} scenario={scenario} />
        </div>
      </div>
    </Modal>
  );
}
