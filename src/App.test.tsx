import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import * as engine from './logic/engine';
import { createTestInput } from './logic/testInput';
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
  const element = [...document.querySelectorAll('label')].find(el => el.textContent === label);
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
  closeScenario();
  click(byText('button', 'Reset'));
  click(byText('button', 'Reset demo data'));
}

function comparisonHeading(title: string) {
  return byLabel('Help: ' + title).closest('th')!;
}

function exactTable() {
  const section = byText('summary', 'Exact data table').closest('details')!;
  if (!section.open) click(section.querySelector('summary')!);
  return section.querySelector('table')!;
}

const scenarioLegend = '[aria-label="Scenario legend"] > span:has(svg)';

function byText(tag: string, text: string) {
  return [...document.querySelectorAll(tag)].find(el => el.textContent?.trim() === text)!;
}

function byLabel(label: string) {
  return [...document.querySelectorAll('[aria-label]')].find(el => el.getAttribute('aria-label') === label)!;
}

function headers() {
  return [...container.querySelectorAll('table[aria-label="Scenario comparison"] thead th[aria-label]')]
    .map(el => el.getAttribute('aria-label'));
}

function openScenario(name: string) {
  const trigger = byLabel(`Edit ${name}`);
  if (trigger.getAttribute('aria-expanded') === 'true') return;
  closeScenario();
  click(trigger);
}

function scenarioEditor() {
  return document.getElementById('scenario-editor');
}

function closeScenario() {
  if (scenarioEditor()) click(byText('button', 'Done'));
}

function openAdvanced() {
  const summary = byText('summary', 'Advanced');
  if (!summary.closest('details')?.open) click(summary);
}

function addScenario(kind: string) {
  closeScenario();
  click(byText('summary', 'Add scenario'));
  click(byText('button', `Add ${kind}`));
}

function scenarioAction(text: string) {
  const menu = scenarioEditor()!.querySelector('summary[aria-label^="Actions for "]')!;
  click(menu);
  expect(menu.closest('details')?.open).toBe(true);
  click(byText('button', text));
}

function removeFromComparison(name: string) {
  const button = byLabel(`Remove ${name} from comparison`);
  expect(button).toBeTruthy();
  click(button);
}

function deleteScenario(name: string) {
  closeScenario();
  removeFromComparison(name);
  click(byText('summary', 'Add scenario'));
  click(byLabel(`Delete ${name} permanently`));
  click(byText('button', 'Delete scenario'));
}

function copyProperty() {
  const action = byText('button', 'Copy property');
  const menu = byLabel('Property actions');
  expect(menu).toBeTruthy();
  expect(action.closest('details')).toBe(menu.parentElement);
  expect(menu.closest('details')?.open).toBe(false);
  click(menu);
  click(action);
}

function inspectStep(label: string) {
  click(byText('[aria-label$=" waterfall"] button div', label));
  return document.querySelector<HTMLTableElement>(`table[aria-label="${label} by month"]`)!;
}

function settle() {
  act(() => vi.advanceTimersByTime(300));
}

it('opens a modal editor, ignores backdrop clicks and returns focus after an explicit close', () => {
  const pencil = byLabel('Edit Mortgage');
  click(pencil);
  const editor = document.querySelector<HTMLDialogElement>('dialog#scenario-editor[open]');
  expect(editor?.getAttribute('aria-label')).toBe('Edit Mortgage');
  expect(container.contains(editor)).toBe(false);
  expect(document.activeElement?.id).toBe('scenario-editor-title');
  click(editor!);
  expect(editor?.open).toBe(true);
  click(byLabel('Help: Interest Rate'));
  expect(editor?.querySelector('[role="tooltip"]')?.textContent).toContain('Nominal annual rate');
  click(byText('button', 'Done'));
  expect(editor?.isConnected).toBe(false);
  expect(document.activeElement).toBe(pencil);

  click(pencil);
  act(() => document.getElementById('scenario-editor')?.dispatchEvent(new Event('cancel', { cancelable: true })));
  expect(document.getElementById('scenario-editor')).toBeNull();
  expect(document.activeElement).toBe(pencil);
});

it('dismisses field help when the form scrolls, but not when scrolling the tooltip itself', () => {
  openScenario('Mortgage');
  const editor = scenarioEditor()!;
  const help = byLabel('Help: Interest Rate');
  click(help);
  const tooltip = editor.querySelector('[role="tooltip"]')!;
  expect(tooltip).toBeTruthy();
  act(() => tooltip.dispatchEvent(new Event('scroll')));
  expect(tooltip.isConnected).toBe(true);

  const form = field('Interest Rate').closest('[class*="overflow-y-auto"]')!;
  act(() => form.dispatchEvent(new Event('scroll')));
  expect(editor.querySelector('[role="tooltip"]')).toBeNull();
  expect(document.activeElement).toBe(help);
});

