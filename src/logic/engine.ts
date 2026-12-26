import { makeSchedule, planError, staticPlan } from './planning';
import { effectiveScenario, validLocks } from './lockedTerms';
import type {
  SimulationInput,
  SimulationResult,
  ScenarioTimeSeries,
  MaintenanceCurveConfig,
  FinalMetrics,
  TaxInputs,
  MonthlyBreakdown,
  ScenarioAvailability,
  Granularity,
  PeriodMode,
  PeriodBalance,
  PeriodSnapshot,
  PeriodGroup,
  PeriodComponent,
  WaterfallStep,
  ScenarioId,
  Scenario,
  PropertyInputs,
  InputIssue,
} from '../models/types';

export function applicableSettings({ scenarios, properties }: SimulationInput) {
  const used = new Set(scenarios.flatMap(s => s.enabled && s.kind !== 'rent' ? [s.propertyId] : []));
  return {
    used, hasBuyers: used.size > 0, hasMortgage: scenarios.some(s => s.enabled && s.kind === 'mortgage'),
    hasDelay: properties.some(p => used.has(p.id) && p.moveInDelayMonths > 0),
  };
}

export function validateInput(input: SimulationInput): InputIssue | undefined {
  const { user, scenarios, properties, macro, tax, temporaryRent } = input;
  if (input.lockedTerms !== undefined && !validLocks(input.lockedTerms)) {
    return { field: 'add-scenario', message: 'Invalid locked settings.' };
  }
  const validIds = (items: { id: string }[]) => new Set(items.map(x => x.id)).size === items.length
    && items.every(({ id }) => /^[a-zA-Z0-9_-]+$/.test(id) && !(id in Object.prototype));
  if (!scenarios.length || !validIds(scenarios) || !validIds(properties)) {
    return { field: 'add-scenario', message: 'Keep at least one scenario and use unique, valid IDs.' };
  }
  for (const s of scenarios) {
    if (s.kind !== 'rent' && !properties.some(p => p.id === s.propertyId)) {
      return { scenarioId: s.id, field: `scenario-${s.id}-propertyId`, message: `${s.name}: select an existing property.` };
    }
  }
  const { used, hasBuyers, hasMortgage, hasDelay } = applicableSettings(input);
  let issue: InputIssue | undefined;
  let scope = 'common';
  let section = '';
  let scenarioId: ScenarioId | undefined;
  const fail = (key: string, message: string) => {
    issue ??= { field: `${scope}-${key}`, message: section + message, scenarioId };
  };
  const maxAmount = Number.MAX_SAFE_INTEGER;
  const amount = (key: string, label: string, value: number, min = 0, max = maxAmount, whole = false) => {
    if (Number.isFinite(value) && value >= min && value <= max && (!whole || Number.isInteger(value))) return;
    const range = max === maxAmount ? `at least ${min}` : `between ${min} and ${max}`;
    fail(key, `Enter ${label} as a ${whole ? 'whole ' : ''}number ${range}.`);
  };
  const percent = (key: string, label: string, value: number, min = 0, max = 100) => {
    if (!Number.isFinite(value) || value < min / 100 || value > max / 100) {
      fail(key, `Enter ${label} between ${min}% and ${max}%.`);
    }
  };
  amount('initialSavings', 'Savings', user.initialSavings);
  amount('monthlyNetIncome', 'Monthly Income', user.monthlyNetIncome);
  amount('horizonYears', 'Time Horizon', input.horizonYears, 3, 30, true);
  amount('maxHousingBudget', 'Monthly Budget', user.maxHousingBudget ?? 0);
  if (!issue && user.plan !== undefined) {
    const error = planError(user.plan, input.horizonYears * 12);
    if (error) fail('maxHousingBudget', error);
    else if (user.monthlyNetIncome !== user.plan.income) fail('monthlyNetIncome', 'Enter the starting net income used in the plan.');
  }
  percent('investmentReturnAnnualPreTax', 'Investment Return', macro.investmentReturnAnnualPreTax, -100);
  if (hasBuyers) percent('homeAppreciationAnnual', 'Home Appreciation', macro.homeAppreciationAnnual, -100);
  percent('taxRateInvestments', 'Investment Tax', tax.taxRateInvestments);
  percent('taxDragTurnoverPct', 'Turnover Drag', macro.taxDragTurnoverPct, 0, 2);
  if (hasBuyers) {
    percent('cpiAnnual', 'CPI Inflation', macro.cpiAnnual, -100);
    if (tax.propertyTaxMode === 'perSqm') amount('propertyTaxPerSqmYear', 'Property Tax', tax.propertyTaxPerSqmYear);
    else percent('propertyTaxPctOfPrice', 'Property Tax Rate', tax.propertyTaxPctOfPrice ?? 0);
    percent('capitalGainsTaxRate', 'Capital Gains Tax', tax.capitalGainsTaxRate);
    amount('capitalGainsExemptionAfterYears', 'Tax Exemption', tax.capitalGainsExemptionAfterYears, 0, maxAmount, true);
  }
  if (hasMortgage && tax.mortgageInterestDeductionEnabled) {
    percent('mortgageInterestDeductionRate', 'Deduction Rate', tax.mortgageInterestDeductionRate);
    amount('mortgageInterestDeductionCapYear', 'Annual Cap', tax.mortgageInterestDeductionCapYear ?? 0);
  }
  for (const p of properties) {
    if (!used.has(p.id)) continue;
    scope = `property-${p.id}`;
    section = `${p.name || 'Property'}: `;
    if (!p.name.trim()) fail('name', 'Enter a property name.');
    if (!(p.propertyPrice > 0 && p.propertyPrice <= maxAmount)) fail('propertyPrice', 'Enter a positive Price.');
    percent('buyClosingCostsPct', 'Buy Costs', p.buyClosingCostsPct, 0, 10);
    if (!(p.sizeSqm > 0 && p.sizeSqm <= maxAmount)) fail('sizeSqm', 'Enter a positive Size.');
    amount('hoaMonthly', 'HOA', p.hoaMonthly);
    amount('moveInDelayMonths', 'Move-in Delay', p.moveInDelayMonths, 0, 24, true);
    percent('sellClosingCostsPct', 'Sell Costs', p.sellClosingCostsPct, 0, 10);
    p.maintenance.points.forEach((point, i) => {
      amount(`age-${i}`, 'Maintenance Age', point.ageYears);
      percent(`rate-${i}`, 'Maintenance Rate', point.annualRate);
    });
  }
  if (hasDelay) {
    scope = 'temporary';
    section = 'Before move-in: ';
    amount('initialMonthlyRent', 'Temporary Rent', temporaryRent.initialMonthlyRent);
    percent('rentInflationAnnual', 'Rent Growth', temporaryRent.rentInflationAnnual, -100);
  }
  for (const raw of scenarios) {
    if (!raw.enabled) continue;
    const s = effectiveScenario(raw, input.lockedTerms);
    scenarioId = s.id;
    scope = `scenario-${s.id}`;
    section = `${s.name || 'Scenario'}: `;
    if (!s.name.trim()) fail('name', 'Enter a scenario name.');
    if (s.kind === 'mortgage') {
      const rate = (key: string, label: string, value: number) => {
        percent(key, label, value);
        if (value > 0 && 1 + value / 12 === 1) fail(key, `${label} is too small. Use zero or a higher rate.`);
      };
      percent('downPaymentPct', 'Down Payment', s.downPaymentPct, 10, 80);
      amount('mortgageTermYears', 'Term', s.mortgageTermYears, 1, maxAmount, true);
      rate('mortgageRateNominal', 'Interest Rate', s.mortgageRateNominal);
      amount('extraMonthlyPrincipal', 'Extra Payment', s.extraMonthlyPrincipal);
      s.lumpSumPrepayments.forEach((payment, i) => {
        amount(`month-${i}`, 'Payment Month', payment.monthIndex, 1, maxAmount, true);
        amount(`amount-${i}`, 'Prepayment', payment.amount);
      });
      amount('introductoryTermYears', 'Intro Period', s.introductoryTermYears ?? 0, 0, s.mortgageTermYears, true);
      if (s.introductoryTermYears) rate('introductoryRate', 'Intro Rate', s.introductoryRate ?? NaN);
      if (s.pmiEnabled) {
        percent('pmiRateAnnual', 'PMI Rate', s.pmiRateAnnual);
        percent('pmiCancelLtvThreshold', 'PMI Cancel LTV', s.pmiCancelLtvThreshold);
      }
      amount('ownerInsuranceYear', 'Property Insurance', s.ownerInsuranceYear);
    } else if (s.kind === 'rent') {
      amount('initialMonthlyRent', 'Rent', s.initialMonthlyRent);
      percent('rentInflationAnnual', 'Rent Growth', s.rentInflationAnnual, -100);
      amount('rentDepositMonths', 'Deposit', s.rentDepositMonths, 0, 3);
      amount('rentAgentFeeMonths', 'Agent Fee', s.rentAgentFeeMonths, 0, 2);
      percent('depositReturnRate', 'Deposit Return', s.depositReturnRate);
      amount('renterInsuranceYear', 'Renter Insurance', s.renterInsuranceYear);
    } else percent('cashDiscountPct', 'Cash Discount', s.cashDiscountPct, 0, 15);
    percent('investmentDiscipline', 'Investment Discipline', s.investmentDiscipline);
  }
  return issue;
}

