import type { ScenarioTimeSeries, SimulationResult } from '../models/types';
import { roundMoney } from './engine';

export function exportToCSV(result: SimulationResult): string {
  const headers = ['Year', 'Month'];
  const columns: (number[] | undefined)[] = [];
  for (const { id, name, kind } of result.scenarioList) {
    const add = (label: string, key: Exclude<keyof ScenarioTimeSeries, 'breakdown'>) => {
      headers.push(`"Scenario ${id} ${name.replaceAll('"', '""')}_${label}"`);
      columns.push(result.scenarios[id]?.[key]);
    };
    add('NetWorth', 'netWorth');
    add('CashFlow', 'cashFlow');
    add('Sunk', 'sunkCosts');
    if (kind === 'mortgage') add('Balance', 'mortgageBalance');
    if (kind !== 'rent') add('HomeValue', 'homeValue');
  }
  const rows: string[] = [];
  const amount = (value?: number) => value === undefined ? '' : roundMoney(value).toFixed(2);
  for (let t = 0; t < result.historyLength; t++) {
    rows.push([Math.floor(t / 12), t % 12, ...columns.map(column => amount(column?.[t]))].join(','));
  }

  return [headers.join(','), ...rows].join('\n');
}

