import { migrateInput } from './migrateInput';
import { validateInput } from '../logic/engine';
import {
  INPUT_SCHEMA_VERSION,
  type LegacyInput,
  type SimulationInput,
} from '../models/types';

/** Stable across app versions. The schema version lives inside the envelope. */
export const INPUT_STORAGE_KEY = 'housing-calculator.input';
export const REMEMBER_STORAGE_KEY = 'housing-calculator.remember';
export const THEME_STORAGE_KEY = 'housing-calculator.theme';

export const SAVED_STATUS = 'Saved in this browser';
export const OPTED_OUT_STATUS = 'Not saved on this device';
export const NEWER_VERSION_STATUS = 'Saved numbers are from a newer version and were left unchanged.';
export const UNREADABLE_STATUS = 'Saved numbers could not be read and were left unchanged.';
export const BLOCKED_STATUS = 'This browser blocked saving. You can keep using the calculator.';
export const QUOTA_STATUS = "Couldn't save in this browser because storage is full.";
export const REMOVE_FAILED_STATUS = "Couldn't remove the saved numbers.";
export const PREFERENCE_FAILED_STATUS = "Couldn't change saving on this device.";

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type StoreError = 'blocked' | 'quota';

export type LoadedInput =
  | { kind: 'empty' }
  | { kind: 'ready'; input: SimulationInput; migrated: boolean }
  | { kind: 'preserved'; reason: 'newer' | 'unreadable' };

const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isSafeId(value: unknown): value is string {
  return typeof value === 'string' && ID_PATTERN.test(value) && !(value in Object.prototype);
}

function numbers(record: Record<string, unknown>, required: string[], optional: string[] = []) {
  return required.every(key => isFiniteNumber(record[key]))
    && optional.every(key => record[key] === undefined || isFiniteNumber(record[key]));
}

function flags(record: Record<string, unknown>, keys: string[]) {
  return keys.every(key => typeof record[key] === 'boolean');
}

function isMaintenance(value: unknown) {
  return isRecord(value) && Array.isArray(value.points) && value.points.every(point =>
    isRecord(point) && isFiniteNumber(point.ageYears) && isFiniteNumber(point.annualRate));
}

function isPrepayments(value: unknown) {
  return Array.isArray(value) && value.every(item =>
    isRecord(item) && isFiniteNumber(item.monthIndex) && isFiniteNumber(item.amount));
}

function isProperty(value: unknown) {
  if (!isRecord(value) || !isSafeId(value.id) || typeof value.name !== 'string' || !isMaintenance(value.maintenance)) return false;
  if (value.locationLabel !== undefined && typeof value.locationLabel !== 'string') return false;
  return numbers(value, [
    'propertyPrice', 'sizeSqm', 'hoaMonthly', 'buyClosingCostsPct', 'sellClosingCostsPct', 'moveInDelayMonths',
  ]);
}

function isMortgage(value: Record<string, unknown>) {
  return isSafeId(value.propertyId)
    && (value.paymentType === 'annuity' || value.paymentType === 'linear')
    && flags(value, ['pmiEnabled'])
    && isPrepayments(value.lumpSumPrepayments)
    && numbers(value, [
      'mortgageRateNominal', 'mortgageTermYears', 'downPaymentPct', 'extraMonthlyPrincipal',
      'ownerInsuranceYear', 'pmiRateAnnual', 'pmiCancelLtvThreshold',
    ], ['introductoryRate', 'introductoryTermYears']);
}

function isRent(value: Record<string, unknown>) {
  return numbers(value, [
    'renterInsuranceYear', 'initialMonthlyRent', 'rentInflationAnnual',
    'rentDepositMonths', 'rentAgentFeeMonths', 'depositReturnRate',
  ]);
}

function isScenario(value: unknown) {
  if (!isRecord(value) || !isSafeId(value.id) || typeof value.name !== 'string' || !flags(value, ['enabled'])) return false;
  if (!isFiniteNumber(value.investmentDiscipline)) return false;
  if (value.kind === 'mortgage') return isMortgage(value);
  if (value.kind === 'rent') return isRent(value);
  if (value.kind === 'cash') return isSafeId(value.propertyId) && numbers(value, ['cashDiscountPct']);
  return false;
}

