import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import { POLAND_DEFAULTS } from './config/defaults';
import {
  INPUT_STORAGE_KEY,
  REMEMBER_STORAGE_KEY,
  THEME_STORAGE_KEY,
  BLOCKED_STATUS,
  NEWER_VERSION_STATUS,
  OPTED_OUT_STATUS,
  QUOTA_STATUS,
  SAVED_STATUS,
  UNREADABLE_STATUS,
} from './config/browserStore';
import { INPUT_SCHEMA_VERSION } from './models/types';
import { createTestInput } from './logic/testInput';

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

Object.assign(HTMLDialogElement.prototype, {
  showModal(this: HTMLDialogElement) { this.open = true; },
  close(this: HTMLDialogElement) { this.open = false; },
});

let storage: {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
  data: Map<string, string>;
};

function install(seed: Record<string, string> = {}, overrides: Partial<typeof storage> = {}) {
  const data = new Map(Object.entries(seed));
  storage = {
    data,
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: key => { data.delete(key); },
    ...overrides,
  };
  vi.stubGlobal('localStorage', storage);
}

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

function byText(tag: string, text: string) {
  return [...document.querySelectorAll(tag)].find(el => el.textContent?.trim() === text)!;
}

function rememberBox() {
  const label = [...container.querySelectorAll('label')].find(el => el.textContent?.includes('Remember on this device'));
  const input = label?.querySelector('input');
  if (!(input instanceof HTMLInputElement)) throw new Error('Missing remember switch');
  return input;
}

function flush(ms = 0) {
  act(() => { vi.advanceTimersByTime(ms); });
}

function remount(node: ReactNode = <App />) {
  act(() => root.unmount());
  root = createRoot(container);
  act(() => root.render(node));
}

function savedRaw() {
  return storage.getItem(INPUT_STORAGE_KEY);
}

function systemTheme(dark: boolean) {
  const media = Object.assign(new EventTarget(), { matches: dark });
  vi.stubGlobal('matchMedia', () => media);
  return (matches: boolean) => act(() => {
    media.matches = matches;
    media.dispatchEvent(new Event('change'));
  });
}

