import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { migrateInput } from '../../config/migrateInput';
import { runSimulation } from '../../logic/engine';
import { createTestInput } from '../../logic/testInput';
import { displayNames, scenarioColor } from '../../config/constants';
import { timelineRank } from '../../logic/timeline';
import { PaymentUnitContext } from '../paymentUnit';
import type { PaymentUnit } from '../overview/paymentData';
import { Charts } from '../Charts';

let root: Root;
let host: HTMLDivElement;
const input = migrateInput(createTestInput());
const result = runSimulation(input);
const onAnalysis = vi.fn();

function TestCharts({ data = result, timeUnit = 'year' }: { data?: typeof result; timeUnit?: 'year' | 'month' }) {
  const unit = useState<PaymentUnit>('money');
  return <PaymentUnitContext.Provider value={unit}>
    <Charts result={data} input={input} timeUnit={timeUnit} onAnalysis={onAnalysis}/>
  </PaymentUnitContext.Provider>;
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) { this.open = true; },
    close(this: HTMLDialogElement) { this.open = false; },
  });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<TestCharts/>));
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  onAnalysis.mockReset();
});

function key(key: string) {
  act(() => { document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key })); });
}

it('moves through the optional exact table with arrows and opens a persistent breakdown', () => {
  (host.querySelector('details') as HTMLDetailsElement).open = true;
  const table = host.querySelector('details table') as HTMLTableElement;
  const first = table.tBodies[0].rows[0].cells[1];
  const next = table.tBodies[0].rows[1].cells[1];
  expect(table.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
  act(() => first.focus());
  key('ArrowDown');
  expect(document.activeElement).toBe(next);
  key('Enter');
  expect(document.querySelector('dialog')?.textContent).toContain('Opening Net Worth');
  const close = document.querySelector('[aria-label="Close breakdown"]') as HTMLButtonElement;
  act(() => close.click());
  expect(document.activeElement).toBe(next);
});

it('changes the gap background halfway between month centres and leaves ties and missing comparisons blank', () => {
  const data = structuredClone(result);
  const [a, b] = data.scenarioList;
  data.scenarioList = [a, b];
  data.historyLength = 6;
  data.scenarios[a.id]!.netWorth = [20, 20, 10, 10, 20, 20];
  data.scenarios[b.id]!.netWorth = [10, 10, 20, 10, 10];
  data.scenarios[a.id]!.sunkCosts = [0, 10, 20, 30, 40, 50];
  data.scenarios[b.id]!.sunkCosts = [0, 20, 25, 26, 28];
  act(() => root.render(<TestCharts data={data}/>));
  const gap = host.querySelector('[aria-label="Scenario gap"]')!;
  const bands = () => [...gap.querySelectorAll('[aria-label="Leader background"] rect')];
  const left = Number(gap.querySelector('line')!.getAttribute('x1'));
  const step = (Number(gap.querySelector('line')!.getAttribute('x2')) - left) / 5;
  function check(index: number, id: string, start: number, end: number) {
    const rect = bands()[index];
    expect(rect.getAttribute('fill')).toBe(scenarioColor(id));
    expect(Number(rect.getAttribute('x'))).toBeCloseTo(left + start * step);
    expect(Number(rect.getAttribute('width'))).toBeCloseTo((end - start) * step);
  }
  expect(bands()).toHaveLength(3);
  check(0, a.id, 0, 1.5);
  check(1, b.id, 1.5, 2.5);
  check(2, a.id, 3.5, 4.5);
  const mode = host.querySelector<HTMLSelectElement>('[aria-label="Show on timeline"]')!;
  act(() => {
    mode.value = 'pair';
    mode.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const tabs = host.querySelectorAll<HTMLButtonElement>('[aria-label="Timeline metric"] button');
  act(() => tabs[2].click());
  expect(bands()).toHaveLength(2);
  check(0, a.id, 0.5, 2.5);
  check(1, b.id, 2.5, 4.5);
  expect(gap.textContent).toContain('Month 3 · ' + displayNames(data.scenarioList)[b.id] + ' leads');
});

it('keeps the data scale when the risky threshold is above the chart', () => {
  const data = structuredClone(result);
  data.schedule.income.fill(100000);
  act(() => root.render(<TestCharts data={data}/>));
  act(() => host.querySelectorAll<HTMLButtonElement>('[aria-label="Timeline metric"] button')[1].click());
  const scale = () => host.querySelector('svg[role="img"]')!.textContent;
  const before = scale();
  act(() => host.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
  expect(scale()).toBe(before);
  expect(host.querySelector('[aria-label="Housing burden zones"] rect')?.getAttribute('height')).toBe('0');
});

it('steps burden zones with income in PLN, keeps percentage thresholds fixed and skips zero income', () => {
  const data = structuredClone(result);
  data.schedule.budget.fill(5000);
  data.schedule.income.fill(10000);
  data.schedule.income[2] = 12000;
  data.schedule.income[3] = 0;
  act(() => root.render(<TestCharts data={data}/>));
  const gap = () => host.querySelector('[aria-label="Scenario gap"]');
  expect(gap()?.textContent).toContain('Net worth lead');
  const bands = () => [...host.querySelectorAll('[aria-label="Housing burden zones"] g')];
  expect(bands()).toHaveLength(0);
  const tabs = host.querySelectorAll<HTMLButtonElement>('[aria-label="Timeline metric"] button');
  act(() => tabs[1].click());
  expect(bands()).toHaveLength(0);
  expect(gap()).toBeNull();
  const curves = () => [...host.querySelectorAll('svg[role="img"] path')].map(path => path.getAttribute('d'));
  expect(curves().length).toBeGreaterThan(0);
  const pln = curves();
  const toggle = host.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  expect(toggle.checked).toBe(false);
  act(() => toggle.click());
  expect(curves()).toEqual(pln);
  expect(host.querySelector('[aria-label="Housing burden zones"] path')).toBeNull();
  const safeHeight = (index: number) => Number(bands()[index].lastElementChild!.getAttribute('height'));
  expect(bands()).toHaveLength(3);
  expect(safeHeight(1) / safeHeight(0)).toBeCloseTo(1.2);
  expect(Number(bands()[1].firstElementChild!.getAttribute('height'))).toBeGreaterThan(0);
  act(() => host.querySelectorAll<HTMLButtonElement>('[aria-label="Timeline payment units"] button')[1].click());
  expect(gap()).toBeNull();
  const percent = curves();
  expect(bands()).toHaveLength(2);
  expect(safeHeight(0)).toBe(safeHeight(1));
  expect(Number(bands()[0].firstElementChild!.getAttribute('height'))).toBeGreaterThan(0);
  expect(Number(bands()[0].children[1].getAttribute('height'))).toBeCloseTo(safeHeight(0) / 3);
  act(() => toggle.click());
  expect(curves()).toEqual(percent);
  expect(bands()).toHaveLength(0);
  act(() => toggle.click());
  act(() => tabs[2].click());
  expect(gap()?.textContent).toContain('Sunk cost gap');
  expect(bands()).toHaveLength(0);
});

it('switches payment units within one timeline tab and keeps the selected month', () => {
  const tabs = [...host.querySelectorAll<HTMLButtonElement>('[aria-label="Timeline metric"] button')];
  expect(tabs.map(button => button.textContent)).toEqual(['Net worth', 'Monthly payments', 'Sunk costs']);
  act(() => tabs[1].click());
  act(() => host.querySelector<HTMLButtonElement>('[aria-label="Next month"]')!.click());
  const units = [...host.querySelectorAll<HTMLButtonElement>('[aria-label="Timeline payment units"] button')];
  expect(units[0].getAttribute('aria-pressed')).toBe('true');
  expect(host.querySelector('[role="status"]')?.textContent).toContain('zł');
  act(() => units[1].click());
  expect(tabs[1].getAttribute('aria-pressed')).toBe('true');
  expect(host.querySelector('[aria-label="Selected month"]')?.getAttribute('aria-valuetext')).toBe('Month 2');
  expect(host.querySelector('[role="status"]')?.textContent).toContain(' pp');
  act(() => units[0].click());
  expect(host.querySelector('[role="status"]')?.textContent).toContain('zł');
});

it('opens a selected metric and links to the scenario analysis at the selected month', () => {
  const next = host.querySelector('[aria-label="Next month"]') as HTMLButtonElement;
  act(() => next.click());
  const metric = host.querySelector('button[aria-label*="Monthly payments · Month 1"]') as HTMLButtonElement;
  expect(metric).toBeTruthy();
  act(() => metric.click());
  const dialog = document.querySelector('dialog')!;
  expect(dialog.textContent).toContain('Housing payments');
  const link = [...dialog.querySelectorAll('button')].find(b => b.textContent?.includes('View analysis'))!;
  act(() => link.click());
  expect(onAnalysis).toHaveBeenCalledWith(result.scenarioList[0].id, 1);
});

it('excludes a stopped scenario from the selected-month leader', () => {
  const partial = structuredClone(result);
  const a = partial.scenarioList[0].id;
  for (const values of Object.values(partial.scenarios[a]!)) values.splice(2);
  partial.availability[a] = { status: 'shortfall', month: 2, required: 100, missing: 50 };
  act(() => root.render(<TestCharts data={partial} timeUnit="month"/>));
  const next = host.querySelector('[aria-label="Next month"]') as HTMLButtonElement;
  act(() => { next.click(); });
  act(() => { next.click(); });
  const names = displayNames(partial.scenarioList);
  const remaining = partial.scenarioList.map(s => s.id).filter(id => id !== a);
  const rank = timelineRank(partial, remaining, 'netWorth', 2);
  expect(rank.entries.map(e => e.id)).not.toContain(a);
  expect(host.querySelector('[role="status"]')?.textContent).not.toContain(names[a]);
  expect(host.querySelector('[role="status"]')?.textContent).toContain(names[rank.first!.id]);
});
