import { lazy, Suspense, useState } from 'react';
import { ChevronDown, ChevronUp, Trophy, Search } from 'lucide-react';
import type { SimulationResult, SimulationInput, ScenarioId } from '../models/types';
import { formatMoney } from '../utils/helpers';
import { displayNames, scenarioColor } from '../config/constants';

function DetailsUnavailable() {
  return <p role="status" className="p-4 text-sm">Could not load scenario details. Reload the page to try again.</p>;
}

const ScenarioDeepDive = lazy(() => import('./ScenarioDeepDive').then(
  module => ({ default: module.ScenarioDeepDive }),
  () => ({ default: DetailsUnavailable }),
));

interface ComparisonBreakdownProps {
  result: SimulationResult;
  input: SimulationInput;
  horizonYears: number;
}

const rows = [
  ['equity', 'Home Equity', 'Home value less mortgage balance, selling costs and applicable capital gains tax.'],
  ['portfolioValue', 'Investment Portfolio', 'Savings left after closing, adjusted for returns, contributions, withdrawals and interest deductions.'],
  ['depositAsset', 'Recoverable Deposit', 'An asset from the start. Counted once and unavailable for monthly payments.'],
  ['sunkCosts', 'Total Sunk Costs', 'Purchase or agent fees plus running costs including interest, PMI and temporary rent. Not deducted again.'],
] as const;

export function ComparisonBreakdown({ result, input, horizonYears }: ComparisonBreakdownProps) {
  const { metrics, scenarios, scenarioList, horizonMonths } = result;
  const [expanded, setExpanded] = useState(false);
  const [detail, setDetail] = useState<{ id: ScenarioId; source: SimulationResult }>();
  const { comparison, ranking, loss } = metrics;
  const winner = comparison?.kind === 'leader' && !loss[comparison.leader] ? comparison.leader : undefined;
  const titles = displayNames(scenarioList);
  const names = (ids: ScenarioId[]) => ids.map(id => titles[id]).join(' and ');

  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
      <div className="p-4 border-b border-gray-200 dark:border-gray-700 break-words"
        style={winner ? { borderColor: scenarioColor(winner), background: `color-mix(in srgb, ${scenarioColor(winner)} 10%, transparent)` } : undefined}>
        {comparison?.kind === 'leader' && <>
          <div className="font-bold text-lg mb-1">
            {winner && <Trophy className="inline w-5 h-5 text-yellow-500 mr-2" />}
            {titles[comparison.leader]} {winner ? 'Wins!' : 'has the smallest loss.'}
          </div>
          <p className="text-sm">
            After {horizonYears} years: {formatMoney(metrics.finalNetWorth[comparison.leader]!)} net worth,{' '}
            {formatMoney(comparison.margin)} ahead of {names(comparison.runnersUp)}.
          </p>
        </>}
        {comparison?.kind === 'tie' && <p>Tie for highest net worth: {names(comparison.leaders)}.</p>}
        {!comparison && <p>
          {!result.historyLength ? 'No strategy can start. Review the amounts in Settings.'
            : ranking.length === 0 ? 'No strategy reaches the selected horizon.'
              : `Only ${names(ranking)} reaches the selected horizon. No comparison is possible.`}
        </p>}
      </div>
      <div className="overflow-x-auto p-4">
        <table className="min-w-full text-center">
          <thead>
            <tr>
              <th className="border-b-2 border-gray-200 dark:border-gray-700" />
              {scenarioList.map(({ id }) => (
                <th key={id} scope="col" className="border-b-2 border-gray-200 dark:border-gray-700 min-w-40 max-w-64"
                  style={{ color: scenarioColor(id), borderColor: winner === id ? scenarioColor(id) : undefined }}
                  onClick={() => scenarios[id] && setDetail({ id, source: result })}>
                  <button disabled={!scenarios[id]} className="w-full p-3 text-sm uppercase tracking-wide break-words enabled:hover:underline enabled:cursor-pointer"
                    title={scenarios[id] ? 'Click to see detailed breakdown' : undefined}>
                    {winner === id && <Trophy className="inline w-4 h-4 mr-1 text-yellow-500" />}
                    {titles[id]}
                    {scenarios[id] && <Search className="inline w-4 h-4 ml-1" />}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([key, label, tooltip]) => (
              <tr key={key} className="text-sm" aria-hidden={!expanded}>
                <td className="p-0 text-left" title={tooltip}>
                  <div className={`transition-all duration-400 overflow-hidden ${expanded ? 'max-h-24 py-2' : 'max-h-0'}`}>{label}</div>
                </td>
                {scenarioList.map(({ id, kind }) => {
                  const applicable = key === 'equity' ? kind !== 'rent' : key !== 'depositAsset' || kind === 'rent';
                  const value = applicable ? scenarios[id]?.[key][horizonMonths] : undefined;
                  return <td key={id} className={`p-0 ${key === 'sunkCosts' ? 'text-red-600 dark:text-red-400' : ''}`}>
                    <div className={`transition-all duration-400 overflow-hidden ${expanded ? 'max-h-24 py-2' : 'max-h-0'}`}>
                      {value === undefined ? '—' : formatMoney(value)}
                    </div>
                  </td>;
                })}
              </tr>
            ))}
            <tr className={expanded ? 'border-t border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900' : ''}>
              <td className="py-3 pr-4 text-sm font-semibold text-left min-w-24">Net Worth</td>
              {scenarioList.map(({ id }) => {
                const value = metrics.finalNetWorth[id];
                const state = result.availability[id];
                return <td key={id} className="py-3 px-3 text-center">
                  {value === undefined ? (
                    <div className="text-sm text-amber-800 dark:text-amber-300">
                      {state.status === 'shortfall' ? `Stopped in month ${state.month} · ${formatMoney(state.missing)} short`
                        : state.status === 'disabled' ? 'Disabled' : 'Not enough savings'}
                    </div>
                  ) : <div className={`font-bold whitespace-nowrap transition-all ${expanded ? 'text-lg' : 'text-2xl'}`}>
                    {formatMoney(value)}
                  </div>}
                  {loss[id] !== undefined && <p className="mt-1 text-sm text-red-700 dark:text-red-300">
                    {formatMoney(loss[id])} below starting savings
                  </p>}
                </td>;
              })}
            </tr>
          </tbody>
        </table>
      </div>
      {ranking.length > 0 && <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
        className="w-full px-4 py-3 border-t border-gray-200 dark:border-gray-700 flex items-center justify-between hover:bg-gray-50 dark:hover:bg-gray-700/50 text-sm font-medium">
        {expanded ? 'Hide detailed breakdown' : 'Show detailed breakdown'}
        {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>}
      {detail?.source === result && (
        <Suspense fallback={<p role="status" className="p-4 text-sm">Loading scenario details…</p>}>
          <ScenarioDeepDive onClose={() => setDetail(undefined)} result={result} input={input} initialScenario={detail.id} />
        </Suspense>
      )}
    </div>
  );
}