function chooseTheme(label: string) {
  const menu = container.querySelector('summary[aria-label^="Theme: "]');
  expect(menu).toBeTruthy();
  click(menu!);
  click(byText('button', label));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  install();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<App />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.documentElement.classList.remove('dark');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('follows changes to the system theme without saving an override on first visit', () => {
  install();
  const changeSystemTheme = systemTheme(true);
  remount();
  expect(document.documentElement.classList.contains('dark')).toBe(true);
  expect(storage.data.size).toBe(0);
  changeSystemTheme(false);
  expect(document.documentElement.classList.contains('dark')).toBe(false);
  expect(storage.data.size).toBe(0);
});

it('does not treat a legacy automatic theme value as an explicit preference', () => {
  install({ theme: 'light' });
  systemTheme(true);
  remount();
  expect(document.documentElement.classList.contains('dark')).toBe(true);
  expect(storage.getItem('theme')).toBe('light');
  expect(storage.getItem(THEME_STORAGE_KEY)).toBeNull();
});

it('remembers a manual theme across reloads and resumes following the system on request', () => {
  const changeSystemTheme = systemTheme(true);
  remount();
  chooseTheme('Light');
  expect(document.documentElement.classList.contains('dark')).toBe(false);
  expect(storage.getItem(THEME_STORAGE_KEY)).toBe('light');
  changeSystemTheme(false);
  changeSystemTheme(true);
  remount();
  expect(document.documentElement.classList.contains('dark')).toBe(false);

  chooseTheme('System');
  expect(storage.getItem(THEME_STORAGE_KEY)).toBeNull();
  expect(document.documentElement.classList.contains('dark')).toBe(true);
  changeSystemTheme(false);
  expect(document.documentElement.classList.contains('dark')).toBe(false);
});

it('does not write demo numbers on a fresh visit and saves a valid edit before the calculation pause', () => {
  flush(500);
  expect(savedRaw()).toBeNull();
  expect(container.textContent).not.toContain(SAVED_STATUS);
  expect(rememberBox().checked).toBe(true);
  edit('Savings', '424242');
  flush(0);
  expect(savedRaw()).toContain('424242');
  expect(container.textContent).toContain(SAVED_STATUS);
  expect(container.textContent).toContain('updating');
  remount(<App initialInput={structuredClone(POLAND_DEFAULTS)} />);
  expect(field('Savings').value).toBe('424242');
  expect(container.textContent).toContain(SAVED_STATUS);
});

it('remembers several scenarios, a renamed offer, a disabled lease and a property edit across remount', () => {
  edit('Savings', '424242');
  click(byText('summary', 'Add scenario'));
  click(byText('button', 'Add Cash'));
  const actions = document.querySelector('summary[aria-label="Actions for Cash"]')!;
  click(actions);
  click(byText('button', 'Move up'));
  click(actions);
  click(byText('button', 'Rename'));
  edit('Scenario name', 'Buyer');
  click(byText('button', 'Edit property'));
  edit('Price', '654321');
  const remove = container.querySelector('[aria-label="Remove Rent from comparison"]');
  expect(remove).toBeTruthy();
  click(remove!);
  flush(0);
  remount();
  const names = [...container.querySelectorAll('table[aria-label="Scenario comparison"] thead th[aria-label]')]
    .map(el => el.getAttribute('aria-label'));
  expect(names).toEqual(['Mortgage', 'Buyer']);
  expect(document.getElementById('scenario-editor')).toBeNull();
  click(byText('summary', 'Add scenario'));
  click(byText('button', 'Rent'));
  expect(container.querySelector('[aria-label="Edit Rent"]')).toBeTruthy();
  expect(document.getElementById('scenario-editor')).toBeNull();
  click(container.querySelector('[aria-label="Edit Buyer"]')!);
  click(byText('button', 'Edit property'));
  expect(field('Price').value).toBe('654321');
  expect(field('Savings').value).toBe('424242');
});

it('does not replace the last valid save with an incomplete draft', () => {
  edit('Savings', '424242');
  flush(0);
  edit('Savings', '');
  flush(500);
  expect(savedRaw()).toContain('424242');
  expect(savedRaw()).not.toContain('null');
  expect(container.textContent).not.toContain(SAVED_STATUS);
  expect(container.textContent).toContain('Draft not saved');
  remount();
  expect(field('Savings').value).toBe('424242');
});

it('removes saved numbers on opt-out, keeps the form, and stays off across reload and reset', () => {
  storage.setItem(THEME_STORAGE_KEY, 'dark');
  storage.setItem('unrelated', 'keep');
  edit('Savings', '424242');
  flush(0);
  click(rememberBox());
  expect(field('Savings').value).toBe('424242');
  expect(savedRaw()).toBeNull();
  expect(container.textContent).toContain(OPTED_OUT_STATUS);
  expect(container.textContent).not.toContain(SAVED_STATUS);
  flush(500);
  expect(savedRaw()).toBeNull();
  expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  expect(storage.getItem('unrelated')).toBe('keep');
  remount();
  expect(field('Savings').value).toBe(String(POLAND_DEFAULTS.user.initialSavings));
  expect(rememberBox().checked).toBe(false);
  click(byText('button', 'Reset'));
  click(byText('button', 'Reset demo data'));
  expect(rememberBox().checked).toBe(false);
  expect(storage.getItem(REMEMBER_STORAGE_KEY)).toBe('0');
  expect(savedRaw()).toBeNull();
  expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark');
});

it('saves the current form again when remembering is turned back on, but not untouched demo data', () => {
  edit('Savings', '424242');
  click(rememberBox());
  flush(500);
  expect(savedRaw()).toBeNull();
  click(rememberBox());
  flush(0);
  expect(savedRaw()).toContain('424242');
  remount();
  install();
  remount();
  flush(500);
  expect(savedRaw()).toBeNull();
  click(rememberBox());
  click(rememberBox());
  flush(500);
  expect(savedRaw()).toBeNull();
  expect(container.textContent).not.toContain(SAVED_STATUS);
});

it('asks before reset, clears only calculator numbers, and can undo', () => {
  storage.setItem(THEME_STORAGE_KEY, 'dark');
  storage.setItem('unrelated', 'keep');
  edit('Savings', '424242');
  flush(0);
  click(byText('button', 'Reset'));
  expect(field('Savings').value).toBe('424242');
  click(byText('button', 'Cancel'));
  expect(field('Savings').value).toBe('424242');
  expect(savedRaw()).toContain('424242');
  click(byText('button', 'Reset'));
  click(byText('button', 'Reset demo data'));
  expect(field('Savings').value).toBe(String(POLAND_DEFAULTS.user.initialSavings));
  expect(savedRaw()).toBeNull();
  expect(container.textContent).not.toContain(SAVED_STATUS);
  expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  expect(storage.getItem('unrelated')).toBe('keep');
  expect(rememberBox().checked).toBe(true);
  flush(500);
  expect(savedRaw()).toBeNull();
  click(byText('button', 'Undo reset'));
  flush(0);
  expect(field('Savings').value).toBe('424242');
  expect(savedRaw()).toContain('424242');
  expect(container.textContent).toContain(SAVED_STATUS);
  expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark');
});

it('cancels a pending save when the demo reset happens first', () => {
  edit('Savings', '424242');
  click(byText('button', 'Reset'));
  click(byText('button', 'Reset demo data'));
  flush(500);
  expect(savedRaw()).toBeNull();
  expect(field('Savings').value).toBe(String(POLAND_DEFAULTS.user.initialSavings));
  expect(container.textContent).not.toContain(SAVED_STATUS);
});

it('migrates a legacy payload on visit and keeps disabled status and savings', () => {
  act(() => root.unmount());
  const legacy = createTestInput();
  legacy.user.initialSavings = 111222;
  legacy.mortgage.enabled = false;
  install({ [INPUT_STORAGE_KEY]: JSON.stringify(legacy), [THEME_STORAGE_KEY]: 'dark' });
  root = createRoot(container);
  act(() => root.render(<App />));
  expect(field('Savings').value).toBe('111222');
  expect(container.querySelector('[aria-label="Edit Mortgage"]')).toBeNull();
  flush(0);
  const saved = JSON.parse(savedRaw()!);
  expect(saved.version).toBe(INPUT_SCHEMA_VERSION);
  expect(saved.input.user.initialSavings).toBe(111222);
  expect(saved.input.scenarios[0]).toMatchObject({ kind: 'mortgage', enabled: false });
  expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  remount();
  expect(field('Savings').value).toBe('111222');
  expect(container.querySelector('[aria-label="Edit Mortgage"]')).toBeNull();
  click(byText('summary', 'Add scenario'));
  expect(byText('button', 'Mortgage')).toBeTruthy();
});

it('leaves a newer or unreadable payload untouched until a deliberate reset', () => {
  act(() => root.unmount());
  const newer = JSON.stringify({ version: INPUT_SCHEMA_VERSION + 8, input: { keep: true } });
  install({ [INPUT_STORAGE_KEY]: newer, unrelated: 'keep' });
  root = createRoot(container);
  act(() => root.render(<App />));
  expect(container.textContent).toContain(NEWER_VERSION_STATUS);
  expect(container.textContent).not.toContain(SAVED_STATUS);
  edit('Savings', '424242');
  flush(500);
  expect(savedRaw()).toBe(newer);
  click(byText('button', 'Reset'));
  click(byText('button', 'Reset demo data'));
  expect(savedRaw()).toBeNull();
  expect(storage.getItem('unrelated')).toBe('keep');
  click(byText('button', 'Undo reset'));
  expect(savedRaw()).toBe(newer);
  expect(container.textContent).toContain(NEWER_VERSION_STATUS);

  const broken = '{';
  storage.setItem(INPUT_STORAGE_KEY, broken);
  remount();
  expect(container.textContent).toContain(UNREADABLE_STATUS);
  flush(500);
  expect(savedRaw()).toBe(broken);
  expect(container.textContent).not.toContain(SAVED_STATUS);
});

it('stays usable when saving is full or storage is blocked, without claiming success', () => {
  act(() => root.unmount());
  const data = new Map<string, string>([[THEME_STORAGE_KEY, 'dark'], ['unrelated', 'keep']]);
  install({}, {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => {
      if (key === THEME_STORAGE_KEY) { data.set(key, String(value)); return; }
      throw new DOMException('full', 'QuotaExceededError');
    },
    removeItem: key => { data.delete(key); },
  });
  storage.data = data;
  root = createRoot(container);
  act(() => root.render(<App />));
  edit('Savings', '424242');
  flush(0);
  expect(container.textContent).toContain(QUOTA_STATUS);
  expect(container.textContent).not.toContain(SAVED_STATUS);
  expect(field('Savings').value).toBe('424242');
  expect(data.get(THEME_STORAGE_KEY)).toBe('dark');
  expect(data.get(INPUT_STORAGE_KEY)).toBeUndefined();

  const removed: string[] = [];
  vi.stubGlobal('localStorage', {
    getItem(key: string) {
      if (key === THEME_STORAGE_KEY) return 'dark';
      throw new DOMException('denied', 'SecurityError');
    },
    setItem() { throw new DOMException('denied', 'SecurityError'); },
    removeItem(key: string) { removed.push(key); throw new DOMException('denied', 'SecurityError'); },
  });
  document.documentElement.classList.remove('dark');
  remount();
  expect(document.documentElement.classList.contains('dark')).toBe(true);
  expect(container.textContent).toContain(BLOCKED_STATUS);
  expect(container.textContent).not.toContain(SAVED_STATUS);
  expect(field('Savings')).toBeInstanceOf(HTMLInputElement);
  expect(removed).not.toContain(THEME_STORAGE_KEY);
  click(byText('button', 'Reset'));
  click(byText('button', 'Reset demo data'));
  expect(field('Savings').value).toBe(String(POLAND_DEFAULTS.user.initialSavings));
  expect(removed).not.toContain(THEME_STORAGE_KEY);
  expect(document.documentElement.classList.contains('dark')).toBe(true);
});

it('honors an opt-out from another tab before pending saves and later edits', () => {
  edit('Savings', '424242');
  flush(0);
  edit('Savings', '434343');
  storage.setItem(REMEMBER_STORAGE_KEY, '0');
  storage.removeItem(INPUT_STORAGE_KEY);
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', {
      key: REMEMBER_STORAGE_KEY, oldValue: null, newValue: '0',
    }));
  });
  edit('Savings', '444444');
  flush(500);
  expect(savedRaw()).toBeNull();
  expect(rememberBox().checked).toBe(false);
  expect(storage.getItem(REMEMBER_STORAGE_KEY)).toBe('0');
  remount();
  expect(rememberBox().checked).toBe(false);
  expect(field('Savings').value).toBe(String(POLAND_DEFAULTS.user.initialSavings));
});

