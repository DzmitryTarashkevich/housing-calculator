import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { familyExample, planError, staticPlan } from '../../logic/planning';
import { AdvancedPlanning } from './AdvancedPlanning';

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  HTMLElement.prototype.scrollIntoView = vi.fn();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
function button(label: string) {
  const match = [...document.querySelectorAll('button')].find(b => b.textContent?.trim() === label);
  if (!match) throw new Error('Missing button ' + label);
  return match;
}
function click(label: string) { act(() => button(label).click()); }
function submit() {
  act(() => document.querySelector('dialog form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
}

describe('AdvancedPlanning', () => {
  it('applies the full family example even with a shorter projection', () => {
    const apply = vi.fn();
    act(() => root.render(<AdvancedPlanning plan={staticPlan(12000, 5000)} months={36} onApply={apply} onClose={vi.fn()} />));
    click('Try a family example');
    expect(document.body.textContent).toContain('Future example rules remain saved');
    expect([...document.querySelectorAll<HTMLInputElement>('input[type=text]')].map(e => e.value)).toContain('Child costs until age 22');
    submit();
    expect(apply).toHaveBeenCalledOnce();
    const result = apply.mock.calls[0][0];
    expect(result.events).toEqual(familyExample().events);
    expect(planError(result, 36)).toBeUndefined();
  });
  it('preserves future rules and supports keyboard navigation after horizon reduction', () => {
    const apply = vi.fn();
    const plan = familyExample();
    act(() => root.render(<AdvancedPlanning plan={plan} months={36} onApply={apply} onClose={vi.fn()} />));
    click('Months');
    const slider = document.querySelector<HTMLButtonElement>('[role=slider]')!;
    act(() => slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
    submit();
    expect(apply).toHaveBeenCalledOnce();
    expect(apply.mock.calls[0][0].events.slice(1)).toEqual(plan.events.slice(1));
  });
  it('cancels without applying and restores the draft after undoing the example', () => {
    const apply = vi.fn(), close = vi.fn();
    act(() => root.render(<AdvancedPlanning plan={staticPlan(12000, 5000)} months={300} onApply={apply} onClose={close} />));
    click('Try a family example');
    click('Undo example');
    click('Cancel');
    expect(close).toHaveBeenCalledOnce();
    expect(apply).not.toHaveBeenCalled();
  });
});