// --- Helper Functions ---

function annuityPayment(loan: number, rateAnnual: number, termMonths: number): number {
  const r = rateAnnual / 12;
  if (r === 0) return loan / termMonths;
  return loan * r / -Math.expm1(-termMonths * Math.log1p(r));
}

// Subtracting interest from the payment loses the tiny first principal on long, high-rate loans.
function firstAnnuityPrincipal(balance: number, rateAnnual: number, months: number): number {
  const r = rateAnnual / 12;
  return r === 0 ? balance / months : balance * r / Math.expm1(months * Math.log1p(r));
}

// Linear (differentiated) payment: fixed principal, decreasing interest
function linearPaymentPrincipal(loan: number, termMonths: number): number {
  return loan / termMonths;
}

function maintenanceRate(ageYears: number, cfg: MaintenanceCurveConfig): number {
  // Linear interpolation
  const points = cfg.points;
  if (points.length === 0) return 0;

  // Sort points just in case
  const sorted = [...points].sort((a, b) => a.ageYears - b.ageYears);

  if (ageYears <= sorted[0].ageYears) return sorted[0].annualRate;
  if (ageYears >= sorted[sorted.length - 1].ageYears) return sorted[sorted.length - 1].annualRate;

  for (let i = 0; i < sorted.length - 1; i++) {
    const p1 = sorted[i];
    const p2 = sorted[i + 1];
    if (ageYears >= p1.ageYears && ageYears <= p2.ageYears) {
      const t = (ageYears - p1.ageYears) / (p2.ageYears - p1.ageYears);
      return p1.annualRate + t * (p2.annualRate - p1.annualRate);
    }
  }
  return 0; // Should not reach here
}

