export type ScenarioId = string;
export type PropertyId = string;
export type ScenarioKind = 'mortgage' | 'rent' | 'cash';
export interface ScenarioInfo {
  id: ScenarioId;
  kind: ScenarioKind;
  name: string;
}

export type Scenario = ScenarioInfo & { enabled: boolean; investmentDiscipline: number } & (
  | ({ kind: 'mortgage'; propertyId: PropertyId } & MortgageInputs)
  | ({ kind: 'rent' } & RentInputs)
  | { kind: 'cash'; propertyId: PropertyId; cashDiscountPct: number }
);

export interface InputIssue {
  field: string;
  message: string;
  scenarioId?: ScenarioId;
}

export interface PlanEvent {
  field: 'income' | 'amount';
  name?: string;
  start: number;
  until?: number;
  step?: 1 | 12;
  kind: 'rate' | 'delta' | 'offset';
  direction: 'up' | 'down' | 'set';
  unit: 'cash' | 'percent';
  value: number; // Signed adjustment or absolute replacement. Share changes use percentage points.
}

export interface FinancialPlan {
  mode: 0 | 1 | 2; // Fixed, share of net income, income minus living expenses
  income: number;
  amounts: [number, number, number];
  events: PlanEvent[];
  stored: PlanEvent[][]; // Inactive budget methods keep their own amount rules.
  clock: 'years' | 'months';
}

export interface BudgetSchedule {
  income: number[];
  amount: number[];
  budget: number[]; // Signed, includes uncovered living expenses
  limit: number[];
  short: number[];
  outside: number[];
  living: number[];
  capped: boolean[];
}

export interface UserProfile {
  plan?: FinancialPlan;
  monthlyNetIncome: number;
  initialSavings: number;
  maxHousingBudget?: number; // Absent means Auto; zero is a fixed allowance.
}

export interface PropertyInputs {
  id: PropertyId;
  name: string;
  maintenance: MaintenanceCurveConfig;
  propertyPrice: number; // Market value before any cash discount
  locationLabel?: string;
  sizeSqm: number;
  hoaMonthly: number;
  buyClosingCostsPct: number;    // 0.0–0.1
  sellClosingCostsPct: number;   // 0.0–0.1
  moveInDelayMonths: number;     // months between closing and move-in (0-24)
}

export interface MortgageInputs {
  mortgageRateNominal: number;
  mortgageTermYears: number;
  downPaymentPct: number;        // 0.1–0.8
  introductoryRate?: number;
  introductoryTermYears?: number;
  extraMonthlyPrincipal: number;
  lumpSumPrepayments: { monthIndex: number; amount: number }[];
  ownerInsuranceYear: number;    // annual property insurance (required by bank)
  // Payment type
  paymentType: 'annuity' | 'linear';
  // PMI (Private Mortgage Insurance) - for US/other markets
  pmiEnabled: boolean;
  pmiRateAnnual: number;
  pmiCancelLtvThreshold: number;
}

export interface RentInputs {
  renterInsuranceYear: number;
  initialMonthlyRent: number;
  rentInflationAnnual: number;
  rentDepositMonths: number;   // 0–3
  rentAgentFeeMonths: number;  // 0–2
  depositReturnRate: number;   // Recoverable share, recognized at closing
}

export interface MacroInputs {
  cpiAnnual: number;
  homeAppreciationAnnual: number;
  investmentReturnAnnualPreTax: number;
  taxDragTurnoverPct: number;
}

export interface TaxInputs {
  countryCode: 'PL' | 'OTHER';
  taxRateInvestments: number;
  capitalGainsTaxRate: number;
  capitalGainsExemptionAfterYears: number;
  propertyTaxMode: 'perSqm' | 'pctOfPrice';
  propertyTaxPerSqmYear: number;
  propertyTaxPctOfPrice?: number;
  // Mortgage interest deduction (tax benefit)
  mortgageInterestDeductionEnabled: boolean;
  mortgageInterestDeductionRate: number;
  mortgageInterestDeductionCapYear?: number;
}

export interface MaintenanceCurveConfig {
  points: { ageYears: number; annualRate: number }[];
}

export type LockedTerms = Partial<Pick<MortgageInputs,
  'mortgageRateNominal' | 'mortgageTermYears' | 'downPaymentPct' | 'paymentType' | 'extraMonthlyPrincipal'>
  & Pick<RentInputs, 'rentInflationAnnual'> & { investmentDiscipline: number }>;

export interface SimulationInput {
  lockedTerms?: LockedTerms;
  user: UserProfile;
  properties: PropertyInputs[];
  scenarios: Scenario[];
  temporaryRent: Pick<RentInputs, 'initialMonthlyRent' | 'rentInflationAnnual'>;
  macro: MacroInputs;
  tax: TaxInputs;
  horizonYears: number;
}

/** Schema inside the browser envelope. The storage key itself stays stable across app versions. */
export const INPUT_SCHEMA_VERSION = 3;

export interface StoredInputEnvelope {
  version: number;
  input: SimulationInput;
}

export interface LegacyInput {
  user: UserProfile & {
    investmentDisciplineRent: number;
    investmentDisciplineMortgage?: number;
    investmentDisciplineCash?: number;
  };
  property: Omit<PropertyInputs, 'id' | 'name' | 'maintenance'> & {
    propertyTaxPerSqmYear: number;
    cashDiscountPct: number;
    renterInsuranceYear: number;
  };
  mortgage: MortgageInputs & { enabled: boolean };
  rent: Omit<RentInputs, 'renterInsuranceYear'> & { enabled: boolean };
  macro: MacroInputs;
  tax: Omit<TaxInputs, 'propertyTaxPerSqmYear'>;
  maintenance: MaintenanceCurveConfig;
  horizonYears: number;
}

