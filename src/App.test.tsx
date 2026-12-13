import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import * as engine from './logic/engine';
import { createTestInput } from './logic/testInput';
import { ComparisonBreakdown } from './components/ComparisonBreakdown';
import { Hero } from './components/Hero';
import { ScenarioDeepDive } from './components/ScenarioDeepDive';
import { formatMoney } from './utils/helpers';
import { migrateInput } from './config/migrateInput';

// jsdom has no layout. Keep the real chart, bars and event handlers.
vi.mock('recharts', async importOriginal => {
  const charts = await importOriginal<typeof import('recharts')>();
  return {
    ...charts,
    ResponsiveContainer: ({ children }: { children: ReactNode }) =>
      <charts.ResponsiveContainer width={700} height={280}>{children}</charts.ResponsiveContainer>,
  };
});

let root: Root;
let container: HTMLDivElement;

// jsdom does not implement modal focus or top-layer behavior.
Object.assign(HTMLDialogElement.prototype, {
  showModal(this: HTMLDialogElement) { this.open = true; },
  close(this: HTMLDialogElement) { this.open = false; },
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<App initialInput={migrateInput(createTestInput())} />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function field(label: string) {
  const element = [...container.querySelectorAll('label')].find(el => el.textContent === label);
  const input = element?.control;
  if (!(input instanceof HTMLInputElement)) throw new Error(`Missing input: ${label}`);
  return input;
}

function edit(label: string | HTMLInputElement, value: string) {
  const input = typeof label === 'string' ? field(label) : label;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function click(element: Element) {
  act(() => { element.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
}

async function clickAndLoadDetails(element: Element) {
  click(element);
  await act(() => vi.dynamicImportSettled());
}

function resetDemo() {
  click(byText('button', 'Reset'));
  click(byText('button', 'Reset demo data'));
}

function byText(tag: string, text: string) {
  return [...document.querySelectorAll(tag)].find(el => el.textContent?.trim() === text)!;
}

function inspectStep(label: string) {
  click(byText('[aria-label$=" waterfall"] button div', label));
  return document.querySelector<HTMLTableElement>(`table[aria-label="${label} by month"]`)!;
}

function settle() {
  act(() => vi.advanceTimersByTime(300));
}

it('resets to a neutral pair, adds, renames and moves independent loans, then removes the selected offer', async () => {
  resetDemo();
  settle();
  const headers = () => [...container.querySelector('table')!.querySelectorAll('thead th')].map(th => th.textContent).slice(1);
  expect(headers()).toEqual(['Mortgage', 'Rent']);
  expect(container.querySelectorAll('.recharts-legend-item-text')).toHaveLength(4);
  expect(byText('button', 'Save')).toBeUndefined();
  click(byText('button', 'Add Cash'));
  click(byText('button', 'Duplicate'));
  settle();
  const copy = container.querySelectorAll<HTMLInputElement>('[id$="-mortgageRateNominal"]')[1];
  const original = field('Interest Rate').value;
  const scope = copy.closest('section')!;
  edit(copy, '4.5');
  edit(scope.querySelector<HTMLInputElement>('[id$="-name"]')!, 'Bank B');
  expect(field('Interest Rate').value).toBe(original);
  expect(byText('button', 'Export CSV').hasAttribute('disabled')).toBe(true);
  click(scope.querySelector('[aria-label="Move up"]')!);
  settle();
  expect(headers()).toEqual(['Bank B', 'Mortgage', 'Rent', 'Cash']);
  await clickAndLoadDetails(byText('th', 'Bank B'));
  expect(document.querySelector('dialog')?.textContent).toContain('Mortgage Rate4.5%');
  click(scope.querySelector('[aria-label="Remove scenario"]')!);
  settle();
  expect(headers()).toEqual(['Mortgage', 'Rent', 'Cash']);
  expect(document.querySelector('dialog')).toBeNull();
});

it('shares a property until explicitly copied and keeps a loan’s extra payments independent', () => {
  const first = byText('h3', 'Mortgage').closest('section')!;
  click([...first.querySelectorAll('button')].find(b => b.textContent === 'More')!);
  click(byText('button', 'Add prepayment'));
  edit(field('Prepayment'), '350');
  click(byText('button', 'Duplicate'));
  const other = container.querySelectorAll('[id$="-mortgageRateNominal"]')[1].closest('section')!;
  click([...other.querySelectorAll('button')].find(b => b.textContent === 'More')!);
  edit(other.querySelector<HTMLInputElement>('[id$="-amount-0"]')!, '650');
  expect(field('Prepayment').value).toBe('350');
  expect(container.querySelectorAll('[id$="-propertyPrice"]')).toHaveLength(1);
  click([...other.querySelectorAll('button')].find(b => b.textContent === 'Copy property')!);
  const prices = container.querySelectorAll<HTMLInputElement>('[id$="-propertyPrice"]');
  expect(prices).toHaveLength(2);
  edit(prices[1], '123000');
  expect(prices[0].value).not.toBe('123000');
  expect(container.querySelector('[aria-label="Remove property"]:not(:disabled)')).toBeNull();
  const selector = other.querySelector<HTMLSelectElement>('select[id$="-propertyId"]')!;
  act(() => { selector.selectedIndex = 0; selector.dispatchEvent(new Event('change', { bubbles: true })); });
  click(container.querySelector('[aria-label="Remove property"]:not(:disabled)')!);
  settle();
  expect(selector.options.length).toBe(1);
  expect(container.querySelector('[role="alert"]')).toBeNull();
});

it('shows only relevant fields for leases, distinguishes identical names and keeps chart identity on reorder', () => {
  resetDemo();
  click(container.querySelector('[aria-label="Remove scenario"]')!);
  settle();
  expect(container.querySelector('[id$="-propertyPrice"]')).toBeNull();
  expect(container.textContent).not.toContain('Home Appreciation');
  expect(container.textContent).toContain('No comparison is possible');
  click(byText('button', 'Add Rent'));
  const other = container.querySelectorAll<HTMLInputElement>('[id^="scenario-"][id$="-name"]')[1];
  edit(other, 'Rent');
  settle();
  const legend = () => [...container.querySelectorAll<HTMLElement>('.recharts-legend-item-text')].slice(0, 2)
    .map(el => ({ title: el.textContent, color: el.style.color }));
  const original = legend();
  expect(original[0].title).not.toBe(original[1].title);
  expect(original[0].color).not.toBe(original[1].color);
  click(other.closest('section')!.querySelector('[aria-label="Move up"]')!);
  settle();
  expect(legend()).toEqual(original.reverse());
  expect(container.textContent).toContain('Tie for highest net worth');
  edit(other, 'New lease');
  settle();
  expect(legend().map(item => item.title)).toEqual(['New lease', 'Rent']);
  edit(other, 'City');
  settle();
  expect(legend().map(item => item.title)).toEqual(['City', 'Rent']);
});

it('links each insufficient purchase to its own price and a monthly shortfall to the budget', () => {
  resetDemo();
  click(byText('button', 'Add Cash'));
  const cash = byText('h3', 'Cash').closest('section')!;
  click([...cash.querySelectorAll('button')].find(b => b.textContent === 'Copy property')!);
  edit('Monthly Budget', '0');
  edit('Savings', '30000');
  settle();
  const prices = container.querySelectorAll('[id$="-propertyPrice"]');
  click([...cash.querySelectorAll('button')].find(b => b.textContent === 'Review price')!);
  expect(document.activeElement).toBe(prices[1]);
  click(byText('button', 'Review budget'));
  expect(document.activeElement).toBe(field('Monthly Budget'));
  click(byText('button', 'Review savings'));
  expect(document.activeElement).toBe(field('Savings'));
});

it('does not keep results or actions from an earlier comparison when all offers are disabled', () => {
  resetDemo();
  settle();
  for (const box of container.querySelectorAll('[aria-label^="Enable "]')) click(box);
  settle();
  expect(container.textContent).toContain('No strategy can start');
  expect(container.textContent).not.toMatch(/Wins!|Timeline Analysis|Export CSV|NaN|Infinity/);
  expect(container.querySelector('.recharts-legend-item-text')).toBeNull();
  click(container.querySelector('[aria-label="Enable Rent"]')!);
  settle();
  expect(container.textContent).toContain('Only Rent reaches');
  expect(container.querySelectorAll('.recharts-legend-item-text')).toHaveLength(2);
});

it('locks the applied automatic budget and only recalculates it on explicit return to Auto', () => {
  const simulate = vi.spyOn(engine, 'runSimulation');
  edit('Monthly Income', '2000');
  expect(byText('button', 'Lock budget').hasAttribute('disabled')).toBe(true);
  settle();
  click(byText('button', 'Lock budget'));
  expect(field('Monthly Budget').value).toBe('2000');
  edit('Monthly Income', '12000');
  edit('Rent', '6500');
  settle();
  expect(simulate.mock.results.at(-1)?.value.budgetBase).toBe(2000);
  click(byText('button', 'Auto'));
  settle();
  expect(simulate.mock.results.at(-1)?.value.budgetBase).toBe(6510);
});

it('keeps temporary rent without Rent and navigates to invalid advanced fields', () => {
  edit('Move-in Delay', '14');
  edit('Temporary Rent', '1800');
  click(byText('h3', 'Rent').closest('section')!.querySelector('[aria-label="Remove scenario"]')!);
  expect(field('Temporary Rent').value).toBe('1800');
  const loan = byText('h3', 'Mortgage').closest('section')!;
  click([...loan.querySelectorAll('button')].find(b => b.textContent === 'More')!);
  edit('Intro Period', '1');
  click(byText('button', 'Less'));
  click(byText('button', 'Go to field'));
  expect(document.activeElement).toBe(field('Intro Rate'));
  edit('Intro Rate', '0');
  settle();
  expect(container.querySelector('[role="alert"]')).toBeNull();
});

it('cancels a pending calculation, keeps the previous results and resumes on valid edits', () => {
  const simulate = vi.spyOn(engine, 'runSimulation');
  const table = container.querySelector('table')!;
  const previous = table.textContent;
  edit('Time Horizon', '7');
  edit('Time Horizon', '');
  expect(field('Time Horizon').value).toBe('');
  expect(container.querySelector('[role="alert"]')?.textContent).toMatch(/time horizon/i);
  expect(container.textContent).toMatch(/previous results/i);
  act(() => { vi.advanceTimersByTime(350); });
  expect(simulate).not.toHaveBeenCalled();
  expect(table.textContent).toBe(previous);
  expect(byText('button', 'Export CSV').hasAttribute('disabled')).toBe(true);

  edit('Time Horizon', '3.1');
  edit('Term', '0');
  act(() => { vi.advanceTimersByTime(310); });
  edit('Time Horizon', '3');
  act(() => { vi.advanceTimersByTime(310); });
  expect(simulate).not.toHaveBeenCalled();
  edit('Term', '12');
  act(() => { vi.advanceTimersByTime(299); });
  expect(simulate).not.toHaveBeenCalled();
  act(() => { vi.advanceTimersByTime(1); });
  expect(simulate).toHaveBeenCalledTimes(1);
  expect(table.textContent).not.toBe(previous);
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(byText('button', 'Export CSV').hasAttribute('disabled')).toBe(false);
});

it('distinguishes blank percentage edits from zero and handles no income', () => {
  edit('Interest Rate', '');
  expect(field('Interest Rate').value).toBe('');
  expect(container.querySelector('[role="alert"]')).not.toBeNull();
  edit('Interest Rate', '0');
  edit('Monthly Income', '0');
  act(() => { vi.advanceTimersByTime(300); });
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(byText('h4', 'Housing Burden').parentElement?.textContent).toContain('N/A');
  expect(document.body.textContent).not.toMatch(/NaN|Infinity/);
});

it('opens the clicked scenario each time and renders insurance in Cash Flow', async () => {
  for (const [name, detail] of [['Rent', 'Monthly Rent'], ['Cash', 'Cash Discount'], ['Mortgage', 'Mortgage Rate']]) {
    await clickAndLoadDetails(byText('th', name));
    expect(document.body.textContent).toContain('Scenario Deep Dive');
    expect(byText('span', detail)).toBeDefined();
    if (name === 'Mortgage') {
      click(byText('button', 'Cash Flow'));
      expect(byText('div', 'Insurance')).toBeDefined();
    }
    click(document.querySelector('button[aria-label="Close scenario details"]')!);
    expect(document.body.textContent).not.toContain('Scenario Deep Dive');
  }
});

it('opens both named native dialogs and closes them on cancel', async () => {
  for (const [trigger, name] of [
    [container.querySelector('[aria-label="How it works"]')!, 'How are these values calculated?'],
    [byText('button', 'Mortgage'), 'Scenario Deep Dive'],
  ] as const) {
    expect(trigger).toBeTruthy();
    await clickAndLoadDetails(trigger);
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]')!;
    expect(dialog?.getAttribute('aria-label')).toBe(name);
    act(() => { dialog.dispatchEvent(new Event('cancel', { bubbles: true, cancelable: true })); });
    expect(document.querySelector('dialog')).toBeNull();
  }
});

it('keeps Savings help separate from the input label and accessible on focus', () => {
  const savings = field('Savings');
  const help = container.querySelector<HTMLButtonElement>('[aria-label="Help: Savings"]')!;
  expect(help).toBeTruthy();
  expect(help.closest('label')).toBeNull();
  act(() => help.focus());
  const id = help.getAttribute('aria-describedby');
  expect(id && document.getElementById(id)?.textContent).toContain('Each alternative starts with the same capital');
  act(() => { help.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  expect(document.querySelector('[role="tooltip"]')).toBeNull();
  expect(savings).not.toBe(document.activeElement);
});

it('selects a period from a rendered Recharts bar', async () => {
  await clickAndLoadDetails(byText('th', 'Mortgage'));
  act(() => { vi.advanceTimersByTime(2000); });
  const bars = document.querySelectorAll('.recharts-bar-rectangle path');
  expect(bars.length).toBeGreaterThan(1);
  click(bars[1]);
  expect(document.body.textContent).toContain('Year 2 Breakdown');
  click(byText('button', 'Monthly'));
  expect(document.body.textContent).toContain('Month 1 Breakdown');
});

it('explains the transaction, yearly totals and monthly totals in the timeline', () => {
  const tooltip = (row: number, column: number) => {
    const cell = container.querySelectorAll('table')[1].tBodies[0].rows[row].cells[column];
    act(() => cell.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })));
    return document.querySelector('[role="tooltip"]')?.textContent?.replace(/\s/g, '');
  };
  expect(tooltip(0, 4)).toContain('BuyClosingCosts15000zł');
  expect(tooltip(0, 2)).toContain('RecoverableDeposit2500zł');
  expect(tooltip(1, 5)).toMatch(/Year1.*Rent30000zł.*Insurance120zł.*30120zł/);
  expect(tooltip(1, 1)).toMatch(/SellingCostImpact-.*SaleTaxImpact-.*ΔNetWorth/);
  click(byText('button', 'Months'));
  expect(document.querySelector('[role="tooltip"]')).toBeNull();
  expect(tooltip(13, 5)).toMatch(/Month13.*Rent2575zł.*Insurance10zł.*2585zł/);
});

it('uses the selected end month for cumulative chart, payments and monthly detail', async () => {
  await clickAndLoadDetails(byText('th', 'Rent'));
  act(() => { vi.advanceTimersByTime(2000); });
  click(document.querySelectorAll('.recharts-bar-rectangle path')[1]);
  click(byText('button', 'Cumulative'));
  click(byText('button', 'Cash Flow'));
  expect(document.body.textContent).toContain('Months 1–24 Breakdown');
  expect(document.body.textContent?.replace(/\s/g, '')).toContain('HousingOutflow-61140zł');
  expect(document.body.textContent).toMatch(/Net Cash Flow.*non-cash/);
  const payments = inspectStep('Rent');
  expect(payments.querySelectorAll('tbody tr')).toHaveLength(24);
  expect(payments.querySelectorAll('tbody tr')[12].textContent).toContain(formatMoney(-2575));
  expect(payments.querySelector('tfoot')?.textContent).toContain(formatMoney(-60900));
});

it('displays negative start, end and revaluation without turning losses into gains', () => {
  const input = migrateInput(createTestInput());
  Object.assign(input.user, { initialSavings: 115000, maxHousingBudget: 4000 });
  input.scenarios[0].investmentDiscipline = 0;
  Object.assign(input.macro, { homeAppreciationAnnual: -0.7, investmentReturnAnnualPreTax: -0.05 });
  const result = engine.runSimulation(input);
  const s = result.scenarios.mortgage!;
  expect(s.netWorth[12]).toBeLessThan(0);
  act(() => root.render(<ScenarioDeepDive result={result} input={input} initialScenario="mortgage" onClose={() => {}} />));
  act(() => { vi.advanceTimersByTime(2000); });
  click(document.querySelectorAll('.recharts-bar-rectangle path')[1]);
  const breakdown = document.querySelector('[aria-label="Year 2 waterfall"]');
  const balances = document.querySelector('[aria-label="Year 2 balances"]');
  for (const amount of [s.netWorth[12], s.netWorth[24]]) {
    expect(balances?.textContent).toContain(formatMoney(amount));
  }
  for (const amount of [s.homeValue[24] - s.homeValue[12], s.netWorth[24] - s.netWorth[12]]) {
    expect(breakdown?.textContent).toContain(formatMoney(amount));
  }
  const heights = [...breakdown!.querySelectorAll<HTMLElement>('button [style*="height:"]')]
    .map(el => parseFloat(el.style.height));
  expect(heights[0]).toBeCloseTo(100);
  expect(heights.at(-1)).toBeCloseTo(100 * (s.netWorth[24] - s.netWorth[12]) / (s.homeValue[24] - s.homeValue[12]));
  click(byText('button', 'Cumulative'));
  const cumulative = document.querySelector('[aria-label="Months 1–24 waterfall"]');
  expect(cumulative?.textContent).toContain(formatMoney(s.netWorth[24]));
  expect(inspectStep('End Net Worth').tFoot?.textContent).toContain(formatMoney(s.netWorth[24]));
});

it('shows applied rates, real contributions, PMI, extra and temporary rent, including the CPI step', () => {
  const input = migrateInput(createTestInput());
  input.macro.taxDragTurnoverPct = 0.01;
  input.properties[0].moveInDelayMonths = 14;
  input.user.maxHousingBudget = 7000;
  Object.assign(input.scenarios[0], { investmentDiscipline: 0.35, introductoryTermYears: 1, introductoryRate: 0.02, pmiEnabled: true, pmiCancelLtvThreshold: 0.65, extraMonthlyPrincipal: 300 });
  Object.assign(input.tax, { propertyTaxMode: 'pctOfPrice', propertyTaxPctOfPrice: 0.002,
    mortgageInterestDeductionEnabled: true, mortgageInterestDeductionCapYear: 4000 });
  const result = engine.runSimulation(input);
  const s = result.scenarios.mortgage!;
  act(() => root.render(<ScenarioDeepDive result={result} input={input} initialScenario="mortgage" onClose={() => {}} />));
  const dialog = document.querySelector('dialog')!;
  expect(dialog.textContent).toMatch(/Investment Discipline35%.*Turnover Drag1%.*Net Return3.86%.*Intro Rate2%/);
  const contributions = inspectStep('Contribution');
  expect(contributions.tBodies[0].rows[0].textContent).toContain(formatMoney(s.investContribution[1]));
  const deduction = inspectStep('Interest Deduction');
  expect(deduction.tBodies[0].rows[11].textContent).toContain(formatMoney(4000));
  expect(deduction.tFoot?.textContent).toContain(formatMoney(800));
  click(byText('button', 'Cash Flow'));
  expect(dialog.textContent).toMatch(/Extra Principal.*PMI.*Temporary Rent/);
  expect(inspectStep('Interest').tBodies[0].rows[0].textContent).toContain('2%');
  click(document.querySelectorAll('.recharts-bar-rectangle path')[1]);
  expect(dialog.querySelector('table')?.tBodies[0].rows[0].textContent).toContain('6%');
  expect(inspectStep('Temporary Rent').tFoot?.textContent).toContain(formatMoney(-5150));
  expect(inspectStep('Insurance').tFoot?.textContent).toContain(formatMoney(-367.2));
  expect(inspectStep('Property Tax').tFoot?.textContent).toContain(formatMoney(-1020));
  expect(dialog.textContent).toContain('0.2% × list price');
  expect(inspectStep('Maintenance').tBodies[0].rows[2].textContent).toContain(formatMoney(s.homeValue[15]));
});

it('selects the paid months of an incomplete second year without making it a full year', () => {
  const input = migrateInput(createTestInput());
  Object.assign(input.user, { initialSavings: 44000, monthlyNetIncome: 0 });
  input.macro.investmentReturnAnnualPreTax = 0;
  const result = engine.runSimulation(input);
  act(() => root.render(<ScenarioDeepDive result={result} input={input} initialScenario="rent" onClose={() => {}} />));
  click(byText('button', 'Cash Flow'));
  click(document.querySelectorAll('.recharts-bar-rectangle path')[1]);
  expect(document.body.textContent).toContain('Months 13–15 Breakdown');
  expect(inspectStep('Rent').tBodies[0].rows).toHaveLength(3);
  click(byText('button', 'Cumulative'));
  expect(document.body.textContent).toContain('Months 1–15 Breakdown');
  expect(inspectStep('Rent').tBodies[0].rows).toHaveLength(15);
  expect(document.body.textContent).not.toMatch(/Year 2 Breakdown|Month 16 Breakdown|Final Net Worth/);
});

it('shows actionable start warnings by the relevant fields without blocking the form', () => {
  const labels = [...container.querySelectorAll('label')].map(label => label.textContent?.trim());
  expect(labels.filter(label => label !== 'Remember on this device').slice(0, 3))
    .toEqual(['Savings', 'Monthly Income', 'Time Horizon']);
  expect(labels.indexOf('Price')).toBeLessThan(labels.indexOf('Down Payment'));
  expect(labels.indexOf('Down Payment')).toBeLessThan(labels.indexOf('Interest Rate'));
  edit('Savings', '0');
  act(() => { vi.advanceTimersByTime(300); });
  const section = (name: string) => byText('h3', name).closest('section')!.textContent!.replace(/\s/g, '');
  expect(section('Cash')).toMatch(/Cash.*489250.*Savings/);
  expect(section('Mortgage')).toMatch(/115000.*DownPayment/);
  expect(section('Rent')).toMatch(/5000.*Deposit/);
  expect(container.textContent).toContain('No strategy can start');
  expect(container.textContent).not.toMatch(/Wins!|Timeline Analysis|NaN|Infinity/);
  expect(container.querySelector('[role="alert"]')).toBeNull();
  edit('Savings', '10000');
  act(() => { vi.advanceTimersByTime(300); });
  expect(container.textContent).toContain('Timeline Analysis');
  expect(container.textContent).not.toContain('Wins!');
  const row = container.querySelectorAll('table')[1].tBodies[0].rows[0];
  expect(row.cells[1].textContent).toBe('—');
  expect(row.cells[2].textContent).toMatch(/\d/);
  expect(row.cells[3].textContent).toBe('—');
  const legends = [...container.querySelectorAll('.recharts-legend-item-text')].map(item => item.textContent);
  expect(legends).toEqual(['Rent', 'Rent Sunk']);
});

it('asks for the introductory rate after its period and accepts explicit zero', () => {
  const mortgage = byText('h3', 'Mortgage').closest('section')!;
  click([...mortgage.querySelectorAll('button')].find(el => el.textContent === 'More')!);
  edit('Intro Period', '1');
  const labels = [...mortgage.querySelectorAll('label')].map(el => el.textContent);
  expect(labels.indexOf('Intro Period')).toBeLessThan(labels.indexOf('Intro Rate'));
  expect(container.textContent).toContain('Interest Tax Deduction');
  expect(field('Intro Rate').value).toBe('');
  expect(container.querySelector('[role="alert"]')?.textContent).toMatch(/intro rate/i);
  edit('Intro Rate', '0');
  act(() => { vi.advanceTimersByTime(300); });
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(byText('h3', 'Profile').closest('section')!.textContent!.replace(/\s/g, '')).toContain('2510');
});

it('displays the income cap and valid partial history without pretending it is final', async () => {
  edit('Savings', '125000');
  edit('Monthly Income', '2600');
  act(() => { vi.advanceTimersByTime(300); });
  expect(container.textContent).toMatch(/limited by.*income/i);
  const mortgage = byText('h3', 'Mortgage').closest('section')!;
  expect(mortgage.textContent).toMatch(/month 10\b/i);
  expect(container.textContent).not.toContain('Wins!');
  const years = container.querySelectorAll('table')[1].tBodies[0].rows;
  expect(years[1].cells[0].textContent).toBe('Month 9');
  expect(years[2].cells[1].textContent).toBe('—');
  click(byText('button', 'Months'));
  const rows = container.querySelectorAll('table')[1].querySelectorAll('tbody tr');
  expect(rows.length).toBe(121);
  expect(rows[9].children[1].textContent).toMatch(/\d/);
  expect(rows[10].children[1].textContent).toBe('—');
  expect(rows[120].children[2].textContent).toMatch(/\d/);
  await clickAndLoadDetails(byText('th', 'Mortgage'));
  expect(document.body.textContent).toMatch(/through month 9\b/i);
  expect(document.body.textContent).toContain('Months 1–9 Breakdown');
  expect(document.body.textContent).not.toContain('Final Net Worth');
  click(byText('button', 'Monthly'));
  expect(document.body.textContent).toContain('Month 1 Breakdown');
});

it('handles a start-only history', async () => {
  edit('Savings', '5000');
  edit('Monthly Income', '0');
  act(() => { vi.advanceTimersByTime(300); });
  expect(container.textContent).toMatch(/month 1\b/i);
  await clickAndLoadDetails(byText('th', 'Rent'));
  expect(document.body.textContent).toContain('No monthly payments were covered');
  expect(document.body.textContent).toContain('Recoverable Deposit');
  expect(document.body.textContent).not.toMatch(/NaN|Infinity|Final Net Worth/);
  click(document.querySelector('button[aria-label="Close scenario details"]')!);
});

it('shows the net return after turnover from the engine', () => {
  const input = migrateInput(createTestInput());
  input.macro.taxDragTurnoverPct = 0.01;
  const result = engine.runSimulation(input);
  expect(result.effectiveInvestmentRate).toBeCloseTo(0.0386);
  act(() => root.render(<Hero result={result} />));
  click(byText('button', 'How it works'));
  expect(document.body.textContent).toContain('3.86%');
  expect(document.body.textContent).toContain('months 13, 25');
  expect(document.body.textContent).toMatch(/temporary rent/i);
});

it('distinguishes the smallest loss from a gain and shows ties without a trophy', () => {
  const input = migrateInput(createTestInput());
  input.user.initialSavings = 900000;
  input.user.monthlyNetIncome = 0;
  input.macro.homeAppreciationAnnual = -0.1;
  input.macro.investmentReturnAnnualPreTax = 0;
  const compare = () => {
    const result = engine.runSimulation(input);
    act(() => root.render(<ComparisonBreakdown input={input} result={result} horizonYears={input.horizonYears} />));
  };
  compare();
  expect(container.textContent).toMatch(/smallest loss/i);
  expect(container.textContent).toMatch(/below starting savings/i);
  expect(container.textContent).not.toMatch(/Wins!|profit/i);
  Object.assign(input.properties[0], { propertyPrice: 120000, buyClosingCostsPct: 0 });
  Object.assign(input.scenarios[2], { cashDiscountPct: 0 });
  Object.assign(input.scenarios[0], { mortgageRateNominal: 0, ownerInsuranceYear: 0 });
  input.scenarios[1].enabled = false;
  compare();
  expect(container.textContent).toMatch(/tie/i);
  expect(container.querySelector('.lucide-trophy')).toBeNull();
});

it('renders a genuine zero ahead of negative equity without adding a cash competitor', () => {
  const input = migrateInput(createTestInput({ horizonYears: 5, maintenance: { points: [] } }));
  Object.assign(input.user, { initialSavings: 60000, maxHousingBudget: 1500 });
  input.tax.propertyTaxPerSqmYear = 0;
  Object.assign(input.properties[0], {
    propertyPrice: 120000, hoaMonthly: 1000, buyClosingCostsPct: 0,
  });
  Object.assign(input.scenarios[0], { downPaymentPct: 0.5, mortgageTermYears: 10, mortgageRateNominal: 0, ownerInsuranceYear: 0 });
  Object.assign(input.scenarios[1], { renterInsuranceYear: 0, rentDepositMonths: 0, rentAgentFeeMonths: 0, rentInflationAnnual: 0 });
  Object.assign(input.macro, { homeAppreciationAnnual: -0.36, cpiAnnual: 0, investmentReturnAnnualPreTax: 0 });
  const result = engine.runSimulation(input);
  act(() => root.render(<ComparisonBreakdown input={input} result={result} horizonYears={input.horizonYears} />));
  expect(container.textContent).toMatch(/Rent has the smallest loss/);
  expect(container.textContent).toMatch(/ahead of Mortgage\./);
  expect(container.textContent).not.toMatch(/ahead of Cash|Wins!/);
  const netWorth = container.querySelector<HTMLTableRowElement>('table tbody tr:last-child')!;
  expect(netWorth.cells[2].textContent).toMatch(/^0\s*zł/);
});