export function cents(value: number) {
  // Absorb floating-point noise at half-cent boundaries, without rounding balances.
  return Math.sign(value) * Math.round((Math.abs(value) + 1e-8) * 100);
}

export function roundMoney(value: number) {
  const amount = cents(value);
  return amount === 0 ? 0 : amount / 100;
}

function annualFactor(rate: number, month: number) {
  return (1 + rate) ** Math.floor((month - 1) / 12);
}

function cappedPrincipal(balance: number, requested: number) {
  return cents(balance - requested) <= 0 ? balance : requested;
}

export const burdenThresholds = { moderate: 30, risky: 40 } as const;

export function getAffordabilityStatus(burdenPct: number) {
  if (burdenPct < burdenThresholds.moderate) return 'safe';
  if (burdenPct < burdenThresholds.risky) return 'moderate';
  return 'risky';
}

interface OwnershipCostsOptions {
  homeValue: number;
  t: number;
  basePropertyTaxYear: number;
  baseOwnerInsuranceYear: number;
  baseHoaMonthly: number;
  maintenance: MaintenanceCurveConfig;
  cpiAnnual: number;
  moveInDelayMonths: number;
}

function calculateOwnershipCosts(opts: OwnershipCostsOptions) {
  const { homeValue, t, basePropertyTaxYear, baseOwnerInsuranceYear, baseHoaMonthly, maintenance, cpiAnnual, moveInDelayMonths } = opts;
  
  const cpiMultiplier = annualFactor(cpiAnnual, t);
  
  // Property tax and insurance start from closing
  const monthlyPropertyTax = (basePropertyTaxYear * cpiMultiplier) / 12;
  const monthlyInsurance = (baseOwnerInsuranceYear * cpiMultiplier) / 12;
  
  // HOA and maintenance start from move-in
  const isMovedIn = t > moveInDelayMonths;
  const monthlyHoa = isMovedIn ? baseHoaMonthly * cpiMultiplier : 0;
  const rate = isMovedIn ? maintenanceRate(t / 12, maintenance) : 0;
  const maintenanceCost = homeValue * rate / 12;

  return { monthlyPropertyTax, monthlyInsurance, monthlyHoa, maintenanceCost, maintenanceRate: rate };
}

