import React, { useState } from 'react';
import { TrendingUp, Info, X } from 'lucide-react';
import type { SimulationResult } from '../models/types';
import { formatMoney } from '../utils/helpers';
import { Modal } from './ui/Modal';

interface HeroProps {
  result: SimulationResult;
}

const methodologyTitle = 'How are these values calculated?';

export const Hero: React.FC<HeroProps> = ({ result }) => {
  const [showMethodology, setShowMethodology] = useState(false);

  return (
    <>
      <div className="bg-gradient-to-r from-blue-600 to-blue-700 text-white py-8 px-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="p-2 bg-white/10 rounded-lg">
              <TrendingUp className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">
                Housing comparison
              </h1>
              <p className="text-sm text-blue-100">
                Compare housing options with one monthly budget
              </p>
            </div>
          </div>
          
          <button
            onClick={() => setShowMethodology(true)}
            aria-label="How it works"
            className="p-2 hover:bg-white/10 rounded-lg transition-colors flex items-center gap-2 text-sm"
            title={methodologyTitle}
          >
            <Info className="w-5 h-5" />
            <span className="hidden sm:inline">How it works</span>
          </button>
        </div>
      </div>

      {showMethodology && (
        <Modal title={methodologyTitle} className="max-w-3xl max-h-[80dvh] overflow-y-auto"
          onClose={() => setShowMethodology(false)}
        >
            <div className="sticky top-0 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 p-4 flex items-center justify-between">
              <h2 className="text-xl font-bold">{methodologyTitle}</h2>
              <button
                onClick={() => setShowMethodology(false)}
                aria-label="Close methodology"
                className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded transition-colors"
              >
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-sm text-gray-700 dark:text-gray-300">
              <div className="p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg">
                <h3 className="font-semibold text-sm text-blue-900 dark:text-blue-100 mb-2">Simulation Details</h3>
                <p className="text-xs text-blue-800 dark:text-blue-200">
                  {result.historyLength > 0 && <>Monthly budget: <strong>{formatMoney(result.budgetBase)}</strong>. </>}
                  Annual investment return after tax and turnover costs: <strong>{(result.effectiveInvestmentRate * 100).toFixed(2)}%</strong>.
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-base text-gray-900 dark:text-white mb-2">Budget-Based Comparison</h3>
                <p>Every alternative starts with the same savings and net income. The monthly allowance covers housing and investments; income outside it is not invested. Utilities are excluded, even for different homes.</p>
                <p>Auto uses the highest initial mandatory cost among funded offers assuming immediate move-in, including applicable PMI. Temporary rent and extra payments do not raise it. Lock the applied amount to keep it independent of other offers. Both modes cap the budget at income and hold it fixed over time.</p>
                <p>Each month, subtract actual housing payments from the shared budget. A positive balance is invested according to that strategy’s discipline. A deficit is withdrawn in full. If the portfolio cannot cover it, that strategy stops before the unpaid month. There is no automatic borrowing.</p>
                <p>Rent and CPI-indexed costs use base prices for the first 12 payments and change in months 13, 25, 37 and so on. Temporary rent has its own price and growth, independent of rental offers. CPI applies to property tax, owner insurance and HOA from purchase. HOA and maintenance start after the delay.</p>
              </div>

              <div>
                <h3 className="font-semibold text-base text-gray-900 dark:text-white mb-2">Investment Growth</h3>
                <p>Net annual return = pre-tax return × (1 − investment tax rate) − turnover drag. Each month the opening portfolio earns one twelfth of this rate before the contribution or withdrawal. An eligible interest deduction is credited at year-end only after that month’s payment is covered.</p>
              </div>

              <div>
                <h3 className="font-semibold text-base text-gray-900 dark:text-white mb-2">Mortgage Scenario</h3>
                <ul className="list-disc pl-5 space-y-1">
                  <li><strong>Cash Flow:</strong> Down payment and fees upfront, then principal, interest, extra payments, PMI, property tax, insurance, temporary rent, HOA and maintenance.</li>
                  <li><strong>Home Equity:</strong> Home value less mortgage balance, selling costs and applicable capital gains tax.</li>
                  <li><strong>Interest:</strong> Opening debt × applicable annual rate ÷ 12. After the introductory period, the regular rate applies. Annuity payments are recalculated then; linear loans keep their scheduled principal.</li>
                  <li><strong>PMI:</strong> Based on opening debt, charged only above the threshold against month-end home value. Owner insurance is separate and continues even after payoff.</li>
                  <li><strong>Maintenance:</strong> For any owner, month-end home value × the annual rate for that age since purchase ÷ 12, starting after move-in.</li>
                  <li><strong>Sunk Costs:</strong> Interest, PMI, property tax, insurance, HOA, maintenance, temporary rent and purchase fees.</li>
                </ul>
              </div>

              <div>
                <h3 className="font-semibold text-base text-gray-900 dark:text-white mb-2">Rent Scenario</h3>
                <ul className="list-disc pl-5 space-y-1">
                  <li><strong>Cash Flow:</strong> Deposit and agent fee upfront, then indexed rent and fixed renter’s insurance.</li>
                  <li><strong>Recoverable Deposit:</strong> Counts as an asset from the start, but cannot cover monthly payments. It is not added again at the horizon.</li>
                  <li><strong>Sunk Costs:</strong> Rent, insurance and agent fees.</li>
                </ul>
              </div>

              <div>
                <h3 className="font-semibold text-base text-gray-900 dark:text-white mb-2">Cash Purchase Scenario</h3>
                <ul className="list-disc pl-5 space-y-1">
                  <li><strong>Cash Flow:</strong> Discounted price and fees upfront, then property tax, temporary rent, HOA and maintenance.</li>
                  <li><strong>Home Equity:</strong> Home value less selling costs and applicable capital gains tax.</li>
                  <li><strong>Discount:</strong> Reduces the price paid and the basis for purchase fees and sale tax, not the market value.</li>
                  <li><strong>Sunk Costs:</strong> Property tax, temporary rent, HOA, maintenance and purchase fees.</li>
                </ul>
              </div>

              <div>
                <h3 className="font-semibold text-base text-gray-900 dark:text-white mb-2">Net Worth Calculation</h3>
                <p>At each time point: <strong>Net Worth = Home Equity + Portfolio Value + Recoverable Deposit</strong>.</p>
                <p>Changes include portfolio returns, actual contributions, tax refunds, home price changes, debt reduction and changes in estimated sale costs and tax. Selling costs and sale tax are estimates, not monthly payments. Housing costs already reduce contributions.</p>
                <p>Cash Flow shows actual housing outflows. The separate legacy Net Cash Flow figure includes non-cash changes and is not the amount you can spend.</p>
                <p className="mt-2">We compare final net worth only when at least two strategies reach the horizon. A loss means ending below the original savings, not trailing another strategy.</p>
              </div>
            </div>
        </Modal>
      )}
    </>
  );
};