// Detailed monthly breakdown for transparency
export interface MonthlyBreakdown {
  mortgageRate: number;
  maintenanceRate: number;
  investmentDiscipline: number;
  surplus: number;
  portfolioRounding: number;
  // Cash flow components (what you pay this month)
  mortgagePayment: number;      // PMT (principal + interest)
  principalPaid: number;        // portion going to principal
  interestPaid: number;         // portion going to interest
  extraPrincipal: number;       // extra principal payments
  pmiPaid: number;              // PMI payment (if applicable)
  rentPaid: number;             // rent payment
  propertyTax: number;          // monthly property tax
  insurance: number;            // monthly insurance (owner or renter)
  hoa: number;                  // monthly HOA/maintenance fee
  maintenanceCost: number;      // monthly maintenance/repairs
  deductibleInterest: number;   // annual interest after the cap, recorded at year-end
  interestDeduction: number;    // tax deduction from mortgage interest

  // Portfolio components
  portfolioStart: number;       // portfolio value at start of month
  investmentGain: number;       // investment return this month
  contribution: number;         // amount added/withdrawn from portfolio

  // Property components
  homeValueStart: number;       // home value at start of month
  homeAppreciation: number;     // home value increase this month

  // Tax components (realized when selling)
  capitalGainsTax: number;      // capital gains tax if sold this month
  sellClosingCosts: number;     // selling costs if sold this month

  // Upfront costs (only t=0)
  buyClosingCosts: number;      // purchase closing costs
  downPayment: number;          // down payment
  depositPaid: number;          // rent deposit
  agentFee: number;             // rent agent fee
}

export interface ScenarioTimeSeries {
  cashFlow: number[];           // Housing payments, positive outflows
  investContribution: number[]; // Negative for withdrawals
  portfolioValue: number[];
  homeValue: number[];
  mortgageBalance: number[];
  equity: number[];
  depositAsset: number[];       // Recoverable deposit, unavailable for monthly payments
  netWorth: number[];           // Equity + portfolio + deposit asset
  sunkCosts: number[];          // Cumulative non-recoverable costs
  
  // Detailed breakdown per month for transparency
  breakdown: MonthlyBreakdown[];
}

export interface CrossoverPoint {
  year: number;
  winner: ScenarioId;
  loser: ScenarioId;
}

export type ScenarioAvailability =
  | { status: 'disabled' }
  | { status: 'insufficient'; required: number; missing: number }
  | { status: 'shortfall'; month: number; required: number; missing: number }
  | { status: 'complete' };

export type Comparison =
  | { kind: 'tie'; leaders: ScenarioId[] }
  | { kind: 'leader'; leader: ScenarioId; runnersUp: ScenarioId[]; margin: number };

export interface FinalMetrics {
  finalNetWorth: Partial<Record<ScenarioId, number>>;
  totalSunk: Partial<Record<ScenarioId, number>>;
  loss: Partial<Record<ScenarioId, number>>;
  ranking: ScenarioId[];
  comparison?: Comparison;
  crossovers: CrossoverPoint[];
}

export interface SimulationResult {
  schedule: BudgetSchedule;
  horizonMonths: number;
  historyLength: number;
  availability: Record<ScenarioId, ScenarioAvailability>;
  housingBurden: Partial<Record<ScenarioId, number>>;
  requestedBudget: number;
  budgetBase: number;
  incomeLimited: boolean;
  effectiveInvestmentRate: number;
  scenarioList: ScenarioInfo[]; // Included scenarios in input order, even if they could not start.
  scenarios: Partial<Record<ScenarioId, ScenarioTimeSeries>>;
  metrics: FinalMetrics;
}

export type Granularity = 'yearly' | 'monthly';
export type PeriodMode = 'period' | 'cumulative';

export interface PeriodBalance {
  netWorth: number;
  portfolioValue: number;
  equity: number;
  depositAsset: number;
  homeValue: number;
  mortgageBalance: number;
  sellClosingCosts: number;
  capitalGainsTax: number;
  sunkCosts: number;
}

type RunningCosts = Pick<MonthlyBreakdown,
  'interestPaid' | 'pmiPaid' | 'rentPaid' | 'propertyTax' | 'insurance' | 'hoa' | 'maintenanceCost'>;

export interface PeriodSnapshot {
  period: number;
  label: string;
  monthStart: number;
  monthEnd: number;
  months: number;
  start: PeriodBalance;
  end: PeriodBalance;
  changes: {
    investmentGain: number;
    contribution: number;
    interestDeduction: number;
    portfolioRounding: number;
    homeAppreciation: number;
    debtReduction: number;
    sellingCostImpact: number;
    saleTaxImpact: number;
    depositChange: number;
  };
  payments: RunningCosts & Pick<MonthlyBreakdown, 'principalPaid' | 'extraPrincipal'>; // Signed outflows
  sunk: RunningCosts & Pick<MonthlyBreakdown, 'buyClosingCosts' | 'agentFee'>;
  periodSunk: number;
  deltaNetWorth: number;
  cashFlow: number;
  housingOutflow: number;
  legacyDepositReturn: number;
  netCashFlow: number; // Historical mixed metric, not spendable cash
}

export type PeriodComponent = keyof PeriodSnapshot['changes'] | keyof PeriodSnapshot['payments'];
export type PeriodItem = PeriodComponent | 'startNetWorth' | 'endNetWorth' | 'deltaNetWorth' | 'housingOutflow';
export type PeriodGroup = 'changes' | 'payments';
export interface WaterfallStep {
  key: PeriodItem;
  value: number;
  from: number;
  to: number;
}
