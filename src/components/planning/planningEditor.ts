import type { FinancialPlan, PlanEvent } from '../../models/types';
import { formatMoney, formatWholeMoney } from '../../utils/helpers';

export type DraftEvent = Omit<PlanEvent, 'field' | 'direction'> & {
  field: PlanEvent['field'] | '';
  direction: PlanEvent['direction'] | '';
};
export type DraftPlan = Omit<FinancialPlan, 'events' | 'stored'> & {
  events: DraftEvent[];
  stored: DraftEvent[][];
};
export const methods = ['Fixed amount', '% of net income', 'Income minus living expenses'] as const;
export const amountNames = ['Budget', 'Budget share', 'Living expenses'] as const;
export const amountLabels = ['Budget (PLN/mo)', 'Share of income (%)', 'Living expenses (PLN/mo)'] as const;
export const money = (n: number) => Number.isFinite(n) ? formatWholeMoney(n) : '—';
export const magnitude = (n: number) => new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 }).format(Math.abs(n));
export const endOf = (e: DraftEvent, horizon: number) => e.kind === 'delta' ? e.start : e.until || horizon;
export const cadence = (e: DraftEvent) => e.kind === 'delta' ? 'once' : e.kind === 'offset' ? 'period' : e.step === 1 ? 'monthly' : 'annual';
export function complete(e: DraftEvent, mode: FinancialPlan['mode']): e is PlanEvent {
  const share = e.field === 'amount' && mode === 1;
  const max = share || e.unit === 'percent' && e.direction === 'down' ? 100 : 1_000_000;
  const signed = e.direction === 'down' ? -e.value : e.value;
  return !!e.field && !!e.direction && Number.isFinite(e.value) && signed >= 0 && signed <= max &&
    (e.direction === 'set' ? e.kind === 'offset' && e.unit === 'cash' : signed >= .01) &&
    (!share || e.unit === 'cash') && Number.isInteger(e.start) && e.start >= 1 && e.start <= 360 &&
    (e.kind === 'delta' || e.kind === 'rate' && e.until === 0 ||
      Number.isInteger(e.until) && e.until! >= e.start && e.until! <= 360);
}
export function asEvent(e: DraftEvent): PlanEvent {
  return { ...e, field: e.field || 'income', direction: e.direction || 'up' };
}
export function eventDescription(e: PlanEvent, index: number, mode: FinancialPlan['mode']) {
  const share = e.field === 'amount' && mode === 1;
  const value = share ? magnitude(e.value) + (e.direction === 'set' ? '%' : ' pp') :
    e.unit === 'percent' ? magnitude(e.value) + '%' : formatMoney(Math.abs(e.value));
  const sign = e.direction === 'set' ? '=' : e.direction === 'down' ? '−' : '+';
  const frequency = e.kind === 'delta' ? 'once' : e.kind === 'offset' ? 'temporary' : e.step === 1 ? 'monthly' : 'yearly';
  return { name: e.name?.trim() || 'Change ' + (index + 1), rule: sign + value + ' ' + frequency };
}
export function switchMethod(p: DraftPlan, mode: FinancialPlan['mode']): DraftPlan {
  if (p.mode === mode) return p;
  const stored = p.stored.map((events, i) => {
    if (i === mode) return [];
    return i === p.mode ? p.events.filter(e => e.field === 'amount') : events;
  });
  return { ...p, mode, stored, events: [...p.events.filter(e => e.field !== 'amount'), ...p.stored[mode]] };
}
