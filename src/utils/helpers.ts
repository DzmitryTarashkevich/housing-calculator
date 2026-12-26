import type { SimulationResult } from '../models/types';
import { roundMoney } from '../logic/engine';

const preciseCurrency = new Intl.NumberFormat('pl-PL', {
  style: 'currency', currency: 'PLN', minimumFractionDigits: 0, maximumFractionDigits: 2,
});
export const formatMoney = (value: number) => preciseCurrency.format(roundMoney(value));
const wholeCurrency = new Intl.NumberFormat('pl-PL', {
  style: 'currency', currency: 'PLN', maximumFractionDigits: 0,
});
export const formatWholeMoney = (value: number) => wholeCurrency.format(Math.round(value) || 0);
export const formatRate = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 4 }).format;

export const formatCurrencyShort = new Intl.NumberFormat('en', {
  notation: 'compact', maximumFractionDigits: 2,
}).format;

export function downloadCSV(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

export function timelineMonths(result: SimulationResult, timeUnit: 'year' | 'month') {
  const ends = new Set(Object.values(result.scenarios).flatMap(s => s ? [s.netWorth.length - 1] : []));
  return Array.from({ length: result.historyLength }, (_, t) => t)
    .filter(t => timeUnit === 'month' || t % 12 === 0 || ends.has(t));
}

export function timelineLabel(month: number, unit: 'year' | 'month') {
  if (month === 0) return 'Start';
  return unit === 'year' && month % 12 === 0 ? `Year ${month / 12}` : `Month ${month}`;
}
