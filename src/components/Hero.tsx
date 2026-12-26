import React, { useState } from 'react';
import { House, Info, X } from 'lucide-react';
import type { SimulationResult } from '../models/types';
import { formatMoney } from '../utils/helpers';
import { Modal } from './ui/Modal';
import { SettingsDisclosure } from './ui/SettingsDisclosure';
import { ThemeToggle } from './ui/ThemeToggle';

interface HeroProps {
  result?: SimulationResult;
}

const methodologyTitle = 'How are these values calculated?';

export const Hero: React.FC<HeroProps> = ({ result }) => {
  const [showMethodology, setShowMethodology] = useState(false);

  return (
    <>
      <header className="border-b border-edge bg-panel">
        <div className="mx-auto flex min-h-15 max-w-[86rem] items-center justify-between gap-2 px-3 py-2 sm:gap-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-action text-on-action">
              <House size={20} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg leading-6 font-semibold tracking-tight text-ink sm:text-xl">Housing comparison</h1>
              <p className="hidden text-[0.8125rem] leading-4 text-muted sm:block">Compare housing options with one monthly budget</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <button type="button" onClick={() => setShowMethodology(true)} aria-label="How it works"
              className="control control-quiet" title={methodologyTitle}>
              <Info aria-hidden="true" className="size-4" />
              <span className="hidden sm:inline">How it works</span>
            </button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      {showMethodology && (
        <Modal title={methodologyTitle} className="max-h-[80dvh] max-w-3xl overflow-y-auto"
          onClose={() => setShowMethodology(false)}>
          <div className="dialog-heading">
            <h2 className="text-lg font-semibold text-ink sm:text-xl">{methodologyTitle}</h2>
            <button type="button" onClick={() => setShowMethodology(false)} aria-label="Close methodology"
              className="control control-quiet shrink-0">
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
          <div className="space-y-4 p-4 text-sm text-muted sm:p-5">
            <section aria-labelledby="methodology-formula" className="space-y-2">
              <h3 id="methodology-formula" className="font-semibold text-ink">Net worth</h3>
              <p className="rounded-lg bg-soft px-3 py-2 font-semibold text-ink">
                Net worth = home equity + portfolio value + recoverable deposit
              </p>
              <p>Home equity is the home value less any mortgage balance, estimated selling costs and applicable capital gains tax. Estimated sale costs and tax affect equity only.</p>
              <p>Cash Flow shows actual housing payments. The legacy Net Cash Flow figure also includes changes in asset values and other non-cash changes, so it is not spendable cash. Housing payments already reduce contributions.</p>
              <p>Final net worth is compared when at least two strategies reach the horizon. A loss means ending below the original savings. Amounts are nominal PLN. Check the tax assumptions for your situation.</p>
            </section>

            {result && <section aria-labelledby="methodology-values" className="rounded-lg bg-accent-soft px-3 py-2">
              <h3 id="methodology-values" className="mb-1 font-semibold text-ink">Simulation details</h3>
              <dl className="grid gap-2 sm:grid-cols-2">
                <div>
                  <dt>Applied budget in month 1 (PLN)</dt>
                  <dd className="font-semibold tabular-nums text-ink">{formatMoney(result.budgetBase)}</dd>
                </div>
                <div>
                  <dt>Annual investment return after tax and turnover costs</dt>
                  <dd className="font-semibold tabular-nums text-ink">{(result.effectiveInvestmentRate * 100).toFixed(2)}%</dd>
                </div>
              </dl>
            </section>}

            <section aria-labelledby="methodology-budget" className="space-y-3 border-t border-edge pt-4">
              <h3 id="methodology-budget" className="font-semibold text-ink">Budget and investments</h3>
              <ul className="list-disc space-y-1.5 pl-5">
                <li><strong className="text-ink">Shared budget.</strong> All options start with the same savings and income. A fixed amount or income share is capped at net income. With living expenses, the budget equals income less those expenses each month. Income outside the budget is not invested. Utilities are excluded.</li>
                <li><strong className="text-ink">Auto and Lock.</strong> Auto uses the highest initial mandatory monthly cost among funded offers, assuming immediate move-in and including applicable PMI. Temporary rent and extra payments do not raise it. Lock the applied amount to keep it independent of other offers.</li>
              </ul>
              <ul className="list-disc space-y-1.5 border-t border-edge pl-5 pt-3">
                <li><strong className="text-ink">Surplus.</strong> Monthly surplus = budget − actual housing payments. Only the share set by the strategy’s investment discipline is invested. The rest of a positive surplus is not included in net worth.</li>
                <li><strong className="text-ink">Deficit.</strong> A deficit, including any living expenses above income, is withdrawn in full from the portfolio. If it cannot cover the payment, the strategy stops before that month. There is no automatic borrowing.</li>
                <li><strong className="text-ink">Return.</strong> Net annual return = pre-tax return × (1 − investment tax rate) − turnover drag. The opening portfolio earns one twelfth of this rate each month before contributions or withdrawals. An eligible interest deduction is credited at year-end after that month’s payment is covered.</li>
              </ul>
              <p className="border-t border-edge pt-3"><strong className="text-ink">Cost timing.</strong> Rent and CPI-indexed costs use base prices for the first 12 payments, then change in months 13, 25, 37 and so on. Temporary rent has its own price and growth. Property tax and owner insurance follow CPI from purchase. HOA and maintenance start after the move-in delay.</p>
            </section>

            <section aria-labelledby="methodology-scenarios" className="space-y-1 border-t border-edge pt-4">
              <h3 id="methodology-scenarios" className="pb-1 font-semibold text-ink">Scenario details</h3>
              <SettingsDisclosure title="Mortgage" className="border-t border-edge pt-1">
                <ul className="list-disc space-y-1.5 pl-5 text-muted">
                  <li>Pay the down payment and fees upfront, then principal, interest, extra payments, PMI, property tax, insurance, temporary rent, HOA and maintenance.</li>
                  <li>Interest = opening debt × applicable annual rate ÷ 12. After the introductory period, the regular rate applies. Annuity payments are recalculated. Linear loans keep their scheduled principal.</li>
                  <li>PMI uses opening debt and is charged only above the threshold against month-end home value. Owner insurance is separate and continues after payoff.</li>
                  <li>For owners, monthly maintenance = month-end home value × the annual rate for its age since purchase ÷ 12, starting after move-in.</li>
                  <li>Non-recoverable costs include interest, PMI, property tax, insurance, HOA, maintenance, temporary rent and purchase fees.</li>
                </ul>
              </SettingsDisclosure>
              <SettingsDisclosure title="Rent" className="border-t border-edge pt-1">
                <ul className="list-disc space-y-1.5 pl-5 text-muted">
                  <li>Pay the deposit and agent fee upfront, then indexed rent and fixed renter’s insurance.</li>
                  <li>The recoverable deposit counts as an asset from the start. It cannot cover monthly payments and is not added again at the horizon.</li>
                  <li>Non-recoverable costs include rent, insurance and agent fees.</li>
                </ul>
              </SettingsDisclosure>
              <SettingsDisclosure title="Cash purchase" className="border-t border-edge pt-1">
                <ul className="list-disc space-y-1.5 pl-5 text-muted">
                  <li>Pay the discounted price and fees upfront, then property tax, temporary rent, HOA and maintenance.</li>
                  <li>The discount reduces the price paid and the basis for purchase fees and sale tax. Market value is unchanged.</li>
                  <li>Non-recoverable costs include property tax, temporary rent, HOA, maintenance and purchase fees.</li>
                </ul>
              </SettingsDisclosure>
            </section>
          </div>
        </Modal>
      )}
    </>
  );
};
