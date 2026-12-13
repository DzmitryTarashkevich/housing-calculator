import type { MonthlyBreakdown, PeriodItem, PeriodSnapshot, ScenarioTimeSeries, SimulationResult, WaterfallStep } from '../models/types';
import { periodSnapshot } from '../logic/engine';
import { formatMoney, formatRate } from '../utils/helpers';
import { periodLabel } from '../config/tooltipFormulas';

function details(key: PeriodItem, p: PeriodSnapshot, b: MonthlyBreakdown, budget: number): Record<string, string | number> {
  const { start, end } = p;
  switch (key) {
    case 'startNetWorth':
    case 'endNetWorth': {
      const balance = key === 'startNetWorth' ? start : end;
      return { Portfolio: balance.portfolioValue, Equity: balance.equity, Deposit: balance.depositAsset };
    }
    case 'deltaNetWorth':
      return { 'Opening NW': start.netWorth, 'Closing NW': end.netWorth };
    case 'investmentGain':
      return { 'Portfolio Start': start.portfolioValue, Contribution: b.contribution, Deduction: b.interestDeduction,
        Adjustment: b.portfolioRounding, 'Portfolio End': end.portfolioValue };
    case 'contribution':
      return { Budget: budget, 'Housing Payments': p.cashFlow, 'Budget − Payments': b.surplus, Discipline: formatRate(b.investmentDiscipline) };
    case 'interestDeduction':
      return { 'Monthly Interest': b.interestPaid, 'Annual Base After Cap': b.deductibleInterest, 'Portfolio End': end.portfolioValue };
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
      return { 'Debt Start': start.mortgageBalance, 'Annual Rate': start.mortgageBalance ? formatRate(b.mortgageRate) : '—',
        Scheduled: b.mortgagePayment, 'Interest Paid': b.interestPaid, Principal: b.principalPaid, Extra: b.extraPrincipal,
        'Debt End': end.mortgageBalance };
    case 'pmiPaid':
      return { 'Debt Start': start.mortgageBalance, 'Home End': end.homeValue };
    case 'maintenanceCost':
      return { 'Home End': end.homeValue, 'Annual Rate': formatRate(b.maintenanceRate) };
    case 'housingOutflow':
      return { Principal: b.principalPaid, Extra: b.extraPrincipal, 'Running Costs incl. Interest': p.periodSunk };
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
  const rows = Array.from({ length: snapshot.months }, (_, index) => {
    const t = snapshot.monthStart + index;
    const p = periodSnapshot(series, result.horizonMonths, t, 'monthly')!;
    const amount = {
      ...p.changes, ...p.payments, startNetWorth: p.start.netWorth, endNetWorth: p.end.netWorth,
      deltaNetWorth: p.deltaNetWorth, housingOutflow: p.housingOutflow,
    }[key];
    return { t, context: details(key, p, series.breakdown[t], result.budgetBase), amount };
  });
  const columns = Object.keys(rows[0].context);
  return (
    <div className="overflow-auto max-h-72 mt-2">
      <table aria-label={`${title} by month`} className="w-full text-right text-xs whitespace-nowrap tabular-nums">
        <thead className="sticky top-0 bg-gray-100 dark:bg-gray-700">
          <tr>
            <th className="p-2 text-left">Month</th>
            {columns.map(name => <th key={name} className="p-2">{name}</th>)}
            <th className="p-2">{title}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ t, context, amount }) => (
            <tr key={t} className="border-b border-gray-200 dark:border-gray-700">
              <td className="p-2 text-left">{t}</td>
              {Object.entries(context).map(([name, val]) => (
                <td key={name} className="p-2">{typeof val === 'number' ? formatMoney(val) : val}</td>
              ))}
              <td className="p-2 font-semibold">{formatMoney(amount)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="sticky bottom-0 bg-gray-100 dark:bg-gray-700 font-semibold">
          <tr><td className="p-2 text-left" colSpan={columns.length + 1}>{snapshot.label}</td><td className="p-2">{formatMoney(value)}</td></tr>
        </tfoot>
      </table>
    </div>
  );
}