function finalMetrics(scenarios: SimulationResult['scenarios'], ids: ScenarioId[], horizon: number, savings: number): FinalMetrics {
  const metrics: FinalMetrics = { finalNetWorth: {}, totalSunk: {}, loss: {}, ranking: [], crossovers: [] };
  const { ranking, finalNetWorth, crossovers } = metrics;
  for (const [index, id] of ids.entries()) {
    const series = scenarios[id];
    if (!series) continue;
    const a = series.netWorth;
    if (a[horizon] !== undefined) {
      finalNetWorth[id] = a[horizon];
      metrics.totalSunk[id] = series.sunkCosts[horizon];
      const loss = cents(savings) - cents(a[horizon]);
      if (loss > 0) metrics.loss[id] = loss / 100;
      ranking.push(id);
    }
    for (const other of ids.slice(index + 1)) {
      const b = scenarios[other]?.netWorth;
      if (!b) continue;
      let previous = 0;
      for (let t = 0; t < Math.min(a.length, b.length); t++) {
        const sign = Math.sign(cents(a[t]) - cents(b[t]));
        if (!sign) continue;
        if (previous && sign !== previous) {
          const [winner, loser] = sign > 0 ? [id, other] : [other, id];
          crossovers.push({ year: t / 12, winner, loser });
        }
        previous = sign;
      }
    }
  }
  crossovers.sort((a, b) => a.year - b.year);
  const score = (id: ScenarioId) => cents(finalNetWorth[id]!);
  ranking.sort((a, b) => score(b) - score(a));
  if (ranking.length >= 2) {
    const [leader, second] = ranking;
    const margin = (score(leader) - score(second)) / 100;
    const tiedWith = (other: ScenarioId) => ranking.filter(id => score(id) === score(other));
    metrics.comparison = margin === 0
      ? { kind: 'tie', leaders: tiedWith(leader) }
      : { kind: 'leader', leader, runnersUp: tiedWith(second), margin };
  }
  return metrics;
}

function calculateEquity(
  homeValue: number,
  mortgageBalance: number,
  purchasePrice: number,
  yearsElapsed: number,
  tax: TaxInputs,
  sellClosingCostsPct: number
): { equity: number; capitalGainsTax: number; sellClosingCosts: number } {
  // Gross proceeds after selling costs
  const sellClosingCosts = homeValue * sellClosingCostsPct;
  const grossProceeds = homeValue - sellClosingCosts;
  
  // Capital Gains Tax Calculation
  let capitalGainsTax = 0;
  if (homeValue > 0 && yearsElapsed < tax.capitalGainsExemptionAfterYears) {
    const taxableGain = Math.max(0, grossProceeds - purchasePrice);
    capitalGainsTax = taxableGain * tax.capitalGainsTaxRate;
  }
  
  return {
    equity: grossProceeds - mortgageBalance - capitalGainsTax,
    capitalGainsTax,
    sellClosingCosts
  };
}

function createEmptyBreakdown(): MonthlyBreakdown {
  return {
    mortgageRate: 0,
    maintenanceRate: 0,
    investmentDiscipline: 0,
    surplus: 0,
    portfolioRounding: 0,
    mortgagePayment: 0,
    principalPaid: 0,
    interestPaid: 0,
    extraPrincipal: 0,
    pmiPaid: 0,
    rentPaid: 0,
    propertyTax: 0,
    insurance: 0,
    hoa: 0,
    maintenanceCost: 0,
    deductibleInterest: 0,
    interestDeduction: 0,
    portfolioStart: 0,
    investmentGain: 0,
    contribution: 0,
    homeValueStart: 0,
    homeAppreciation: 0,
    capitalGainsTax: 0,
    sellClosingCosts: 0,
    buyClosingCosts: 0,
    downPayment: 0,
    depositPaid: 0,
    agentFee: 0,
  };
}

