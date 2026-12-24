import { useState, useMemo, useEffect, useRef } from 'react';
import licenseUrl from '../LICENSE?url&no-inline';
import { Hero } from './components/Hero';
import { CalculatorWorkspace } from './components/CalculatorWorkspace';
import { Charts } from './components/Charts';
import { DetailedTable } from './components/DetailedTable';
import { runSimulation, validateInput } from './logic/engine';
import { POLAND_DEFAULTS } from './config/defaults';
import type { ScenarioId, SimulationInput } from './models/types';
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
  const [selectedId, setSelectedId] = useState<ScenarioId>();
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
    setSelectedId(undefined);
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

  const calculated = useMemo(() => debouncedInput && runSimulation(debouncedInput), [debouncedInput]);
  const included = input.scenarios.filter(s => s.enabled);
  const result = calculated && included.length === calculated.scenarioList.length
    && included.every(s => calculated.availability[s.id]?.status && calculated.availability[s.id].status !== 'disabled')
    ? calculated : undefined;

  return (
    <div className="min-h-screen bg-canvas font-sans text-ink">
      <Hero result={pending ? undefined : result ?? undefined} />

      <main id="calculator" className="mx-auto max-w-[86rem] px-4 py-4 sm:px-6 lg:py-5">
        <CalculatorWorkspace input={input} onChange={updateInput} error={error}
          snapshot={result && debouncedInput ? { result, input: debouncedInput } : undefined}
          selectedId={selectedId} onSelect={setSelectedId}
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
          }}>
          {result && result.historyLength > 0 && <section aria-labelledby="timeline-title" className="work-panel space-y-5 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="timeline-title" className="text-base font-semibold">Timeline Analysis</h2>
              <div className="flex items-center gap-1 rounded-lg bg-soft p-1">
                {(['year', 'month'] as const).map(unit =>
                  <button key={unit} onClick={() => setTimeUnit(unit)} aria-pressed={timeUnit === unit}
                    className="control control-quiet aria-pressed:bg-panel aria-pressed:text-ink aria-pressed:shadow-xs">
                    {unit === 'year' ? 'Years' : 'Months'}
                  </button>)}
              </div>
            </div>
            {result.historyLength > 1 && <Charts result={result} timeUnit={timeUnit} />}
            <DetailedTable result={result} timeUnit={timeUnit} exportDisabled={pending} />
          </section>}
        </CalculatorWorkspace>
      </main>
      <footer className="mx-auto max-w-[86rem] px-4 pb-6 text-sm text-muted sm:px-6">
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
