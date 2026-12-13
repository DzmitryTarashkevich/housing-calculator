import { useState, useMemo, useEffect, useRef } from 'react';
import licenseUrl from '../LICENSE?url&no-inline';
import { Hero } from './components/Hero';
import { InputPanel } from './components/InputPanel';
import { ComparisonBreakdown } from './components/ComparisonBreakdown';
import { Charts } from './components/Charts';
import { DetailedTable } from './components/DetailedTable';
import { ThemeToggle } from './components/ui/ThemeToggle';
import { runSimulation, validateInput } from './logic/engine';
import { POLAND_DEFAULTS } from './config/defaults';
import type { SimulationInput } from './models/types';
import {
  BLOCKED_STATUS,
  INPUT_STORAGE_KEY,
  NEWER_VERSION_STATUS,
  OPTED_OUT_STATUS,
  PREFERENCE_FAILED_STATUS,
  QUOTA_STATUS,
  REMOVE_FAILED_STATUS,
  SAVED_STATUS,
  UNREADABLE_STATUS,
  browserLocalStorage,
  createPersistQueue,
  loadInput,
  readRemember,
  removeInput,
  writeInput,
  writeRemember,
  type KeyValueStore,
} from './config/browserStore';

interface UndoSnapshot {
  input: SimulationInput;
  raw: string | null;
  preserve: boolean;
  dirty: boolean;
  notice?: string;
}

function failureStatus(failure: 'quota' | 'blocked') {
  return failure === 'quota' ? QUOTA_STATUS : BLOCKED_STATUS;
}

function readBoot(fallback: SimulationInput) {
  const store = browserLocalStorage();
  const empty = { store, input: fallback, remember: true, saved: false, hold: true, preserve: false, notice: undefined as string | undefined };
  if (!store) return { ...empty, notice: BLOCKED_STATUS };
  const preference = readRemember(store);
  if (preference === 'blocked' || preference === 'quota') return { ...empty, notice: failureStatus(preference) };
  if (!preference) {
    const removed = removeInput(store);
    return { ...empty, remember: false, notice: removed === true ? OPTED_OUT_STATUS : REMOVE_FAILED_STATUS };
  }
  const loaded = loadInput(store);
  if (loaded === 'blocked' || loaded === 'quota') return { ...empty, notice: failureStatus(loaded) };
  if (loaded.kind === 'empty') return empty;
  if (loaded.kind === 'preserved') {
    return {
      ...empty,
      preserve: true,
      notice: loaded.reason === 'newer' ? NEWER_VERSION_STATUS : UNREADABLE_STATUS,
    };
  }
  return { ...empty, input: loaded.input, saved: !loaded.migrated, hold: !loaded.migrated };
}

