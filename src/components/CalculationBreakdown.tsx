import type { BudgetSchedule, MonthlyBreakdown, PeriodItem, PeriodSnapshot, ScenarioTimeSeries, SimulationResult, WaterfallStep } from '../models/types';
import { periodSnapshot } from '../logic/engine';
import { formatMoney, formatRate } from '../utils/helpers';
import { periodLabel } from '../config/tooltipFormulas';

function details(key: PeriodItem, p: PeriodSnapshot, b: MonthlyBreakdown, schedule: BudgetSchedule, t: number): Record<string, string | number> {
  const { start, end } = p;
  switch (key) {
    case 'startNetWorth':
    case 'endNetWorth': {
      const balance = key === 'startNetWorth' ? start : end;
      return { Portfolio: balance.portfolioValue, Equity: balance.equity, Deposit: balance.depositAsset };
    }
    case 'deltaNetWorth':
      return { 'Opening Net Worth': start.netWorth, 'Closing Net Worth': end.netWorth };
    case 'investmentGain':
      return { 'Opening Portfolio': start.portfolioValue, Contribution: b.contribution, 'Tax Saving Credited': b.interestDeduction,
        'Rounding Adjustment': b.portfolioRounding, 'Closing Portfolio': end.portfolioValue };
    case 'contribution':
      return { 'Net Income': schedule.income[t], ...(schedule.living[t] || schedule.short[t] ? { 'Living Expenses': schedule.living[t] } : {}),
        'Monthly Budget': schedule.budget[t], 'Housing Payments (subtract)': p.cashFlow, 'Budget − Payments': b.surplus, 'Investment Discipline': formatRate(b.investmentDiscipline) };
    case 'interestDeduction':
      return { 'Monthly Interest Paid': b.interestPaid, 'Annual Deductible Interest': b.deductibleInterest, 'Closing Portfolio': end.portfolioValue };
    case 'homeAppreciation':
      return { 'Home Start': start.homeValue, 'Home End': end.homeValue };
    case 'sellingCostImpact':
      return { 'Opening Estimate': start.sellClosingCosts, 'Closing Estimate': end.sellClosingCosts };
    case 'saleTaxImpact':
      return { 'Opening Tax': start.capitalGainsTax, 'Closing Tax': end.capitalGainsTax };
    case 'depositChange':
      return { 'Deposit Start': start.depositAsset, 'Deposit End': end.depositAsset };
    case 'interestPaid':
    case 'debtReduction':
    case 'principalPaid':
    case 'extraPrincipal':
      return { 'Opening Debt': start.mortgageBalance, 'Annual Rate': start.mortgageBalance ? formatRate(b.mortgageRate) : '—',
        'Scheduled Payment': 0 - b.mortgagePayment, 'Interest Paid': 0 - b.interestPaid,
        'Scheduled Principal': 0 - b.principalPaid, 'Extra Principal': 0 - b.extraPrincipal,
        'Closing Debt': end.mortgageBalance };
    case 'pmiPaid':
      return { 'Debt Start': start.mortgageBalance, 'Home End': end.homeValue };
    case 'maintenanceCost':
      return { 'Home End': end.homeValue, 'Annual Rate': formatRate(b.maintenanceRate) };
    case 'housingOutflow':
      return { 'Scheduled Principal': 0 - b.principalPaid, 'Extra Principal': 0 - b.extraPrincipal, 'Running Costs incl. Interest': 0 - p.periodSunk };
    default:
      return {};
  }
}

interface Props {
  series: ScenarioTimeSeries;
  result: SimulationResult;
  snapshot: PeriodSnapshot;
  step: WaterfallStep;
}

export function CalculationBreakdownTable({ series, result, snapshot, step }: Props) {
  const { key, value } = step;
  const title = periodLabel(key, snapshot);
  const months = key === 'startNetWorth' ? [0] : key === 'endNetWorth' ? [snapshot.monthEnd]
    : Array.from({ length: snapshot.months }, (_, index) => snapshot.monthStart + index);
  const rows = months.map(t => {
    const p = periodSnapshot(series, result.horizonMonths, t, 'monthly')!;
    const amount = {
      ...p.changes, ...p.payments, startNetWorth: p.start.netWorth, endNetWorth: p.end.netWorth,
      deltaNetWorth: p.deltaNetWorth, housingOutflow: p.housingOutflow,
    }[key];
    return { t, context: details(key, p, series.breakdown[t], result.schedule, t), amount };
  });
  const columns = Object.keys(rows[0].context);
  const heading = 'sticky top-0 z-10 border-b border-edge bg-soft px-2 py-2 text-right font-semibold text-muted whitespace-normal sm:px-3';
  const firstColumn = 'sticky left-0 z-1 border-r border-edge bg-panel px-2 py-2 text-left font-medium text-ink sm:px-3';
  const numberCell = 'px-2 py-2 text-right whitespace-nowrap sm:px-3';
  return (
    <div role="region" aria-label={`${title} table scroll area`} tabIndex={0}
      className="mt-2 max-h-72 overflow-auto rounded-lg border border-edge focus-visible:outline-offset-2">
      <table aria-label={`${title} by month`} className="w-full border-separate border-spacing-0 bg-panel text-sm text-ink tabular-nums">
        <thead>
          <tr>
            <th scope="col" className={`${heading} left-0 z-20 border-r text-left`}>Month</th>
            {columns.map(name => <th scope="col" key={name} className={`${heading} min-w-24 max-w-36`}>{name}</th>)}
            <th scope="col" className={`${heading} min-w-24 max-w-36`}>{title}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ t, context, amount }) => (
            <tr key={t} className="[&>td]:border-b [&>td]:border-edge [&>th]:border-b [&>th]:border-b-edge">
              <th scope="row" className={firstColumn}>{t}</th>
              {Object.entries(context).map(([name, val]) => (
                <td key={name} className={numberCell}>{typeof val === 'number' ? formatMoney(val) : val}</td>
              ))}
              <td className={`${numberCell} font-semibold`}>{formatMoney(amount)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="font-semibold">
          <tr>
            <th scope="row" className="sticky bottom-0 left-0 z-20 border-t border-r border-edge bg-soft px-2 py-2 text-left sm:px-3">
              {key === 'startNetWorth' ? 'Start' : key === 'endNetWorth' ? `Month ${snapshot.monthEnd}` : snapshot.label}
            </th>
            {columns.length > 0 && <td colSpan={columns.length} className="sticky bottom-0 z-10 border-t border-edge bg-soft" />}
            <td className={`sticky bottom-0 z-10 border-t border-edge bg-soft ${numberCell}`}>{formatMoney(value)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