it('keeps the result and breakdown on the accepted snapshot while editing an offer', async () => {
  const table = container.querySelector('table[aria-label="Scenario comparison"]')!;
  const mortgage = container.querySelector('[aria-label="Edit Mortgage"]')!;
  const rent = container.querySelector('[aria-label="Edit Rent"]')!;
  expect(table?.contains(mortgage)).toBe(true);
  expect(mortgage.getAttribute('title')).toBe('Edit Mortgage');
  expect(mortgage.textContent).toBe('');
  expect(mortgage.parentElement?.contains(byLabel('Remove Mortgage from comparison'))).toBe(true);
  const analysis = byLabel('View analysis for Mortgage');
  expect(analysis.closest('tfoot')?.closest('table')).toBe(table);
  expect(analysis.textContent).toBe('View analysis');
  expect(analysis.getAttribute('aria-haspopup')).toBe('dialog');
  expect(comparisonHeading('Net Worth').parentElement?.contains(analysis)).toBe(false);
  expect(mortgage.closest('th')?.textContent).toMatch(/Property 1.*6%.*20 years.*20% down/);
  expect(table.querySelectorAll('svg[aria-label="Highest net worth"]')).toHaveLength(1);
  expect(table.textContent).not.toContain('Housing Burden');
  expect(container.querySelector('#scenario-mortgage-mortgageRateNominal')).toBeNull();

  click(mortgage);
  expect(scenarioEditor()?.contains(field('Interest Rate'))).toBe(true);
  const netWorth = comparisonHeading('Net Worth').parentElement!;
  const previous = netWorth.textContent;
  expect(byLabel('Help: Mortgage monthly payments')).toBeTruthy();
  edit('Interest Rate', '4.5');
  expect(mortgage.closest('th')?.textContent).toContain('4.5%');
  expect(netWorth.textContent).toBe(previous);
  expect(byLabel('Help: Mortgage monthly payments')).toBeUndefined();

  expect(byLabel('Comparison result').textContent).toContain('Previous results');
  closeScenario();
  await clickAndLoadDetails(byLabel('View analysis for Mortgage'));
  expect(document.querySelector('dialog')?.textContent).toContain('Mortgage Rate6%');
  click(byLabel('Close scenario details'));
  settle();
  expect(netWorth.textContent).not.toBe(previous);

  click(rent);
  expect(document.querySelectorAll('dialog[open]')).toHaveLength(1);
  expect(document.getElementById('scenario-mortgage-mortgageRateNominal')).toBeNull();
  expect(field('Rent').value).toBe('2500');
  click(byText('button', 'Close editor'));
  expect(document.activeElement).toBe(rent);
});