it('restores the last valid save after clearing savings, resetting and undoing', () => {
  edit('Monthly Income', '18000');
  edit('Savings', '424242');
  flush(0);
  expect(savedRaw()).toContain('424242');
  edit('Savings', '');
  flush(500);
  click(byText('button', 'Reset'));
  click(byText('button', 'Reset demo data'));
  click(byText('button', 'Undo reset'));
  flush(500);
  remount();
  expect(field('Savings').value).toBe('424242');
  expect(field('Monthly Income').value).toBe('18000');
});

it('persists later edits and the last valid rent when an incomplete rent is removed', () => {
  click(container.querySelector('[aria-label="Edit Rent"]')!);
  edit('Rent', '2731');
  flush(0);
  edit('Rent', '');
  click(byText('button', 'Done'));
  click(container.querySelector('[aria-label="Remove Rent from comparison"]')!);
  edit('Savings', '454545');
  edit('Monthly Income', '19000');
  flush(500);
  remount();
  expect(field('Savings').value).toBe('454545');
  expect(field('Monthly Income').value).toBe('19000');
  expect(container.querySelector('[aria-label="Edit Rent"]')).toBeNull();
  click(byText('summary', 'Add scenario'));
  click(byText('button', 'Rent'));
  click(container.querySelector('[aria-label="Edit Rent"]')!);
  expect(field('Rent').value).toBe('2731');
});