function prepareLoan(mortgage: Extract<Scenario, { kind: 'mortgage' }>, loan: number) {
  const term = mortgage.mortgageTermYears * 12;
  const introMonths = mortgage.introductoryRate === undefined ? 0 : (mortgage.introductoryTermYears ?? 0) * 12;
  const initialRate = introMonths ? mortgage.introductoryRate! : mortgage.mortgageRateNominal;
  const linear = mortgage.paymentType === 'linear';
  const fixedPrincipal = linearPaymentPrincipal(loan, term);
  const initialPayment = linear ? fixedPrincipal + loan * initialRate / 12 : annuityPayment(loan, initialRate, term);
  const pmi = (balance: number, value: number) => mortgage.pmiEnabled && cents(balance) > cents(value * mortgage.pmiCancelLtvThreshold)
    ? balance * mortgage.pmiRateAnnual / 12 : 0;
  const extras = new Map<number, number>();
  for (const { monthIndex, amount } of mortgage.lumpSumPrepayments) {
    extras.set(monthIndex, (extras.get(monthIndex) ?? 0) + amount);
  }
  return { mortgage, term, introMonths, initialRate, linear, fixedPrincipal, initialPayment, pmi, extras };
}

function prepare(scenario: Scenario, property: PropertyInputs | undefined, input: SimulationInput) {
  const { tax, macro, user } = input;
  const b = createEmptyBreakdown();
  b.portfolioStart = user.initialSavings;
  b.investmentDiscipline = scenario.investmentDiscipline;
  let balance = 0, deposit = 0, propertyTaxYear = 0;
  let base: number;
  let loan: ReturnType<typeof prepareLoan> | undefined;
  if (scenario.kind === 'rent') {
    b.depositPaid = scenario.initialMonthlyRent * scenario.rentDepositMonths;
    b.agentFee = scenario.initialMonthlyRent * scenario.rentAgentFeeMonths;
    deposit = b.depositPaid * scenario.depositReturnRate;
    base = scenario.initialMonthlyRent + scenario.renterInsuranceYear / 12;
  } else {
    if (!property) throw new Error('Missing property for purchase');
    const price = property.propertyPrice;
    b.homeValueStart = price;
    const paidPrice = scenario.kind === 'cash' ? price * (1 - scenario.cashDiscountPct) : price;
    b.buyClosingCosts = paidPrice * property.buyClosingCostsPct;
    b.downPayment = scenario.kind === 'mortgage' ? price * scenario.downPaymentPct : paidPrice;
    propertyTaxYear = tax.propertyTaxMode === 'perSqm'
      ? tax.propertyTaxPerSqmYear * property.sizeSqm : (tax.propertyTaxPctOfPrice ?? 0) * price;
    base = propertyTaxYear / 12 + property.hoaMonthly + price * maintenanceRate(0, property.maintenance) / 12;
    if (scenario.kind === 'mortgage') {
      balance = price - b.downPayment;
      loan = prepareLoan(scenario, balance);
      base += scenario.ownerInsuranceYear / 12 + loan.initialPayment + loan.pmi(balance, price + price * macro.homeAppreciationAnnual / 12);
    }
  }
  const required = b.downPayment + b.buyClosingCosts + b.depositPaid + b.agentFee;
  return { scenario, property, b, required, balance, deposit, propertyTaxYear, base, loan };
}

