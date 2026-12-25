import type { Scenario, ScenarioAvailability as Availability, ScenarioId } from '../models/types';
import { formatMoney } from '../utils/helpers';

interface ScenarioAvailabilityProps {
  name: string;
  scenario: Scenario;
  state?: Availability;
  goTo?: (field: string, scenarioId?: ScenarioId) => void;
}

const upfrontHint = {
  mortgage: 'Check the down payment and buy costs.',
  rent: 'Check rent, deposit and agent fee.',
  cash: 'Check the cash discount and buy costs.',
};
const monthlyHint = {
  mortgage: 'Check the loan term, extra payments and temporary rent.',
  rent: 'Check rent and rent growth.',
  cash: 'Check HOA, move-in delay and temporary rent.',
};

export function ScenarioAvailability({ name, scenario, state, goTo }: ScenarioAvailabilityProps) {
  if (!state || state.status === 'complete') return null;
  if (state.status === 'disabled') return <span className="text-sm text-muted">Not included</span>;
  const { kind, id } = scenario;
  const stopped = state.status === 'shortfall';
  const [label, field, target] = stopped ? ['budget', 'common-maxHousingBudget']
    : kind === 'rent' ? ['deposit', `scenario-${id}-rentDepositMonths`, id]
      : ['price', `property-${scenario.propertyId}-propertyPrice`];
  return (
    <div role="group" aria-label={`Availability for ${name}`} className="space-y-1 text-xs text-caution">
      <p className="text-sm font-semibold">{stopped ? `Stopped in month ${state.month}` : 'Not enough savings'}</p>
      <p>{formatMoney(state.missing)} short of {formatMoney(state.required)} {stopped ? 'due' : 'upfront'}.</p>
      <p>{stopped ? monthlyHint[kind] : upfrontHint[kind]}</p>
      <div className="flex flex-wrap gap-x-2 gap-y-1">
        <button className="min-h-6 cursor-pointer font-medium underline underline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={!goTo} onClick={() => goTo?.('common-initialSavings')}>Review savings</button>
        <button className="min-h-6 cursor-pointer font-medium underline underline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={!goTo} onClick={() => goTo?.(field, target)}>Review {label}</button>
      </div>
    </div>
  );
}