function isStoredInput(value: unknown): value is SimulationInput {
  if (!isRecord(value) || !isFiniteNumber(value.horizonYears) || !isRecord(value.user) || !isRecord(value.macro)) return false;
  if (!isRecord(value.tax) || !isRecord(value.temporaryRent)) return false;
  if (!Array.isArray(value.properties) || !Array.isArray(value.scenarios)) return false;
  if (!numbers(value.user, ['initialSavings', 'monthlyNetIncome'], ['maxHousingBudget'])) return false;
  if (!numbers(value.macro, ['cpiAnnual', 'homeAppreciationAnnual', 'investmentReturnAnnualPreTax', 'taxDragTurnoverPct'])) return false;
  if (!numbers(value.temporaryRent, ['initialMonthlyRent', 'rentInflationAnnual'])) return false;
  if (value.tax.countryCode !== 'PL' && value.tax.countryCode !== 'OTHER') return false;
  if (value.tax.propertyTaxMode !== 'perSqm' && value.tax.propertyTaxMode !== 'pctOfPrice') return false;
  if (!flags(value.tax, ['mortgageInterestDeductionEnabled'])) return false;
  if (!numbers(value.tax, [
    'taxRateInvestments', 'capitalGainsTaxRate', 'capitalGainsExemptionAfterYears',
    'propertyTaxPerSqmYear', 'mortgageInterestDeductionRate',
  ], ['propertyTaxPctOfPrice', 'mortgageInterestDeductionCapYear'])) return false;
  if (!value.properties.every(isProperty) || !value.scenarios.every(isScenario)) return false;
  const properties = value.properties as { id: string }[];
  const scenarios = value.scenarios as { id: string; kind: string; propertyId?: string }[];
  const propertyIds = properties.map(property => property.id);
  const scenarioIds = scenarios.map(scenario => scenario.id);
  if (new Set(propertyIds).size !== propertyIds.length || new Set(scenarioIds).size !== scenarioIds.length) return false;
  return scenarios.every(scenario => scenario.kind === 'rent' || propertyIds.includes(scenario.propertyId ?? ''));
}

function storageError(error: unknown): StoreError {
  if (typeof error === 'object' && error !== null) {
    const name = 'name' in error ? error.name : '';
    const code = 'code' in error ? error.code : undefined;
    if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22) return 'quota';
  }
  return 'blocked';
}

function accept(value: unknown): { input: SimulationInput; migrated: boolean } | null {
  let candidate = value;
  let migrated = false;
  if (isRecord(value) && !('scenarios' in value) && 'property' in value && 'mortgage' in value && 'rent' in value) {
    try {
      candidate = migrateInput(value as unknown as LegacyInput);
      migrated = true;
    } catch {
      return null;
    }
  }
  if (!isStoredInput(candidate)) return null;
  try {
    if (validateInput(candidate)) return null;
  } catch {
    return null;
  }
  return { input: candidate, migrated };
}

export function browserLocalStorage(): KeyValueStore | null {
  try {
    const storage = window.localStorage;
    storage.getItem(REMEMBER_STORAGE_KEY);
    return {
      getItem: key => storage.getItem(key),
      setItem: (key, value) => storage.setItem(key, value),
      removeItem: key => storage.removeItem(key),
    };
  } catch {
    return null;
  }
}

export function readRemember(store: KeyValueStore): boolean | StoreError {
  try {
    return store.getItem(REMEMBER_STORAGE_KEY) !== '0';
  } catch (error) {
    return storageError(error);
  }
}

export function writeRemember(store: KeyValueStore, remember: boolean): true | StoreError {
  try {
    store.setItem(REMEMBER_STORAGE_KEY, remember ? '1' : '0');
    return true;
  } catch (error) {
    return storageError(error);
  }
}

export function loadInput(store: KeyValueStore): LoadedInput | StoreError {
  let raw: string | null;
  try {
    raw = store.getItem(INPUT_STORAGE_KEY);
  } catch (error) {
    return storageError(error);
  }
  if (raw == null) return { kind: 'empty' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { kind: 'preserved', reason: 'unreadable' };
  }
  if (!isRecord(parsed)) return { kind: 'preserved', reason: 'unreadable' };
  if ('version' in parsed) {
    if (typeof parsed.version !== 'number' || !Number.isInteger(parsed.version)) {
      return { kind: 'preserved', reason: 'unreadable' };
    }
    if (parsed.version > INPUT_SCHEMA_VERSION) return { kind: 'preserved', reason: 'newer' };
    if ((parsed.version !== 1 && parsed.version !== 2 && parsed.version !== INPUT_SCHEMA_VERSION) || !('input' in parsed)) {
      return { kind: 'preserved', reason: 'unreadable' };
    }
    const accepted = accept(parsed.input);
    if (!accepted || (parsed.version === 1 && accepted.input.lockedTerms !== undefined)
      || (parsed.version < 3 && accepted.input.user.plan !== undefined)) {
      return { kind: 'preserved', reason: 'unreadable' };
    }
    return { kind: 'ready', ...accepted };
  }
  const accepted = accept(parsed);
  return accepted
    ? { kind: 'ready', input: accepted.input, migrated: true }
    : { kind: 'preserved', reason: 'unreadable' };
}

export function writeInput(store: KeyValueStore, input: SimulationInput): true | StoreError | 'invalid' {
  if (!accept(input)) return 'invalid';
  try {
    store.setItem(INPUT_STORAGE_KEY, JSON.stringify({ version: INPUT_SCHEMA_VERSION, input }));
    return true;
  } catch (error) {
    return storageError(error);
  }
}

export function removeInput(store: KeyValueStore): true | StoreError {
  try {
    store.removeItem(INPUT_STORAGE_KEY);
    return true;
  } catch (error) {
    return storageError(error);
  }
}

/** Delay is one macrotask so reset and opt-out can cancel it before it recreates removed data. */
export function createPersistQueue() {
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    schedule(run: () => void) {
      const ticket = ++generation;
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = undefined;
        if (ticket !== generation) return;
        run();
      }, 0);
    },
    cancel() {
      generation += 1;
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    },
  };
}