it('does not overwrite a newer save from another tab on undo', () => {
  edit('Savings', '424242');
  flush(0);
  click(byText('button', 'Reset'));
  click(byText('button', 'Reset demo data'));
  const other = structuredClone(POLAND_DEFAULTS);
  other.user.initialSavings = 99000;
  const raw = JSON.stringify({ version: INPUT_SCHEMA_VERSION, input: other });
  storage.setItem(INPUT_STORAGE_KEY, raw);
  click(byText('button', 'Undo reset'));
  expect(field('Savings').value).toBe('424242');
  expect(container.textContent).toContain('Another tab saved new numbers');
  edit('Savings', '440000');
  flush(500);
  expect(savedRaw()).toBe(raw);
  remount();
  expect(field('Savings').value).toBe('99000');
});

it('restores a hidden numeric setting while another input is incomplete', () => {
  edit('Savings', '');
  click(container.querySelector('[aria-label="Edit Mortgage"]')!);
  click(byText('summary', 'Advanced'));
  const pmi = byText('label', 'PMI (Mortgage Insurance)').querySelector('input')!;
  click(pmi);
  edit('PMI Rate', '1.7');
  edit('PMI Rate', '');
  click(pmi);
  click(byText('button', 'Done'));
  edit('Savings', '321000');
  flush(0);
  remount();
  expect(field('Savings').value).toBe('321000');
  click(container.querySelector('[aria-label="Edit Mortgage"]')!);
  click(byText('summary', 'Advanced'));
  click(byText('label', 'PMI (Mortgage Insurance)').querySelector('input')!);
  expect(field('PMI Rate').value).toBe('1.7');
});

it('preserves locked values and individual terms through reload, reset and undo', () => {
  click(container.querySelector('[aria-label="Edit Mortgage"]')!);
  edit('Term', '15');
  click(document.querySelector('dialog [aria-label="Lock Term for all mortgages"]')!);
  click(byText('button', 'Done'));
  click(byText('summary', 'Add scenario'));
  click(byText('button', 'Add Mortgage'));
  edit('Interest Rate', '5');
  click(byText('button', 'Done'));
  flush(0);
  remount();
  expect(container.querySelector('[aria-label="Locked settings"]')?.textContent).toContain('15 yr');
  click(byText('button', 'Reset'));
  click(byText('button', 'Reset demo data'));
  expect(container.querySelector('[aria-label="Locked settings"]')).toBeNull();
  click(byText('button', 'Undo reset'));
  flush(0);
  remount();
  click(container.querySelector('[aria-label="Edit Mortgage 2"]')!);
  expect(field('Term').value).toBe('15');
  click(document.querySelector('dialog [aria-label="Unlock Term for all mortgages"]')!);
  expect(field('Term').value).toBe('25');
  expect(field('Interest Rate').value).toBe('5');
});