it('keeps the offer terms first, with one Advanced disclosure and inline rename', () => {
  openScenario('Mortgage');
  const editor = scenarioEditor()!;
  const rate = field('Interest Rate');
  const property = editor.querySelector('select[id$="-propertyId"]')!;
  expect(rate.compareDocumentPosition(property) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const advanced = byText('summary', 'Advanced').parentElement as HTMLDetailsElement;
  expect(advanced.open).toBe(false);
  expect(advanced.querySelector('details')).toBeNull();
  expect(editor.querySelector('input[id$="-name"]')).toBeNull();
  scenarioAction('Rename');
  expect(field('Scenario name').closest('header')).toBeTruthy();
  expect(document.activeElement).toBe(field('Scenario name'));
});

it('shows invalid offer values at the field while keeping the result and navigation in the comparison', () => {
  openScenario('Mortgage');
  const rate = field('Interest Rate');
  const result = byLabel('Comparison result');
  const row = comparisonHeading('Net Worth').parentElement!;
  const previous = row.textContent;
  edit(rate, '101');
  expect(rate.getAttribute('aria-invalid')).toBe('true');
  const message = document.getElementById(rate.getAttribute('aria-describedby')!);
  expect(message?.textContent).toContain('Enter Interest Rate between 0% and 100%');
  expect(rate.closest('#scenario-editor')?.contains(message)).toBe(true);
  expect(row.textContent).toBe(previous);
  expect(result.textContent).toContain('Previous results');
  expect(result.contains(byText('button', 'Go to field'))).toBe(true);
  edit(rate, '8');
  expect(rate.getAttribute('aria-invalid')).toBe('false');
  settle();
  expect(result.textContent).not.toContain('Previous results');
  expect(row.textContent).not.toBe(previous);
});

it('opens an invalid offer and its collapsed group before any result is available', () => {
  const input = migrateInput(createTestInput());
  Object.assign(input.scenarios[0], { id: 'bank-a', introductoryTermYears: 1, introductoryRate: undefined });
  act(() => root.render(<App key="invalid" initialInput={input} />));
  expect(container.textContent).not.toContain('Timeline Analysis');
  expect(container.querySelector('[aria-label="Edit Mortgage"]')).toBeTruthy();
  click(byText('button', 'Go to field'));
  const rate = field('Intro Rate');
  expect(rate.id).toBe('scenario-bank-a-introductoryRate');
  expect(rate.closest('details')?.open).toBe(true);
  expect(document.activeElement).toBe(rate);
  edit(rate, '0');
  settle();
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(container.textContent).toContain('Timeline Analysis');
});

it.each([true, false])('associates a missing property error with the property selector (included: %s)', enabled => {
  const input = migrateInput(createTestInput());
  const mortgage = input.scenarios.find(s => s.kind === 'mortgage')!;
  mortgage.propertyId = 'missing';
  mortgage.enabled = enabled;
  act(() => root.render(<App key="missing-property" initialInput={input} />));
  click(byText('button', 'Go to field'));
  const select = scenarioEditor()!.querySelector<HTMLSelectElement>('select[id$="-propertyId"]')!;
  expect(document.activeElement).toBe(select);
  expect(select.getAttribute('aria-invalid')).toBe('true');
  expect(document.getElementById(select.getAttribute('aria-describedby')!)?.textContent).toContain('select an existing property');

  act(() => {
    select.value = input.properties[0].id;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  settle();
  expect(select.getAttribute('aria-invalid')).toBe('false');
  expect(container.textContent).toContain('Timeline Analysis');
  click(byText('button', 'Close editor'));
  expect(document.activeElement).toBe(enabled ? byLabel('Edit Mortgage') : byText('summary', 'Add scenario'));
});

it('resets to a neutral pair, adds, renames and moves independent loans, then removes the selected offer', async () => {
  openScenario('Mortgage');
  resetDemo();
  settle();
  expect(headers()).toEqual(['Mortgage', 'Rent']);
  expect(scenarioEditor()).toBeNull();
  expect(container.querySelectorAll(scenarioLegend)).toHaveLength(2);
  expect(byText('button', 'Save')).toBeUndefined();
  addScenario('Cash');
  openScenario('Mortgage');
  const original = field('Interest Rate').value;
  scenarioAction('Duplicate');
  settle();
  expect(document.getElementById('scenario-editor-title')?.textContent).toBe('Edit Mortgage 2');
  edit('Interest Rate', '4.5');
  scenarioAction('Rename');
  expect(document.activeElement).toBe(field('Scenario name'));
  edit('Scenario name', 'Bank B');
  expect(byText('button', 'Export CSV').hasAttribute('disabled')).toBe(true);
  openScenario('Mortgage');
  expect(field('Interest Rate').value).toBe(original);
  openScenario('Bank B');
  scenarioAction('Move up');
  settle();
  expect(headers()).toEqual(['Bank B', 'Mortgage', 'Rent', 'Cash']);
  closeScenario();
  await clickAndLoadDetails(byLabel('View analysis for Bank B'));
  expect(document.querySelector('dialog')?.textContent).toContain('Mortgage Rate4.5%');
  click(document.querySelector('button[aria-label="Close scenario details"]')!);
  deleteScenario('Bank B');
  settle();
  expect(headers()).toEqual(['Mortgage', 'Rent', 'Cash']);
  expect(scenarioEditor()).toBeNull();
  expect(document.activeElement).toBe(byText('summary', 'Add scenario'));
  click(byText('summary', 'Add scenario'));
  expect(byText('button', 'Bank B')).toBeUndefined();
});

it('shares a property until explicitly copied and keeps a loan’s extra payments independent', () => {
  openScenario('Mortgage');
  click(byText('button', 'Edit property'));
  expect(scenarioEditor()).toBeNull();
  expect(document.activeElement).toBe(field('Price'));
  expect(field('Price').closest('details')?.open).toBe(true);
  openScenario('Mortgage');
  openAdvanced();
  click(byText('button', 'Add prepayment'));
  edit('Prepayment', '350');
  scenarioAction('Duplicate');
  openAdvanced();
  expect(field('Prepayment').value).toBe('350');
  edit('Prepayment', '650');
  openScenario('Mortgage');
  openAdvanced();
  expect(field('Prepayment').value).toBe('350');
  openScenario('Mortgage 2');
  expect(container.querySelectorAll('[id$="-propertyPrice"]')).toHaveLength(1);
  copyProperty();
  const prices = container.querySelectorAll<HTMLInputElement>('[id$="-propertyPrice"]');
  expect(prices).toHaveLength(2);
  expect(document.activeElement).toBe(prices[1]);
  expect(scenarioEditor()).toBeNull();
  edit(prices[1], '123000');
  expect(prices[0].value).not.toBe('123000');
  expect(byText('button', 'Remove property')).toBeUndefined();
  openScenario('Mortgage 2');
  const selector = scenarioEditor()!.querySelector<HTMLSelectElement>('select[id$="-propertyId"]')!;
  act(() => { selector.selectedIndex = 0; selector.dispatchEvent(new Event('change', { bubbles: true })); });
  closeScenario();
  click(byText('button', 'Remove property'));
  settle();
  openScenario('Mortgage 2');
  expect(scenarioEditor()!.querySelector<HTMLSelectElement>('select[id$="-propertyId"]')?.options.length).toBe(1);
  expect(container.querySelector('[role="alert"]')).toBeNull();
});

it('shows only relevant fields for leases, distinguishes identical names and keeps chart identity on reorder', () => {
  resetDemo();
  openScenario('Mortgage');
  deleteScenario('Mortgage');
  settle();
  expect(container.querySelector('[id$="-propertyPrice"]')).toBeNull();
  expect(container.textContent).not.toContain('Home Appreciation');
  expect(container.textContent).toContain('No comparison is possible');
  addScenario('Rent');
  scenarioAction('Rename');
  const other = field('Scenario name');
  edit(other, 'Rent');
  settle();
  const legend = () => [...container.querySelectorAll<HTMLElement>(scenarioLegend)].slice(0, 2)
    .map(el => ({ title: el.textContent, color: el.querySelector('line')?.getAttribute('stroke') }));
  const original = legend();
  expect(original[0].title).not.toBe(original[1].title);
  expect(original[0].color).not.toBe(original[1].color);
  scenarioAction('Move up');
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
  addScenario('Cash');
  copyProperty();
  edit('Monthly Budget', '0');
  edit('Savings', '30000');
  settle();
  const prices = container.querySelectorAll('[id$="-propertyPrice"]');
  const priceLink = [...byLabel('Availability for Cash').querySelectorAll('button')].find(b => b.textContent === 'Review price')!;
  edit('Savings', '31000');
  expect(priceLink.disabled).toBe(true);
  settle();
  expect(priceLink.disabled).toBe(false);
  click(priceLink);
  expect(document.activeElement).toBe(prices[1]);
  click(byText('button', 'Review budget'));
  expect(document.activeElement).toBe(field('Monthly Budget'));
  click(byText('button', 'Review savings'));
  expect(document.activeElement).toBe(field('Savings'));
});

it('removes columns immediately and restores an existing offer from the same menu used to create one', () => {
  resetDemo();
  settle();
  openScenario('Rent');
  edit('Rent', '2731');
  settle();
  closeScenario();
  removeFromComparison('Mortgage');
  expect(headers()).toEqual(['Rent']);
  expect(document.activeElement).toBe(byText('summary', 'Add scenario'));
  expect(container.textContent).not.toMatch(/is ahead|Timeline Analysis|Export CSV/);
  removeFromComparison('Rent');
  expect(headers()).toEqual([]);
  expect(scenarioEditor()).toBeNull();
  expect(container.textContent).toContain('No scenarios in comparison');
  settle();
  expect(container.textContent).not.toMatch(/is ahead|Timeline Analysis|Export CSV|NaN|Infinity/);
  const menu = byText('summary', 'Add scenario');
  click(menu);
  expect(menu.parentElement?.textContent).toMatch(/Existing scenarios.*Mortgage.*Rent.*Create new.*Add Mortgage.*Add Rent.*Add Cash/);
  click(byText('button', 'Rent'));
  expect(headers()).toEqual(['Rent']);
  expect(document.activeElement).toBe(byLabel('Edit Rent'));
  expect(scenarioEditor()).toBeNull();
  settle();
  expect(container.textContent).toContain('Only Rent reaches');
  expect(container.querySelectorAll(scenarioLegend)).toHaveLength(1);
  const timeline = byText('h2', 'Timeline Analysis').closest('section');
  expect(timeline?.querySelector('table')?.textContent).not.toContain('Mortgage');
  openScenario('Rent');
  expect(field('Rent').value).toBe('2731');
  closeScenario();
  click(menu);
  click(byText('button', 'Add Mortgage'));
  expect(headers()).toEqual(['Rent', 'Mortgage 2']);
  expect(document.getElementById('scenario-editor-title')?.textContent).toContain('Mortgage 2');
});

it('can delete a hidden offer from Add scenario without changing another offer', () => {
  resetDemo();
  openScenario('Rent');
  const rent = field('Rent').value;
  deleteScenario('Mortgage');
  expect(document.activeElement).toBe(byText('summary', 'Add scenario'));
  openScenario('Rent');
  expect(field('Rent').value).toBe(rent);
  closeScenario();
  removeFromComparison('Rent');
  click(byText('summary', 'Add scenario'));
  expect(byLabel('Delete Rent permanently')).toHaveProperty('disabled', true);
  expect(byText('button', 'Mortgage')).toBeUndefined();
  expect(byText('button', 'Rent')).toBeTruthy();
});

it('moves across hidden offers and restores another offer without opening its editor', () => {
  resetDemo();
  addScenario('Cash');
  closeScenario();
  removeFromComparison('Rent');
  openScenario('Cash');
  scenarioAction('Move up');
  expect(headers()).toEqual(['Cash', 'Mortgage']);
  closeScenario();
  click(byText('summary', 'Add scenario'));
  click(byText('button', 'Rent'));
  expect(headers()).toEqual(['Cash', 'Mortgage', 'Rent']);
  expect(scenarioEditor()).toBeNull();
  expect(document.activeElement).toBe(byLabel('Edit Rent'));
});

it('hides results from a different comparison even when an invalid draft prevents recalculation', () => {
  edit('Time Horizon', '');
  expect(container.textContent).toContain('Timeline Analysis');
  removeFromComparison('Mortgage');
  settle();
  expect(byLabel('Comparison result').textContent).toContain('Needs input');
  expect(container.textContent).not.toMatch(/Previous results|Timeline Analysis|Export CSV/);
  click(byText('button', 'Go to field'));
  expect(document.activeElement).toBe(field('Time Horizon'));
});

it('locks the applied automatic budget and only recalculates it on explicit return to Auto', () => {
  const simulate = vi.spyOn(engine, 'runSimulation');
  edit('Monthly Income', '2000');
  expect(byText('button', 'Lock budget').hasAttribute('disabled')).toBe(true);
  settle();
  click(byText('button', 'Lock budget'));
  expect(field('Monthly Budget').value).toBe('2000');
  edit('Monthly Income', '12000');
  openScenario('Rent');
  edit('Rent', '6500');
  settle();
  expect(simulate.mock.results.at(-1)?.value.budgetBase).toBe(2000);
  closeScenario();
  click(byText('button', 'Auto'));
  settle();
  expect(simulate.mock.results.at(-1)?.value.budgetBase).toBe(6510);
});

it('keeps temporary rent without Rent and navigates to invalid advanced fields', () => {
  openScenario('Mortgage');
  click(byText('button', 'Edit property'));
  edit('Move-in Delay', '14');
  edit('Temporary Rent', '1800');
  openScenario('Rent');
  deleteScenario('Rent');
  expect(field('Temporary Rent').value).toBe('1800');
  openScenario('Mortgage');
  openAdvanced();
  edit('Intro Period', '1');
  closeScenario();
  click(byText('button', 'Go to field'));
  expect(document.activeElement).toBe(field('Intro Rate'));
  edit('Intro Rate', '0');
  settle();
  expect(container.querySelector('[role="alert"]')).toBeNull();
});

it('cancels a pending calculation, keeps the previous results and resumes on valid edits', () => {
  const simulate = vi.spyOn(engine, 'runSimulation');
  const netWorth = comparisonHeading('Net Worth').parentElement!;
  const previous = netWorth.textContent;
  edit('Time Horizon', '7');
  edit('Time Horizon', '');
  expect(field('Time Horizon').value).toBe('');
  expect(container.querySelector('[role="alert"]')?.textContent).toMatch(/time horizon/i);
  expect(container.textContent).toMatch(/previous results/i);
  act(() => { vi.advanceTimersByTime(350); });
  expect(simulate).not.toHaveBeenCalled();
  expect(netWorth.textContent).toBe(previous);
  expect(byText('button', 'Export CSV').hasAttribute('disabled')).toBe(true);

  edit('Time Horizon', '3.1');
  openScenario('Mortgage');
  edit('Term', '0');
  act(() => { vi.advanceTimersByTime(310); });
  closeScenario();
  edit('Time Horizon', '3');
  act(() => { vi.advanceTimersByTime(310); });
  expect(simulate).not.toHaveBeenCalled();
  openScenario('Mortgage');
  edit('Term', '12');
  act(() => { vi.advanceTimersByTime(299); });
  expect(simulate).not.toHaveBeenCalled();
  act(() => { vi.advanceTimersByTime(1); });
  expect(simulate).toHaveBeenCalledTimes(1);
  expect(netWorth.textContent).not.toBe(previous);
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(byText('button', 'Export CSV').hasAttribute('disabled')).toBe(false);
});

it('distinguishes blank percentage edits from zero and handles no income', () => {
  openScenario('Mortgage');
  edit('Interest Rate', '');
  expect(field('Interest Rate').value).toBe('');
  expect(scenarioEditor()!.querySelector('[role="alert"]')).not.toBeNull();
  edit('Interest Rate', '0');
  closeScenario();
  edit('Monthly Income', '0');
  act(() => { vi.advanceTimersByTime(300); });
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(byLabel('Comparison table').textContent).toContain('N/A');
  expect(document.body.textContent).not.toMatch(/NaN|Infinity/);
});

it('opens the clicked scenario each time and renders insurance in Cash Flow', async () => {
  for (const [name, detail] of [['Rent', 'Monthly Rent'], ['Cash', 'Cash Discount'], ['Mortgage', 'Mortgage Rate']]) {
    await clickAndLoadDetails(byLabel(`View analysis for ${name}`));
    expect(document.body.textContent).toContain('Scenario analysis');
    expect(byText('span', detail)).toBeDefined();
    if (name === 'Mortgage') {
      click(byText('button', 'Cash Flow'));
      expect(byText('div', 'Insurance')).toBeDefined();
    }
    click(document.querySelector('button[aria-label="Close scenario details"]')!);
    expect(document.body.textContent).not.toContain('Scenario analysis');
  }
});

it('opens both named native dialogs and closes them on cancel', async () => {
  for (const [trigger, name] of [
    [container.querySelector('[aria-label="How it works"]')!, 'How are these values calculated?'],
    [byLabel('View analysis for Mortgage'), 'Scenario analysis'],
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
  await clickAndLoadDetails(byLabel('View analysis for Mortgage'));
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
    const cell = exactTable().tBodies[0].rows[row].cells[column];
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
  await clickAndLoadDetails(byLabel('View analysis for Rent'));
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

it('shows actionable start warnings in the comparison and opens the affected rental terms', () => {
  openScenario('Mortgage');
  const labels = [...document.querySelectorAll('label')].map(label => label.textContent?.trim());
  expect(labels.filter(label => label !== 'Remember on this device').slice(0, 3))
    .toEqual(['Savings', 'Time Horizon', 'Monthly Income']);
  expect(labels.indexOf('Price')).toBeLessThan(labels.indexOf('Down Payment'));
  expect(labels.indexOf('Interest Rate')).toBeLessThan(labels.indexOf('Down Payment'));
  closeScenario();
  edit('Savings', '0');
  act(() => { vi.advanceTimersByTime(300); });
  const warning = (name: string) => byLabel(`Availability for ${name}`).textContent!.replace(/\s/g, '');
  expect(byLabel('View analysis for Cash')).toBeUndefined();
  expect(warning('Cash')).toMatch(/489250.*cashdiscount/i);
  expect(warning('Mortgage')).toMatch(/115000.*downpayment/i);
  expect(warning('Rent')).toMatch(/5000.*deposit/i);
  expect(container.textContent).toContain('No strategy can start');
  expect(container.textContent).not.toMatch(/is ahead|Timeline Analysis|NaN|Infinity/);
  expect(container.querySelector('[role="alert"]')).toBeNull();
  click(byText('button', 'Review deposit'));
  expect(document.activeElement).toBe(field('Deposit'));
  expect(field('Deposit').closest('details')).toBeNull();
  closeScenario();
  edit('Savings', '10000');
  act(() => { vi.advanceTimersByTime(300); });
  expect(container.textContent).toContain('Timeline Analysis');
  expect(container.textContent).not.toContain('is ahead');
  expect(byLabel('View analysis for Cash')).toBeUndefined();
  expect(byLabel('View analysis for Rent')).toBeTruthy();
  const row = exactTable().tBodies[0].rows[0];
  expect(row.cells[1].textContent).toBe('—');
  expect(row.cells[2].textContent).toMatch(/\d/);
  expect(row.cells[3].textContent).toBe('—');
  const legends = [...container.querySelectorAll(scenarioLegend)].map(item => item.textContent);
  expect(legends).toEqual(['Mortgage · no history', 'Rent', 'Cash · no history']);
});

it('asks for the introductory rate after its period and accepts explicit zero', () => {
  openScenario('Mortgage');
  openAdvanced();
  edit('Intro Period', '1');
  const labels = [...scenarioEditor()!.querySelectorAll('label')].map(el => el.textContent);
  expect(labels.indexOf('Intro Period')).toBeLessThan(labels.indexOf('Intro Rate'));
  expect(container.textContent).toContain('Interest Tax Deduction');
  expect(field('Intro Rate').value).toBe('');
  expect(scenarioEditor()!.querySelector('[role="alert"]')?.textContent).toMatch(/intro rate/i);
  edit('Intro Rate', '0');
  act(() => { vi.advanceTimersByTime(300); });
  expect(scenarioEditor()!.querySelector('[role="alert"]')).toBeNull();
  expect(byText('h3', 'Income & budget').closest('section')!.textContent!.replace(/\s/g, '')).toContain('2510');
});

it('displays the income cap and valid partial history without pretending it is final', async () => {
  edit('Savings', '125000');
  edit('Monthly Income', '2600');
  act(() => { vi.advanceTimersByTime(300); });
  expect(container.textContent).toMatch(/limited by.*income/i);
  const mortgage = byLabel('Availability for Mortgage');
  expect(mortgage.querySelector('p')?.textContent).toBe('Stopped in month 10');
  expect(container.textContent).not.toContain('is ahead');
  const years = exactTable().tBodies[0].rows;
  expect(years[1].cells[0].textContent).toBe('Month 9');
  expect(years[2].cells[1].textContent).toBe('—');
  click(byText('button', 'Months'));
  const rows = exactTable().querySelectorAll('tbody tr');
  expect(rows.length).toBe(121);
  expect(rows[9].children[1].textContent).toMatch(/\d/);
  expect(rows[10].children[1].textContent).toBe('—');
  expect(rows[120].children[2].textContent).toMatch(/\d/);
  await clickAndLoadDetails(byLabel('View analysis for Mortgage'));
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
  expect(byLabel('Availability for Rent').querySelector('p')?.textContent).toBe('Stopped in month 1');
  await clickAndLoadDetails(byLabel('View analysis for Rent'));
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
  act(() => root.render(<App key="losses" initialInput={structuredClone(input)} />));
  expect(container.textContent).toMatch(/smallest loss/i);
  expect(container.textContent).toMatch(/below starting savings/i);
  expect(container.textContent).not.toMatch(/is ahead by|profit/i);
  Object.assign(input.properties[0], { propertyPrice: 120000, buyClosingCostsPct: 0 });
  Object.assign(input.scenarios[2], { cashDiscountPct: 0 });
  Object.assign(input.scenarios[0], { mortgageRateNominal: 0, ownerInsuranceYear: 0 });
  input.scenarios[1].enabled = false;
  act(() => root.render(<App key="tie" initialInput={input} />));
  expect(container.textContent).toMatch(/tie for highest net worth/i);
  expect(container.textContent).not.toMatch(/is ahead|smallest loss/i);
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
  act(() => root.render(<App key="zero" initialInput={input} />));
  expect(container.textContent).toMatch(/Rent has the smallest loss/);
  expect(container.textContent).toMatch(/ahead of Mortgage\./);
  expect(container.textContent).not.toMatch(/ahead of Cash|is ahead by/);
  const netWorth = comparisonHeading('Net Worth').closest('tr')!;
  expect(netWorth.cells[2].textContent).toMatch(/^0\s*zł/);
});

it('locks selected mortgage terms across offers, shows them in details and restores individual values', async () => {
  openScenario('Mortgage');
  edit('Term', '17');
  click(byLabel('Lock Term for all mortgages'));
  expect(field('Term').readOnly).toBe(true);
  addScenario('Mortgage');
  expect(field('Term').value).toBe('17');
  expect(field('Term').readOnly).toBe(true);
  expect(field('Interest Rate').readOnly).toBe(false);
  edit('Interest Rate', '4.5');
  edit('Down Payment', '30');
  click(byLabel('Lock Down Payment for all mortgages'));
  closeScenario();
  settle();
  const header = (name: string) => byLabel(`Edit ${name}`).closest('th')!.textContent;
  expect(header('Mortgage')).toContain('6% · 17 years · 30% down');
  expect(header('Mortgage 2')).toContain('4.5% · 17 years · 30% down');
  await clickAndLoadDetails(byLabel('View analysis for Mortgage 2'));
  expect(document.querySelector('dialog')?.textContent).toContain('annuity · 17 years');
  click(byLabel('Close scenario details'));
  deleteScenario('Mortgage');
  expect(header('Mortgage 2')).toContain('17 years');
  click(byLabel('Unlock Term for all mortgages'));
  expect(header('Mortgage 2')).toContain('4.5% · 25 years · 30% down');
  openScenario('Mortgage 2');
  expect(field('Term').readOnly).toBe(false);
  expect(field('Down Payment').readOnly).toBe(true);
});

it('limits rent growth to leases, shares discipline across kinds and rejects incomplete locks', () => {
  openScenario('Rent');
  edit('Rent Growth', '');
  expect(byLabel('Lock Rent Growth for all rentals')).toHaveProperty('disabled', true);
  edit('Rent Growth', '0');
  click(byLabel('Lock Rent Growth for all rentals'));
  openAdvanced();
  edit('Investment Discipline', '40');
  click(byLabel('Lock Investment Discipline for all scenarios'));
  openScenario('Cash');
  openAdvanced();
  expect(field('Investment Discipline').value).toBe('40');
  expect(field('Investment Discipline').readOnly).toBe(true);
  expect(field('Cash Discount').readOnly).toBe(false);
  click(scenarioEditor()!.querySelector('[aria-label="Unlock Investment Discipline for all scenarios"]')!);
  expect(field('Investment Discipline').value).toBe('100');
  addScenario('Rent');
  expect(field('Rent Growth').value).toBe('0');
  expect(field('Rent Growth').readOnly).toBe(true);
  expect(field('Rent').readOnly).toBe(false);
});

it('reopens rename for an empty name and allows cancelling permanent deletion', () => {
  openScenario('Mortgage');
  scenarioAction('Rename');
  edit('Scenario name', '');
  closeScenario();
  click(byText('button', 'Go to field'));
  expect(document.activeElement).toBe(field('Scenario name'));
  edit('Scenario name', 'Bank');
  closeScenario();
  removeFromComparison('Bank');
  click(byText('summary', 'Add scenario'));
  click(byLabel('Delete Bank permanently'));
  click(byText('button', 'Cancel'));
  click(byText('summary', 'Add scenario'));
  click(byText('button', 'Bank'));
  expect(headers()).toContain('Bank');
});

it('uses the housing color for payments across scenarios and distinguishes deposits from debt', () => {
  const row = comparisonHeading('Net Worth').closest('tr')!;
  expect(row.querySelector('.lucide-key-round')).toBeTruthy();
  for (const name of ['Rent', 'Mortgage']) {
    const chart = byLabel(`Help: ${name} monthly payments`);
    expect(chart.querySelector('path[stroke="var(--finance-housing)"]')).toBeTruthy();
    expect(chart.querySelector('circle')?.getAttribute('fill')).toBe('var(--finance-housing)');
    click(chart);
    const icon = document.querySelector('[role="tooltip"] .lucide-house');
    expect(icon?.getAttribute('style')).toContain('var(--finance-housing)');
  }
});

it('keeps the payment summary and gauge on the same month and resets on Escape', () => {
  const chart = byLabel('Help: Rent monthly payments');
  const press = (key: string) => act(() => {
    chart.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key }));
  });
  const tooltip = () => document.querySelector('[role="tooltip"]');
  click(chart);
  expect(tooltip()?.textContent).toContain('Month 1 · Rent');
  const initial = chart.textContent;
  for (let i = 0; i < 12; i++) press('ArrowRight');
  expect(tooltip()?.textContent).toContain('Month 13 · Rent');
  expect(chart.textContent).not.toBe(initial);
  press('Escape');
  expect(tooltip()).toBeNull();
  expect(chart.textContent).toBe(initial);
});

it('never rounds housing burden into a different risk band', () => {
  openScenario('Rent');
  for (const [rent, text] of [
    ['2989', '<30% · safe'], ['2990', '30.0% · moderate'],
    ['3989', '<40% · moderate'], ['3990', '40.0% · risky'],
  ]) {
    edit('Rent', rent); // Income 10,000 and insurance 10 per month.
    settle();
    const chart = byLabel('Help: Rent monthly payments');
    const [percentage, band] = text.split(' · ');
    expect(chart.textContent).toContain(percentage);
    click(chart);
    expect(document.querySelector('[role="tooltip"]')?.textContent?.toLowerCase()).toContain(band);
  }
});

it('flags a conflicting introductory period and allows unlocking immediately', () => {
  openScenario('Mortgage');
  openAdvanced();
  edit('Intro Period', '6');
  edit('Intro Rate', '2');
  addScenario('Mortgage');
  edit('Term', '5');
  click(byLabel('Lock Term for all mortgages'));
  expect(scenarioEditor()!.querySelector('footer')!.textContent).toMatch(/Mortgage: Enter Intro Period/);
  click(scenarioEditor()!.querySelector('[aria-label="Unlock Term for all mortgages"]')!);
  expect(scenarioEditor()!.querySelector('footer')!.textContent).toContain('Changes apply');
  openScenario('Mortgage');
  expect(field('Intro Period').value).toBe('6');
});

it('shares payment units between the comparison and timeline in both directions', () => {
  resetDemo();
  settle();
  const overview = byLabel('Monthly payment units').querySelectorAll('button');
  click(overview[1]);
  click(byLabel('Timeline metric').querySelectorAll('button')[1]);
  const timeline = byLabel('Timeline payment units').querySelectorAll('button');
  expect(timeline[1].getAttribute('aria-pressed')).toBe('true');
  expect(document.querySelector('[aria-labelledby="timeline-title"] [role="status"]')?.textContent).toContain(' pp');
  click(timeline[0]);
  expect(overview[0].getAttribute('aria-pressed')).toBe('true');
  expect(document.querySelector('[aria-label*="monthly payments in PLN over time"]')).toBeTruthy();
});

it('explains the same gap from the comparison, both sides and the month control', () => {
  resetDemo();
  settle();
  edit('Time Horizon', '10');
  settle();
  expect(comparisonHeading('Upfront cash').parentElement?.textContent).toContain(formatMoney(138000));
  expect(comparisonHeading('Monthly payments vs budget').closest('tr')?.textContent).not.toContain(formatMoney(3010));
  click(byLabel('Help: Rent monthly payments'));
  expect(document.querySelector('[role="tooltip"]')?.textContent).toContain(formatMoney(3010));
  expect(byLabel('Help: Home Equity')).toBeUndefined();
  click(byText('button', 'Capital & costs'));
  expect(byLabel('Help: Home Equity')).toBeTruthy();
  click(byText('button', 'Compare two'));
  const modal = byLabel('Compare two');
  expect(modal.textContent).toContain('Mortgage leads by ' + formatMoney(88515.06));
  click(byText('button', 'Month 53 · Mortgage takes the lead'));
  const slider = byLabel('Comparison month') as HTMLInputElement;
  expect(slider.value).toBe('53');
  edit(slider, '52');
  expect(modal.textContent).toContain('Rent leads by ' + formatMoney(453.89));
  click(byLabel('Swap scenarios'));
  expect(slider.value).toBe('52');
  expect(modal.textContent).toContain('+' + formatMoney(453.89));
  click(byText('button', 'Month 60 · Sale tax drops to zero for Mortgage'));
  expect(slider.value).toBe('60');
  click(byLabel('Close comparison'));
  expect(document.querySelector('dialog')).toBeNull();
});

it('never shows the previous estimate as a preview of invalid or pending terms', () => {
  resetDemo();
  settle();
  openScenario('Rent');
  expect(byLabel('Scenario preview').textContent).toContain(formatMoney(3010));
  edit('Rent', '-1');
  expect(byLabel('Scenario preview')).toBeUndefined();
  click(byText('button', 'Review highlighted field to update preview'));
  expect(document.activeElement).toBe(field('Rent'));
  edit('Rent', '3100');
  expect(byLabel('Scenario preview')).toBeUndefined();
  settle();
  expect(byLabel('Scenario preview').textContent).toContain(formatMoney(3110));
  closeScenario();
  edit('Savings', '1000');
  settle();
  expect(byText('button', 'Compare two')).toBeUndefined();
  expect(comparisonHeading('Monthly payments vs budget').closest('tr')?.querySelectorAll('td')).toHaveLength(2);
  expect(comparisonHeading('Monthly payments vs budget').closest('tr')?.textContent).not.toMatch(/invested|from portfolio/);
});

it('uses a single keyboard entry to explore the timeline and opens a persistent cell breakdown', () => {
  const table = exactTable();
  expect(table.querySelectorAll('td[tabindex="0"]')).toHaveLength(1);
  const first = table.tBodies[0].rows[0].cells[1];
  const next = table.tBodies[0].rows[1].cells[1];
  const press = (key: string) => act(() => {
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key }));
  });
  act(() => first.focus());
  press('ArrowDown');
  expect(document.activeElement).toBe(next);
  act(() => first.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })));
  expect(document.querySelector('[role="tooltip"]')?.textContent).toContain('Year 1');
  press('Escape');
  expect(document.querySelector('[role="tooltip"]')).toBeNull();
  press('Enter');
  expect(document.querySelector('dialog')?.textContent).toContain('Opening Net Worth');
  click(byLabel('Close breakdown'));
  expect(document.activeElement).toBe(next);
});

