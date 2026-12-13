import React from 'react';
import { AlertCircle } from 'lucide-react';
import type { Scenario, ScenarioAvailability as Availability } from '../models/types';
import { formatMoney } from '../utils/helpers';

interface ScenarioAvailabilityProps {
  name: string;
  scenario: Scenario;
  state?: Availability;
  goTo: (field: string) => void;
}

const upfrontHint = {
  mortgage: 'Reduce Down Payment or Price, or review Buy Costs.',
  rent: 'Review Rent, Deposit and Agent Fee under More.',
  cash: 'Reduce Price or Buy Costs, or check Cash Discount.',
};
const monthlyHint = {
  mortgage: 'Check Term, Extra Payment and temporary rent.',
  rent: 'Review Rent and Rent Growth.',
  cash: 'Review HOA, Move-in Delay and temporary rent.',
};

export const ScenarioAvailability: React.FC<ScenarioAvailabilityProps> = ({ name, scenario, state, goTo }) => {
  if (!state || state.status === 'complete') return null;
  const { kind, id } = scenario;
  const [label, field] = state.status === 'shortfall' ? ['budget', 'common-maxHousingBudget']
    : kind === 'rent' ? ['deposit', `scenario-${id}-rentDepositMonths`]
      : ['price', `property-${scenario.propertyId}-propertyPrice`];
  return (
    <div role="status" className="rounded-lg p-3 text-sm flex gap-2 bg-amber-50 text-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
      <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
      <p className="min-w-0 break-words">
        <strong>{name}: </strong>
        {state.status === 'disabled' && 'Disabled in this profile. Enable it to compare.'}
        {state.status === 'insufficient' && <>
          Need {formatMoney(state.required)} upfront. Increase Savings by <strong>{formatMoney(state.missing)}</strong> to start. {upfrontHint[kind]}
        </>}
        {state.status === 'shortfall' && <>
          Stopped in month {state.month}. The budget and portfolio fall <strong>{formatMoney(state.missing)} short</strong> of
          {' '}the {formatMoney(state.required)} payment. {monthlyHint[kind]} More savings may also help.
        </>}
        {state.status !== 'disabled' && <span className="mt-1 flex flex-wrap gap-x-3">
          <button className="underline" onClick={() => goTo('common-initialSavings')}>Review savings</button>
          <button className="underline" onClick={() => goTo(field)}>Review {label}</button>
        </span>}
      </p>
    </div>
  );
};