export function runSimulation(input: SimulationInput): SimulationResult {
  const { user, macro, tax, temporaryRent } = input;
  const N = input.horizonYears * 12;
  const effectiveInvestmentRate = macro.investmentReturnAnnualPreTax * (1 - tax.taxRateInvestments) - macro.taxDragTurnoverPct;
  const scenarioList: SimulationResult['scenarioList'] = [];
  const properties = new Map(input.properties.map(p => [p.id, p]));
  const scenarios: SimulationResult['scenarios'] = {};
  const housingBurden: SimulationResult['housingBurden'] = {};
  const availability: SimulationResult['availability'] = {};
  const funded: ReturnType<typeof prepare>[] = [];
  let automaticBudget = 0;
  for (const raw of input.scenarios) {
    const scenario = effectiveScenario(raw, input.lockedTerms);
    const { id } = scenario;
    if (!scenario.enabled) {
      availability[id] = { status: 'disabled' };
      continue;
    }
    scenarioList.push({ id, kind: scenario.kind, name: scenario.name });
    const property = scenario.kind === 'rent' ? undefined : properties.get(scenario.propertyId);
    const start = prepare(scenario, property, input);
    const { b, balance, deposit, required } = start;
    const missing = roundMoney(required - user.initialSavings);
    if (missing > 0) {
      availability[id] = { status: 'insufficient', required: roundMoney(required), missing };
      continue;
    }
    const portfolio = Math.max(0, user.initialSavings - required);
    const sale = calculateEquity(b.homeValueStart, balance, b.downPayment + balance, 0, tax, property?.sellClosingCostsPct ?? 0);
    b.capitalGainsTax = sale.capitalGainsTax;
    b.sellClosingCosts = sale.sellClosingCosts;
    scenarios[id] = {
      cashFlow: [0], investContribution: [0], portfolioValue: [portfolio], depositAsset: [deposit],
      homeValue: [b.homeValueStart], mortgageBalance: [balance], equity: [sale.equity],
      netWorth: [portfolio + sale.equity + deposit], sunkCosts: [b.buyClosingCosts + b.agentFee], breakdown: [b],
    };
    automaticBudget = Math.max(automaticBudget, start.base);
    funded.push(start);
  }
  // The same calendar funds all offers, including a scenario that stops early.
  const plan = user.plan ?? staticPlan(user.monthlyNetIncome, user.maxHousingBudget ?? automaticBudget);
  const schedule = makeSchedule(plan, N);
  const requestedBudget = plan.mode === 1 ? schedule.income[1] * schedule.amount[1] / 100
    : plan.mode === 2 ? schedule.budget[1] : schedule.amount[1];
  const budgetBase = schedule.budget[1];

  function simulate(start: ReturnType<typeof prepare>, s: ScenarioTimeSeries): ScenarioAvailability {
    const { scenario, property, propertyTaxYear, loan } = start;
    let scheduled = loan?.fixedPrincipal ?? 0;
    let yearlyInterest = 0;
    const basis = s.breakdown[0].downPayment + s.mortgageBalance[0];
    for (let t = 1; t <= N; t++) {
      const b = createEmptyBreakdown();
      b.homeValueStart = s.homeValue[t - 1];
      if (property) b.homeAppreciation = b.homeValueStart * macro.homeAppreciationAnnual / 12;
      const homeValue = b.homeValueStart + b.homeAppreciation;
      const balance = s.mortgageBalance[t - 1];
      if (loan && balance > 0) {
        const { mortgage, introMonths, initialRate, linear, term, extras, pmi } = loan;
        const rate = t <= introMonths ? initialRate : mortgage.mortgageRateNominal;
        b.mortgageRate = rate;
        if (!linear && (t === 1 || t === introMonths + 1)) {
          scheduled = firstAnnuityPrincipal(balance, rate, term - t + 1);
        }
        b.interestPaid = balance * rate / 12;
        b.principalPaid = t === term ? balance : cappedPrincipal(balance, scheduled);
        b.extraPrincipal = cappedPrincipal(balance - b.principalPaid, mortgage.extraMonthlyPrincipal + (extras.get(t) ?? 0));
        b.mortgagePayment = b.principalPaid + b.interestPaid;
        // The fall in interest becomes additional principal at the next fixed payment.
        if (!linear) scheduled += (b.principalPaid + b.extraPrincipal) * rate / 12;
        b.pmiPaid = pmi(balance, homeValue);
      }
      if (scenario.kind === 'rent') {
        b.rentPaid = scenario.initialMonthlyRent * annualFactor(scenario.rentInflationAnnual, t);
        b.insurance = scenario.renterInsuranceYear / 12;
      } else if (property) {
        const { moveInDelayMonths, maintenance } = property;
        if (t <= moveInDelayMonths) {
          b.rentPaid = temporaryRent.initialMonthlyRent * annualFactor(temporaryRent.rentInflationAnnual, t);
        }
        const costs = calculateOwnershipCosts({
          homeValue, t, basePropertyTaxYear: propertyTaxYear,
          baseOwnerInsuranceYear: loan?.mortgage.ownerInsuranceYear ?? 0,
          baseHoaMonthly: property.hoaMonthly, maintenance, cpiAnnual: macro.cpiAnnual, moveInDelayMonths,
        });
        b.propertyTax = costs.monthlyPropertyTax;
        b.insurance = costs.monthlyInsurance;
        b.hoa = costs.monthlyHoa;
        b.maintenanceCost = costs.maintenanceCost;
        b.maintenanceRate = costs.maintenanceRate;
      }

      const expenses = b.pmiPaid + b.rentPaid + b.propertyTax + b.insurance + b.hoa + b.maintenanceCost;
      const due = b.mortgagePayment + b.extraPrincipal + expenses;
      b.surplus = schedule.budget[t] - due;
      b.investmentDiscipline = scenario.investmentDiscipline;
      b.contribution = b.surplus < 0 ? b.surplus : b.surplus * b.investmentDiscipline;
      b.portfolioStart = s.portfolioValue[t - 1];
      b.investmentGain = b.portfolioStart * effectiveInvestmentRate / 12;
      const remaining = b.portfolioStart + b.investmentGain + b.contribution;
      const missing = roundMoney(-remaining);
      if (missing > 0) return { status: 'shortfall', month: t, required: roundMoney(due + schedule.short[t]), missing };

      // A year-end refund is credited only after the payment is covered.
      yearlyInterest += b.interestPaid;
      if (loan && tax.mortgageInterestDeductionEnabled && t % 12 === 0) {
        b.deductibleInterest = Math.min(yearlyInterest, tax.mortgageInterestDeductionCapYear || Infinity);
        b.interestDeduction = b.deductibleInterest * tax.mortgageInterestDeductionRate;
        yearlyInterest = 0;
      }
      b.portfolioRounding = Math.max(0, -remaining);
      const portfolio = Math.max(0, remaining) + b.interestDeduction;
      const newBalance = balance - b.principalPaid - b.extraPrincipal;
      const sale = calculateEquity(homeValue, newBalance, basis, t / 12, tax, property?.sellClosingCostsPct ?? 0);
      b.capitalGainsTax = sale.capitalGainsTax;
      b.sellClosingCosts = sale.sellClosingCosts;
      s.cashFlow.push(due);
      s.investContribution.push(b.contribution);
      s.portfolioValue.push(portfolio);
      s.homeValue.push(homeValue);
      s.mortgageBalance.push(newBalance);
      s.depositAsset.push(s.depositAsset[0]);
      s.equity.push(sale.equity);
      s.netWorth.push(sale.equity + portfolio + s.depositAsset[t]);
      s.sunkCosts.push(s.sunkCosts[t - 1] + b.interestPaid + expenses);
      s.breakdown.push(b);
    }
    return { status: 'complete' };
  }

  let historyLength = 0;
  for (const start of funded) {
    const { id } = start.scenario;
    const s = scenarios[id]!;
    availability[id] = simulate(start, s);
    historyLength = Math.max(historyLength, s.netWorth.length);
    if (schedule.income[1] > 0 && s.cashFlow[1] !== undefined) {
      housingBurden[id] = s.cashFlow[1] / schedule.income[1] * 100;
    }
  }
  return {
    horizonMonths: N, historyLength, availability, housingBurden, schedule,
    requestedBudget, budgetBase, incomeLimited: schedule.capped[1], effectiveInvestmentRate,
    scenarioList, scenarios, metrics: finalMetrics(scenarios, funded.map(s => s.scenario.id), N, user.initialSavings),
  };
}

