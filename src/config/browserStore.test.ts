import { familyExample } from '../logic/planning';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { INPUT_SCHEMA_VERSION, type SimulationInput } from '../models/types';
import { POLAND_DEFAULTS } from './defaults';
import { migrateInput } from './migrateInput';
import { createTestInput } from '../logic/testInput';
import {
  INPUT_STORAGE_KEY,
  REMEMBER_STORAGE_KEY,
  createPersistQueue,
  loadInput,
  readRemember,
  removeInput,
  writeInput,
  writeRemember,
  type KeyValueStore,
  type LoadedInput,
  type StoreError,
} from './browserStore';

function ready(result: LoadedInput | StoreError) {
  if (typeof result === 'string' || result.kind !== 'ready') throw new Error('expected ready input');
  return result;
}

function preserved(result: LoadedInput | StoreError) {
  if (typeof result === 'string' || result.kind !== 'preserved') throw new Error('expected preserved input');
  return result;
}

function memoryStore(seed: Record<string, string> = {}): KeyValueStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(seed));
  return {
    data,
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: key => { data.delete(key); },
  };
}

function sample(): SimulationInput {
  const input = structuredClone(POLAND_DEFAULTS);
  const second = structuredClone(input.properties[0]);
  second.id = 'p2';
  second.name = 'Second';
  second.locationLabel = 'Synthetic';
  input.properties.push(second);
  const cash = structuredClone(input.scenarios[0]);
  input.scenarios = [
    { ...input.scenarios[1], enabled: false },
    { ...cash, id: 'cash-b', kind: 'cash', name: 'Buyer', propertyId: 'p2', cashDiscountPct: 0.02 },
    input.scenarios[0],
  ];
  input.user.maxHousingBudget = 0;
  return input;
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('round-trips scenarios, property links, order, a fixed zero budget and disabled offers', () => {
  const store = memoryStore({ theme: 'dark', unrelated: 'keep' });
  const input = sample();
  (input as SimulationInput & { marker?: string }).marker = 'keep-me';
  expect(writeInput(store, input)).toBe(true);
  const loaded = loadInput(store);
  expect(loaded).toEqual({ kind: 'ready', input, migrated: false });
  expect(JSON.parse(store.getItem(INPUT_STORAGE_KEY)!).version).toBe(INPUT_SCHEMA_VERSION);
  expect(store.getItem('theme')).toBe('dark');
  expect(store.getItem('unrelated')).toBe('keep');
  expect(store.getItem(REMEMBER_STORAGE_KEY)).toBeNull();
});

it('keeps Auto and an explicit zero as different budget modes', () => {
  const auto = structuredClone(POLAND_DEFAULTS);
  delete auto.user.maxHousingBudget;
  const store = memoryStore();
  expect(writeInput(store, auto)).toBe(true);
  expect(ready(loadInput(store)).input.user.maxHousingBudget).toBeUndefined();
  const fixed = structuredClone(auto);
  fixed.user.maxHousingBudget = 0;
  expect(writeInput(store, fixed)).toBe(true);
  expect(ready(loadInput(store)).input.user.maxHousingBudget).toBe(0);
});

it('migrates a legacy object with the existing converter and does not replace it until a later write', () => {
  const legacy = createTestInput();
  legacy.mortgage.enabled = false;
  legacy.user.initialSavings = 111222;
  delete legacy.user.maxHousingBudget;
  (legacy.mortgage as typeof legacy.mortgage & { bankNote?: string }).bankNote = 'kept';
  const raw = JSON.stringify(legacy);
  const store = memoryStore({ [INPUT_STORAGE_KEY]: raw, theme: 'dark' });
  expect(loadInput(store)).toEqual({ kind: 'ready', input: migrateInput(legacy), migrated: true });
  expect(store.getItem(INPUT_STORAGE_KEY)).toBe(raw);
  expect(store.getItem('theme')).toBe('dark');
  const loaded = ready(loadInput(store));
  expect(writeInput(store, loaded.input)).toBe(true);
  const saved = ready(loadInput(store));
  expect(saved.migrated).toBe(false);
  expect(saved.input.scenarios.map(s => s.kind)).toEqual(['mortgage', 'rent', 'cash']);
  expect(saved.input.scenarios[0]).toMatchObject({ enabled: false, bankNote: 'kept' });
  expect(saved.input.user).toMatchObject({ initialSavings: 111222 });
  expect(saved.input.user.maxHousingBudget).toBeUndefined();
});

it('migrates a legacy object stored inside a current envelope', () => {
  const legacy = createTestInput();
  const raw = JSON.stringify({ version: INPUT_SCHEMA_VERSION, input: legacy });
  const store = memoryStore({ [INPUT_STORAGE_KEY]: raw });
  expect(loadInput(store)).toEqual({ kind: 'ready', input: migrateInput(legacy), migrated: true });
  expect(store.getItem(INPUT_STORAGE_KEY)).toBe(raw);
});

it('does not overwrite a newer version, malformed JSON or an invalid payload', () => {
  const cases = [
    JSON.stringify({ version: INPUT_SCHEMA_VERSION + 1, input: { keep: true } }),
    '{',
    JSON.stringify({ version: INPUT_SCHEMA_VERSION, input: { scenarios: [] } }),
    JSON.stringify({ version: '1', input: sample() }),
  ];
  for (const raw of cases) {
    const store = memoryStore({ [INPUT_STORAGE_KEY]: raw, theme: 'light' });
    const loaded = preserved(loadInput(store));
    expect(loaded.reason).toBe(raw.includes(`"version":${INPUT_SCHEMA_VERSION + 1}`) ? 'newer' : 'unreadable');
    expect(store.getItem(INPUT_STORAGE_KEY)).toBe(raw);
    expect(store.getItem('theme')).toBe('light');
    expect(writeInput(store, sample())).toBe(true);
  }
});

it('rejects duplicate ids, prototype ids, broken property links, enums and non-finite numbers without writing', () => {
  const store = memoryStore({ [INPUT_STORAGE_KEY]: 'original', theme: 'dark' });
  const base = sample();
  const invalid: SimulationInput[] = [];
  const duplicated = structuredClone(base);
  duplicated.scenarios[2] = { ...duplicated.scenarios[2], id: duplicated.scenarios[0].id };
  invalid.push(duplicated);
  const prototypeId = structuredClone(base);
  prototypeId.scenarios[0] = { ...prototypeId.scenarios[0], id: 'constructor' };
  invalid.push(prototypeId);
  const missingHome = structuredClone(base);
  const buyer = missingHome.scenarios.find(s => s.kind === 'cash');
  if (buyer?.kind !== 'cash') throw new Error('expected a buyer');
  buyer.propertyId = 'missing';
  invalid.push(missingHome);
  const badKind = structuredClone(base) as SimulationInput;
  (badKind.scenarios[0] as { kind: string }).kind = 'lease';
  invalid.push(badKind);
  const badNumber = structuredClone(base);
  badNumber.user.initialSavings = Number.POSITIVE_INFINITY;
  invalid.push(badNumber);
  const badEnum = structuredClone(base);
  const mortgage = badEnum.scenarios.find(s => s.kind === 'mortgage');
  if (!mortgage || mortgage.kind !== 'mortgage') throw new Error('expected a mortgage');
  mortgage.paymentType = 'interest-only' as 'annuity';
  invalid.push(badEnum);
  for (const input of invalid) {
    expect(writeInput(store, input), JSON.stringify(input.scenarios.map(s => s.id))).toBe('invalid');
    expect(store.getItem(INPUT_STORAGE_KEY)).toBe('original');
  }
  expect(store.getItem('theme')).toBe('dark');
  expect(preserved(loadInput(memoryStore({ [INPUT_STORAGE_KEY]: JSON.stringify({ version: 1, input: duplicated }) }))).reason).toBe('unreadable');
});

it('removes only the calculator input and keeps the remember preference, theme and other keys', () => {
  const store = memoryStore({
    [INPUT_STORAGE_KEY]: 'secret',
    [REMEMBER_STORAGE_KEY]: '0',
    theme: 'dark',
    unrelated: 'keep',
  });
  expect(removeInput(store)).toBe(true);
  expect(store.getItem(INPUT_STORAGE_KEY)).toBeNull();
  expect(store.getItem(REMEMBER_STORAGE_KEY)).toBe('0');
  expect(store.getItem('theme')).toBe('dark');
  expect(store.getItem('unrelated')).toBe('keep');
  expect(readRemember(store)).toBe(false);
});

it('treats a missing remember flag as on and keeps an unknown flag from deleting data', () => {
  expect(readRemember(memoryStore())).toBe(true);
  const store = memoryStore({ [REMEMBER_STORAGE_KEY]: 'later', [INPUT_STORAGE_KEY]: 'keep' });
  expect(readRemember(store)).toBe(true);
  expect(store.getItem(INPUT_STORAGE_KEY)).toBe('keep');
  expect(writeRemember(store, false)).toBe(true);
  expect(store.getItem(REMEMBER_STORAGE_KEY)).toBe('0');
  expect(writeRemember(store, true)).toBe(true);
  expect(readRemember(store)).toBe(true);
});

it('reports quota and blocked storage instead of success', () => {
  const quota = memoryStore();
  quota.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
  expect(writeInput(quota, sample())).toBe('quota');
  expect(writeRemember(quota, false)).toBe('quota');
  const blocked = memoryStore();
  blocked.getItem = () => { throw new DOMException('denied', 'SecurityError'); };
  blocked.removeItem = () => { throw new Error('denied'); };
  expect(loadInput(blocked)).toBe('blocked');
  expect(readRemember(blocked)).toBe('blocked');
  expect(removeInput(blocked)).toBe('blocked');
  const code22 = memoryStore();
  code22.setItem = () => {
    const error = new Error('full');
    Object.assign(error, { code: 22 });
    throw error;
  };
  expect(writeInput(code22, POLAND_DEFAULTS)).toBe('quota');
});

it('drops a cancelled pending write so a later delete is not recreated', () => {
  const store = memoryStore({ theme: 'dark' });
  const queue = createPersistQueue();
  queue.schedule(() => { writeInput(store, sample()); });
  queue.cancel();
  removeInput(store);
  vi.advanceTimersByTime(50);
  expect(store.getItem(INPUT_STORAGE_KEY)).toBeNull();
  expect(store.getItem('theme')).toBe('dark');
  queue.schedule(() => { writeInput(store, POLAND_DEFAULTS); });
  vi.advanceTimersByTime(0);
  expect(loadInput(store)).toMatchObject({ kind: 'ready', migrated: false });
});

it('keeps two stores independent', () => {
  const first = memoryStore();
  const second = memoryStore();
  expect(writeInput(first, sample())).toBe(true);
  expect(loadInput(second)).toEqual({ kind: 'empty' });
});

it('opens v1 without rewriting it, then round-trips locks separately from the original values', () => {
  const input = sample();
  const raw = JSON.stringify({ version: 1, input });
  const store = memoryStore({ [INPUT_STORAGE_KEY]: raw });
  expect(ready(loadInput(store)).input).toEqual(input);
  expect(store.getItem(INPUT_STORAGE_KEY)).toBe(raw);
  input.lockedTerms = { mortgageRateNominal: 0, investmentDiscipline: 0.6, paymentType: 'linear' };
  expect(writeInput(store, input)).toBe(true);
  expect(ready(loadInput(store)).input).toEqual(input);
  for (const lockedTerms of [{ propertyId: 'p2' }, { rentInflationAnnual: -2 }, { paymentType: 'other' }, null, []]) {
    const bad = JSON.stringify({ version: INPUT_SCHEMA_VERSION, input: { ...input, lockedTerms } });
    store.setItem(INPUT_STORAGE_KEY, bad);
    expect(preserved(loadInput(store)).reason).toBe('unreadable');
    expect(store.getItem(INPUT_STORAGE_KEY)).toBe(bad);
  }
});

it('keeps v2 budgets intact, saves monthly plans and preserves invalid stored schedules', () => {
  const input = sample();
  const raw = JSON.stringify({ version: 2, input });
  const store = memoryStore({ [INPUT_STORAGE_KEY]: raw });
  expect(ready(loadInput(store)).input).toEqual(input);
  expect(store.getItem(INPUT_STORAGE_KEY)).toBe(raw);
  const plan = familyExample();
  Object.assign(input.user, { plan, monthlyNetIncome: plan.income, maxHousingBudget: plan.amounts[0] });
  expect(writeInput(store, input)).toBe(true);
  expect(ready(loadInput(store)).input).toEqual(input);
  plan.events[0].start = -1;
  const invalid = JSON.stringify({ version: INPUT_SCHEMA_VERSION, input });
  store.setItem(INPUT_STORAGE_KEY, invalid);
  expect(preserved(loadInput(store)).reason).toBe('unreadable');
  expect(store.getItem(INPUT_STORAGE_KEY)).toEqual(invalid);
});