function App({ initialInput = POLAND_DEFAULTS }: { initialInput?: SimulationInput }) {
  const [boot] = useState(() => readBoot(initialInput));
  const storeRef = useRef<KeyValueStore | null>(boot.store);
  const queue = useRef(createPersistQueue());
  const dirty = useRef(false);
  const preserve = useRef(boot.preserve);
  const undo = useRef<UndoSnapshot | null>(null);
  const [input, setInput] = useState(boot.input);
  const [remember, setRemember] = useState(boot.remember);
  const [saved, setSaved] = useState(boot.saved);
  const [notice, setNotice] = useState(boot.notice);
  const [hold, setHold] = useState(boot.hold);
  const [resetStep, setResetStep] = useState<'idle' | 'confirm' | 'undo'>('idle');
  const error = validateInput(input);
  const [debouncedInput, setDebouncedInput] = useState<SimulationInput | null>(error ? null : input);
  const pending = debouncedInput !== input;
  const [timeUnit, setTimeUnit] = useState<'year' | 'month'>('year');

  useEffect(() => () => queue.current.cancel(), []);

  useEffect(() => {
    const store = storeRef.current;
    if (!store || !remember || hold || preserve.current || error) return;
    const snapshot = input;
    queue.current.schedule(() => {
      const result = writeInput(store, snapshot);
      if (result === true) {
        setSaved(true);
        setNotice(undefined);
      } else if (result !== 'invalid') {
        setSaved(false);
        setNotice(failureStatus(result));
      }
    });
  }, [input, remember, hold, error]);

  useEffect(() => {
    if (error || !pending) return;
    const timer = setTimeout(() => {
      setDebouncedInput(input);
    }, 300);

    return () => clearTimeout(timer);
  }, [input, error, pending]);

  function updateInput(next: SimulationInput) {
    if (!preserve.current) {
      dirty.current = true;
      setHold(false);
    }
    undo.current = null;
    setResetStep('idle');
    setInput(next);
  }

  function onRemember(next: boolean) {
    const store = storeRef.current;
    if (!store) {
      setSaved(false);
      setNotice(BLOCKED_STATUS);
      return;
    }
    if (next === remember) return;
    if (!next) {
      queue.current.cancel();
      const preference = writeRemember(store, false);
      if (preference !== true) {
        setNotice(preference === 'quota' ? QUOTA_STATUS : PREFERENCE_FAILED_STATUS);
        return;
      }
      const removed = removeInput(store);
      setRemember(false);
      setSaved(false);
      preserve.current = false;
      setNotice(removed === true ? OPTED_OUT_STATUS : REMOVE_FAILED_STATUS);
      return;
    }
    const preference = writeRemember(store, true);
    if (preference !== true) {
      setNotice(preference === 'quota' ? QUOTA_STATUS : PREFERENCE_FAILED_STATUS);
      return;
    }
    setRemember(true);
    if (!preserve.current) setNotice(undefined);
  }

  function confirmReset() {
    queue.current.cancel();
    const store = storeRef.current;
    let raw: string | null = null;
    if (store) {
      try {
        raw = store.getItem(INPUT_STORAGE_KEY);
      } catch {
        setSaved(false);
        setNotice(BLOCKED_STATUS);
        return;
      }
      const removed = removeInput(store);
      if (removed !== true) {
        setSaved(false);
        setNotice(failureStatus(removed));
        return;
      }
    }
    undo.current = { input, raw, preserve: preserve.current, dirty: dirty.current, notice };
    dirty.current = false;
    preserve.current = false;
    setHold(true);
    setSaved(false);
    setNotice(store ? undefined : BLOCKED_STATUS);
    setInput(structuredClone(POLAND_DEFAULTS));
    setResetStep('undo');
  }

  function undoReset() {
    const snapshot = undo.current;
    if (!snapshot) return;
    undo.current = null;
    setResetStep('idle');
    preserve.current = snapshot.preserve;
    dirty.current = snapshot.dirty;
    setInput(snapshot.input);
    setNotice(snapshot.notice);
    const store = storeRef.current;
    if (snapshot.preserve && store && snapshot.raw != null) {
      try {
        store.setItem(INPUT_STORAGE_KEY, snapshot.raw);
        setHold(true);
        setSaved(false);
      } catch {
        setHold(true);
        setSaved(false);
        setNotice(BLOCKED_STATUS);
      }
      return;
    }
    if (!snapshot.dirty && snapshot.raw != null && remember && store) {
      try {
        store.setItem(INPUT_STORAGE_KEY, snapshot.raw);
        setHold(true);
        setSaved(true);
        setNotice(undefined);
      } catch {
        setHold(true);
        setSaved(false);
        setNotice(BLOCKED_STATUS);
      }
      return;
    }
    setHold(!snapshot.dirty);
    setSaved(false);
  }

  const result = useMemo(() => debouncedInput && runSimulation(debouncedInput), [debouncedInput]);

  return (
    <div className="min-h-screen bg-gray-100 dark:bg-black text-gray-900 dark:text-gray-100 font-sans">
      <ThemeToggle />
      
      {/* Hero Section */}
      {result && <Hero result={result} />}

      {/* Main Calculator */}
      <main id="calculator" className="max-w-7xl mx-auto px-4 py-6 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Panel: Inputs */}
          <div className="min-w-0 lg:col-span-4 lg:h-[calc(100vh-8rem)] lg:sticky lg:top-24">
            <InputPanel
              input={input}
              onChange={updateInput}
              error={error}
              result={pending ? undefined : result ?? undefined}
              persistence={{
                remember,
                status: notice ?? (saved && remember ? SAVED_STATUS : undefined),
                saved: saved && remember && !notice,
                resetStep,
                onRemember,
                onResetRequest: () => setResetStep('confirm'),
                onResetConfirm: confirmReset,
                onResetCancel: () => setResetStep(undo.current ? 'undo' : 'idle'),
                onUndo: undoReset,
              }}
            />
          </div>

          {/* Right Panel: Results */}
          {result && debouncedInput && <div className="min-w-0 lg:col-span-8 space-y-6">
            {pending && (
              <p role="status" className="rounded-lg bg-amber-100 p-3 text-sm text-amber-900">
                Previous results — {error ? 'correct the input to recalculate.' : 'updating…'}
              </p>
            )}
            {/* Summary Cards with Breakdown */}
            <ComparisonBreakdown result={result} input={debouncedInput} horizonYears={debouncedInput.horizonYears} />
            
            {/* Timeline Analysis */}
            {result.historyLength > 0 && <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 space-y-8">
              <div className="flex justify-between items-center">
                <h3 className="text-xl font-semibold text-gray-900 dark:text-white">Timeline Analysis</h3>
                <div className="flex items-center gap-2 bg-gray-100 dark:bg-gray-900 rounded-lg p-1">
                  <button
                    onClick={() => setTimeUnit('year')}
                    className={`px-3 py-1.5 text-sm font-medium rounded transition-colors ${
                      timeUnit === 'year'
                        ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow'
                        : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                    }`}
                  >
                    Years
                  </button>
                  <button
                    onClick={() => setTimeUnit('month')}
                    className={`px-3 py-1.5 text-sm font-medium rounded transition-colors ${
                      timeUnit === 'month'
                        ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow'
                        : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                    }`}
                  >
                    Months
                  </button>
                </div>
              </div>
              
              {result.historyLength > 1 && <Charts result={result} timeUnit={timeUnit} />}
              <DetailedTable result={result} timeUnit={timeUnit} exportDisabled={pending} />
            </div>}
          </div>}
        </div>
      </main>
      <footer className="mx-auto max-w-7xl px-4 pb-6 text-sm text-gray-600 dark:text-gray-300 sm:px-6 lg:px-8">
        <p>© 2025–2026 Housing Calculator contributors. Provided without warranty.</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <a className="underline" href={licenseUrl}>GNU GPL v3</a>
          {import.meta.env.VITE_SOURCE_URL && <a className="underline" href={import.meta.env.VITE_SOURCE_URL}>
            Source for this build
          </a>}
          {import.meta.env.PROD && <>
            <a className="underline" href={`${import.meta.env.BASE_URL}third-party-licenses.txt`}>Third-party notices</a>
            <a className="underline" href={`${import.meta.env.BASE_URL}build-tool-notices.txt`}>Build tool notices</a>
          </>}
        </div>
      </footer>
    </div>
  );
}

export default App;