function balanceAt(s: ScenarioTimeSeries, t: number): PeriodBalance {
  const { sellClosingCosts, capitalGainsTax } = s.breakdown[t];
  return {
    netWorth: s.netWorth[t], equity: s.equity[t], portfolioValue: s.portfolioValue[t],
    homeValue: s.homeValue[t], mortgageBalance: s.mortgageBalance[t], depositAsset: s.depositAsset[t],
    sunkCosts: s.sunkCosts[t], sellClosingCosts, capitalGainsTax,
  };
}

export function periodSnapshot(
  s: ScenarioTimeSeries, horizonMonths: number, monthEnd: number, granularity: Granularity, mode: PeriodMode = 'period',
): PeriodSnapshot | undefined {
  if (s.netWorth[monthEnd] === undefined) return;
  const step = granularity === 'yearly' ? 12 : 1;
  const period = Math.ceil(monthEnd / step);
  const opening = mode === 'cumulative' || !monthEnd ? 0 : (period - 1) * step;
  const monthStart = monthEnd ? opening + 1 : 0;
  const months = monthEnd - opening;
  const label = !monthEnd ? 'Start' : months === 1 ? `Month ${monthEnd}`
    : months === 12 && mode === 'period' ? `Year ${period}` : `Months ${monthStart}–${monthEnd}`;
  const start = balanceAt(s, opening);
  const end = balanceAt(s, monthEnd);
  const changes = {
    investmentGain: 0, contribution: 0, interestDeduction: 0, portfolioRounding: 0,
    homeAppreciation: end.homeValue - start.homeValue,
    debtReduction: start.mortgageBalance - end.mortgageBalance,
    sellingCostImpact: start.sellClosingCosts - end.sellClosingCosts,
    saleTaxImpact: start.capitalGainsTax - end.capitalGainsTax,
    depositChange: end.depositAsset - start.depositAsset,
  };
  const running = { interestPaid: 0, pmiPaid: 0, rentPaid: 0, propertyTax: 0, insurance: 0, hoa: 0, maintenanceCost: 0 };
  const payments = { principalPaid: 0, extraPrincipal: 0, ...running };
  const costs = Object.keys(running) as (keyof typeof running)[];
  let cashFlow = 0;
  for (let t = opening + 1; t <= monthEnd; t++) {
    const b = s.breakdown[t];
    cashFlow += s.cashFlow[t];
    changes.investmentGain += b.investmentGain;
    changes.contribution += b.contribution;
    changes.interestDeduction += b.interestDeduction;
    changes.portfolioRounding += b.portfolioRounding;
    payments.principalPaid -= b.principalPaid;
    payments.extraPrincipal -= b.extraPrincipal;
    for (const key of costs) running[key] += b[key];
  }
  for (const key of costs) payments[key] = 0 - running[key];
  const { buyClosingCosts, agentFee } = s.breakdown[monthEnd];
  const sunk = { buyClosingCosts, agentFee, ...running };
  const legacyDepositReturn = monthEnd === horizonMonths ? end.depositAsset : 0;
  // Historical mixed measure only. Neither cash payments nor changes in wealth include a second refund.
  const netCashFlow = changes.investmentGain + changes.homeAppreciation - payments.principalPaid + legacyDepositReturn
    - running.interestPaid - running.rentPaid - running.propertyTax - running.insurance - running.hoa - running.maintenanceCost;
  return {
    period, label, monthStart, monthEnd, months, start, end, changes, payments, sunk,
    periodSunk: monthEnd ? end.sunkCosts - start.sunkCosts : end.sunkCosts,
    deltaNetWorth: end.netWorth - start.netWorth, cashFlow, housingOutflow: 0 - cashFlow, legacyDepositReturn, netCashFlow,
  };
}

