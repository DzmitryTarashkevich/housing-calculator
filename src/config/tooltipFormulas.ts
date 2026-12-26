import type { PeriodItem, PeriodSnapshot, Scenario, SimulationInput, SimulationResult } from '../models/types';
import { formatMoney, formatRate } from '../utils/helpers';

export const labels: Record<PeriodItem | 'buyClosingCosts' | 'agentFee', string> = {
  buyClosingCosts: 'Buy Closing Costs', agentFee: 'Agent Fee',
  investmentGain: 'Investment Gain', contribution: 'Contribution', interestDeduction: 'Interest Deduction',
  portfolioRounding: 'Sub-cent Adjustment', homeAppreciation: 'Home Appreciation', debtReduction: 'Debt Reduction',
  sellingCostImpact: 'Selling Cost Impact', saleTaxImpact: 'Sale Tax Impact', depositChange: 'Deposit Change',
  principalPaid: 'Scheduled Principal', extraPrincipal: 'Extra Principal', interestPaid: 'Interest', pmiPaid: 'PMI',
  rentPaid: 'Rent', propertyTax: 'Property Tax', insurance: 'Insurance', hoa: 'HOA', maintenanceCost: 'Maintenance',
  startNetWorth: 'Start Net Worth', endNetWorth: 'End Net Worth', deltaNetWorth: 'Δ Net Worth', housingOutflow: 'Housing Outflow',
};

export function periodLabel(key: keyof typeof labels, p: PeriodSnapshot) {
  return key === 'rentPaid' && p.start.homeValue > 0 ? 'Temporary Rent' : labels[key];
}

export function getTooltipData(key: PeriodItem, p: PeriodSnapshot, input: SimulationInput, result: SimulationResult, scenario: Scenario) {
  const { macro, tax } = input;
  const owner = scenario.kind !== 'rent';
  const property = owner ? input.properties.find(home => home.id === scenario.propertyId) : undefined;
  const rent = owner ? input.temporaryRent : scenario;
  const mortgage = scenario.kind === 'mortgage' ? scenario : undefined;
  const { start, end } = p;
  const equity = 'Portfolio + recoverable deposit + home value − debt − selling costs − sale tax.';
  const indexed = `Annual steps from month 13 at ${formatRate(macro.cpiAnnual)} CPI.`;
  const taxBase = tax.propertyTaxMode === 'perSqm'
    ? `${property?.sizeSqm} m² × ${formatMoney(tax.propertyTaxPerSqmYear)}/m²`
    : `${formatRate(tax.propertyTaxPctOfPrice ?? 0)} × list price`;
  const formula: Record<PeriodItem, string> = {
    investmentGain: `Opening portfolio × ${formatRate(result.effectiveInvestmentRate)} net annual return ÷ 12 each month. Gains and losses stay invested.`,
    contribution: `Monthly budget${p.months === 1 ? ' (' + formatMoney(result.schedule.budget[p.monthEnd]) + ')' : ' in each month'} − housing payments. A negative budget includes living expenses above income. Invest the discipline share of each surplus; withdraw the full shortfall.`,
    interestDeduction: `Year-end interest paid in that year, capped if applicable, × ${formatRate(tax.mortgageInterestDeductionRate)}. Credited after covering the payment.`,
    portfolioRounding: 'Only a negative balance smaller than half a grosz is raised to zero, before any tax refund.',
    homeAppreciation: `Opening home value × ${formatRate(macro.homeAppreciationAnnual)} ÷ 12 each month. A valuation change, not cash received.`,
    debtReduction: 'Opening debt − closing debt. Includes scheduled and extra principal exactly once, not interest.',
    sellingCostImpact: `Opening estimate − closing estimate. Each estimate is home value × ${formatRate(property?.sellClosingCostsPct ?? 0)}. Not a payment.`,
    saleTaxImpact: `Opening estimate − closing estimate. Tax is ${formatRate(tax.capitalGainsTaxRate)} of positive sale proceeds after costs above purchase price, zero from year ${tax.capitalGainsExemptionAfterYears} end.`,
    depositChange: 'Closing recoverable deposit − opening recoverable deposit. Already an asset at the start.',
    principalPaid: 'Scheduled mortgage payment less interest, limited to the remaining loan. Extra payments are separate.',
    extraPrincipal: 'Monthly extra plus any lump sum, limited to the debt left after scheduled principal.',
    interestPaid: 'Opening debt × applicable annual rate ÷ 12 each month. The rate may change after the introductory period.',
    pmiPaid: mortgage ? `Opening debt × ${formatRate(mortgage.pmiRateAnnual)} ÷ 12 while opening debt exceeds ${formatRate(mortgage.pmiCancelLtvThreshold)} of month-end home value.` : '',
    rentPaid: `${formatMoney(rent.initialMonthlyRent)} per month, adjusted by ${formatRate(rent.rentInflationAnnual)} in months 13, 25, …${owner ? ' Only during the move-in delay.' : ''}`,
    propertyTax: `Annual base (${taxBase}) ÷ 12 from purchase. ${indexed}`,
    insurance: owner
      ? `Owner premium ${formatMoney(mortgage?.ownerInsuranceYear ?? 0)}/year ÷ 12 from purchase. ${indexed}`
      : `Renter premium ${formatMoney(scenario.renterInsuranceYear)}/year ÷ 12, without CPI adjustments.`,
    hoa: `${formatMoney(property?.hoaMonthly ?? 0)} per month after move-in. ${indexed} Indexing starts at purchase.`,
    maintenanceCost: 'Month-end home value × annual rate interpolated by age since purchase ÷ 12. Starts after move-in.',
    startNetWorth: equity, endNetWorth: equity,
    deltaNetWorth: `Closing net worth (${formatMoney(end.netWorth)}) − opening net worth (${formatMoney(start.netWorth)}). Housing payments already reduce contributions.`,
    housingOutflow: 'Negative sum of real housing payments. Includes principal, extra payments and all running costs. Excludes upfront costs and valuation changes.',
  };
  return { title: periodLabel(key, p), formula: formula[key] };
}