it('dismisses hover help on Escape without moving the current input focus', () => {
  act(() => field('Savings').focus());
  const hover = new Event('pointerover', { bubbles: true });
  Object.defineProperty(hover, 'pointerType', { value: 'mouse' });
  act(() => { byLabel('Help: Monthly Income').dispatchEvent(hover); });
  expect(document.querySelector('[role="tooltip"]')).toBeTruthy();
  act(() => { field('Savings').dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' })); });
  expect(document.querySelector('[role="tooltip"]')).toBeNull();
  expect(document.activeElement).toBe(field('Savings'));
});

it('shows opening and closing balances once at the two ends of a cumulative period', async () => {
  resetDemo();
  settle();
  await clickAndLoadDetails(byLabel('View analysis for Mortgage'));
  click(byText('button', 'Cumulative'));
  click(byLabel('Next period'));
  const start = inspectStep('Start Net Worth').tBodies[0];
  expect(start.rows).toHaveLength(1);
  expect(start.rows[0].cells[0].textContent).toBe('0');
  expect(start.rows[0].cells[4].textContent).toBe(formatMoney(150000));
  const end = inspectStep('End Net Worth').tBodies[0];
  expect(end.rows).toHaveLength(1);
  expect(end.rows[0].cells[0].textContent).toBe('24');
});