export function aggregatePeriodSnapshots(
  series: ScenarioTimeSeries | undefined, horizonMonths: number, granularity: Granularity, mode: PeriodMode = 'period',
): PeriodSnapshot[] {
  if (!series) return [];
  const last = series.netWorth.length - 1;
  const step = granularity === 'yearly' ? 12 : 1;
  const periods: PeriodSnapshot[] = [];
  for (let t = 0; t < last; t += step) {
    periods.push(periodSnapshot(series, horizonMonths, Math.min(t + step, last), granularity, mode)!);
  }
  return periods;
}

export function waterfallSteps(p: PeriodSnapshot, group: PeriodGroup, mode: PeriodMode): WaterfallStep[] {
  const balances = group === 'changes' && mode === 'cumulative';
  let from = balances ? p.start.netWorth : 0;
  const steps: WaterfallStep[] = [];
  if (balances) steps.push({ key: 'startNetWorth', from: 0, to: from, value: from });
  for (const [key, value] of Object.entries(p[group]) as [PeriodComponent, number][]) {
    if (!value) continue;
    steps.push({ key, from, to: from + value, value });
    from += value;
  }
  const key = group === 'payments' ? 'housingOutflow' : balances ? 'endNetWorth' : 'deltaNetWorth';
  const value = key === 'endNetWorth' ? p.end.netWorth : p[key];
  steps.push({ key, from: 0, to: value, value });
  return steps;
}
