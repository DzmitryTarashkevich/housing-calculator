import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { XAxis, YAxis, CartesianGrid, ResponsiveContainer, ComposedChart, Bar, Line, ReferenceLine, Cell, Tooltip } from 'recharts';
import type {
  Granularity, PeriodComponent, PeriodGroup, PeriodMode, Scenario, ScenarioId, ScenarioTimeSeries, SimulationInput, SimulationResult,
} from '../models/types';
import { aggregatePeriodSnapshots } from '../logic/engine';
import { formatCurrencyShort, formatMoney, formatRate } from '../utils/helpers';
import { displayNames, scenarioColor, PERIOD_COLORS } from '../config/constants';
import { periodLabel, labels } from '../config/tooltipFormulas';
import { PeriodBreakdown } from './PeriodBreakdown';
import { Modal } from './ui/Modal';

interface ScenarioDeepDiveProps {
  onClose: () => void;
  result: SimulationResult;
  input: SimulationInput;
  initialScenario: ScenarioId;
}

const toggleStyle = 'rounded px-3 py-1.5 text-sm font-medium hover:bg-gray-200 dark:hover:bg-gray-600 aria-pressed:bg-blue-600 aria-pressed:text-white';

function Parameters({ series: s, input, result, scenario }: Pick<ScenarioDeepDiveProps, 'input' | 'result'> & { series: ScenarioTimeSeries; scenario: Scenario }) {
  const { macro, tax } = input;
  const property = scenario.kind !== 'rent' ? input.properties.find(p => p.id === scenario.propertyId) : undefined;
  const rent = scenario.kind === 'rent' ? scenario : input.temporaryRent;
  const values: Record<string, string> = {
    'Initial Savings': formatMoney(s.breakdown[0].portfolioStart),
    Horizon: `${input.horizonYears} years`,
    'Requested Budget': `${formatMoney(result.requestedBudget)} (${input.user.maxHousingBudget === undefined ? 'automatic' : 'manual'})`,
    'Monthly Budget': `${formatMoney(result.budgetBase)}${result.incomeLimited ? ' · income cap' : ''}`,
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
    <section className="border-t dark:border-gray-700 pt-4">
      <h3 className="font-semibold mb-2">Parameters Used in Calculation</h3>
      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2 text-sm">
        {Object.entries(values).map(([label, value]) => (
          <div key={label} className="flex justify-between gap-2">
            <span className="text-gray-600 dark:text-gray-300">{label}</span>
            <span className="text-right">{value}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function ScenarioDeepDive({ onClose, result, input, initialScenario }: ScenarioDeepDiveProps) {
  const [selected, setSelected] = useState(initialScenario);
  const [index, setIndex] = useState(0);
  const [mode, setMode] = useState<PeriodMode>('period');
  const [granularity, setGranularity] = useState<Granularity>('yearly');
  const [group, setGroup] = useState<PeriodGroup>('changes');
  const names = displayNames(result.scenarioList);
  const available = result.scenarioList.map(s => s.id).filter(id => result.scenarios[id]);
  const id = selected;
  const scenario = input.scenarios.find(s => s.id === id);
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
    <Modal title="Scenario Deep Dive" className="max-w-5xl overflow-hidden" onClose={onClose}>
      <div className="max-h-[90dvh] flex flex-col">
        <header className="border-b dark:border-gray-700 p-4 flex justify-between items-start gap-2">
          <div className="flex gap-3 items-center flex-wrap">
            <h2 className="text-xl font-bold">Scenario Deep Dive</h2>
            <div className="rounded-lg bg-gray-100 dark:bg-gray-900 p-1 max-h-28 overflow-auto">
              {available.map(key => <button key={key} className={toggleStyle} aria-pressed={key === id}
                onClick={() => { setSelected(key); setIndex(0); }}>{names[key]}</button>)}
            </div>
          </div>
          <button onClick={onClose} aria-label="Close scenario details" className="p-1"><X size={20} /></button>
        </header>
        <div className="overflow-y-auto p-4 sm:p-6 space-y-5">
          {state.status === 'shortfall' && <p className="text-sm text-amber-800 dark:text-amber-300">
            {last === 0 ? 'No monthly payments were covered. Showing initial balances only.' : `Paid through month ${last}.`}
            {' '}Stopped in month {state.month}: {formatMoney(state.missing)} short. Excluded from the final comparison.
          </p>}
          <div>
            <h3 className="text-sm mb-2 font-semibold">{last ? `Balances at month ${last}` : 'Initial balances'}</h3>
            <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {Object.entries(cards).map(([label, value]) => (
                <div key={label} className="p-3 rounded-lg" style={{ background: `color-mix(in srgb, ${scenarioColor(id)} 10%, transparent)` }}>
                  <dt className="text-xs mb-1">{label}</dt>
                  <dd className="font-semibold tabular-nums">{formatMoney(value)}</dd>
                </div>
              ))}
            </dl>
          </div>
          <details className="text-sm" open={!last}>
            <summary className="cursor-pointer font-medium">Start · Net Worth {formatMoney(s.netWorth[0])}</summary>
            <p>Savings {formatMoney(b.portfolioStart)}. {owner
              ? `${s.mortgageBalance[0] ? 'Down payment' : 'Purchase price'} ${formatMoney(b.downPayment)}; purchase fees ${formatMoney(b.buyClosingCosts)}.`
              : `Deposit paid ${formatMoney(b.depositPaid)}; agent fee ${formatMoney(b.agentFee)}.`} Remaining portfolio {formatMoney(s.portfolioValue[0])}.</p>
            <p>{owner
              ? `Home equity ${formatMoney(s.equity[0])}: market value ${formatMoney(s.homeValue[0])} less debt ${formatMoney(s.mortgageBalance[0])}, selling costs ${formatMoney(b.sellClosingCosts)} and sale tax ${formatMoney(b.capitalGainsTax)}.`
              : `Recoverable Deposit ${formatMoney(s.depositAsset[0])} counts once from the start. It is not available to pay rent.`}</p>
          </details>

          {p && <>
            <div className="flex gap-2 flex-wrap justify-between">
              <div>
                <button className={toggleStyle} aria-pressed={group === 'changes'} onClick={() => setGroup('changes')}>Net Worth</button>
                <button className={toggleStyle} aria-pressed={group === 'payments'} onClick={() => setGroup('payments')}>Cash Flow</button>
              </div>
              <div>
                <button className={toggleStyle} aria-pressed={mode === 'period'} onClick={() => setMode('period')}>Per Period</button>
                <button className={toggleStyle} aria-pressed={mode === 'cumulative'} onClick={() => setMode('cumulative')}>Cumulative</button>
              </div>
              <div>
                <button className={toggleStyle} aria-pressed={granularity === 'yearly'} onClick={() => { setGranularity('yearly'); setIndex(0); }}>Yearly</button>
                <button className={toggleStyle} aria-pressed={granularity === 'monthly'} onClick={() => { setGranularity('monthly'); setIndex(0); }}>Monthly</button>
              </div>
            </div>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h3 className="font-semibold">{labels[total]} · {mode === 'period' ? 'per period' : 'since start'}</h3>
                <select value={p.monthEnd} aria-label="Selected period" className="text-sm border rounded p-1 dark:bg-gray-800"
                  onChange={e => setIndex(e.currentTarget.selectedIndex)}>
                  {periods.map(row => <option key={row.monthEnd} value={row.monthEnd}>{row.label}</option>)}
                </select>
              </div>
              <div className="h-64 text-xs">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={periods} stackOffset="sign" margin={{ top: 10, right: 15 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                    <XAxis dataKey="label" interval="preserveStartEnd" minTickGap={18} />
                    <YAxis tickFormatter={formatCurrencyShort} />
                    <ReferenceLine y={0} stroke="#94a3b8" />
                    <Tooltip content={({ active, label, payload }) => active && payload.length ? (
                      <div className="rounded-lg border bg-white dark:bg-gray-800 dark:border-gray-600 p-3 shadow-lg">
                        <strong>{label}</strong>
                        {payload.map(item => <div className="flex justify-between gap-3" key={String(item.dataKey)}>
                          <span>{item.name}</span><span>{formatMoney(Number(item.value))}</span>
                        </div>)}
                      </div>
                    ) : null} />
                    {components.map(key => (
                      <Bar key={key} dataKey={`${group}.${key}`} name={periodLabel(key, p)} fill={PERIOD_COLORS[key]}
                        stackId="period" isAnimationActive={false} onClick={(_, i) => setIndex(i)} cursor="pointer">
                        {periods.map(row => <Cell key={row.monthEnd} stroke={row === p ? '#2563eb' : 'none'} strokeWidth={2} />)}
                      </Bar>
                    ))}
                    <Line type="linear" dataKey={total} name={labels[total]} stroke={PERIOD_COLORS[total]} strokeWidth={2}
                      dot={periods.length === 1} isAnimationActive={false} pointerEvents="none" />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <p className="text-xs text-gray-600 dark:text-gray-300">The blue line is the signed total. Select a bar or use the period list.</p>
            </div>
            <PeriodBreakdown key={`${id}-${group}-${granularity}-${mode}`} snapshot={p} mode={mode} group={group} series={s} result={result} input={input} scenario={scenario} />
          </>}
          <Parameters input={input} result={result} series={s} scenario={scenario} />
        </div>
      </div>
    </Modal>
  );
}
