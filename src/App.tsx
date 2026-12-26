import { Suspense, useState, useMemo, useEffect, useRef } from 'react';
import licenseUrl from '../LICENSE?url&no-inline';
import { Hero } from './components/Hero';
import { CalculatorWorkspace } from './components/CalculatorWorkspace';
import { Charts } from './components/Charts';
import { ScenarioDeepDive } from './components/LazyScenarioAnalysis';
import { runSimulation, validateInput } from './logic/engine';
import { restoreHiddenNumbers } from './config/draft';
import { POLAND_DEFAULTS } from './config/defaults';
import type { ScenarioId, SimulationInput } from './models/types';
import {
  BLOCKED_STATUS,
  INPUT_STORAGE_KEY,
  REMEMBER_STORAGE_KEY,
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
  lastNumbers: SimulationInput;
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
  const lastNumbers = useRef(boot.input);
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
  const [analysis, setAnalysis] = useState<{ id: ScenarioId; month: number; source: SimulationInput }>();
  const [timeUnit, setTimeUnit] = useState<'year' | 'month'>('year');

  function stopRemembering(status: string) {
    queue.current.cancel();
    setRemember(false);
    setSaved(false);
    preserve.current = false;
    if (undo.current) {
      undo.current.raw = null;
      undo.current.preserve = false;
      undo.current.notice = status;
    }
    setNotice(status);
  }

  useEffect(() => {
    const pendingWrites = queue.current;
    function storageChanged(event: StorageEvent) {
      if (event.key === REMEMBER_STORAGE_KEY && event.newValue === '0') stopRemembering(OPTED_OUT_STATUS);
    }
    window.addEventListener('storage', storageChanged);
    return () => {
      window.removeEventListener('storage', storageChanged);
      pendingWrites.cancel();
    };
  }, []);

  useEffect(() => {
    const store = storeRef.current;
    if (!store || !remember || hold || preserve.current || error) return;
    const snapshot = input;
    queue.current.schedule(() => {
      // A storage event can arrive after this queued callback.
      const preference = readRemember(store);
      if (preference === false) return stopRemembering(OPTED_OUT_STATUS);
      const result = preference === true ? writeInput(store, snapshot) : preference;
      if (result === true) {
        setSaved(true);
        setNotice(undefined);
      } else {
        setSaved(false);
        setNotice(result === 'invalid' ? 'Incomplete settings could not be saved.' : failureStatus(result));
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
    // Keep per-field fallbacks even if a different field is still incomplete.
    const incomplete = validateInput(next);
    lastNumbers.current = incomplete || error ? restoreHiddenNumbers(next, lastNumbers.current) : next;
    setInput(incomplete ? next : lastNumbers.current);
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
      stopRemembering(removed === true ? OPTED_OUT_STATUS : REMOVE_FAILED_STATUS);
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
    undo.current = { input, lastNumbers: lastNumbers.current, raw, preserve: preserve.current, dirty: dirty.current, notice };
    dirty.current = false;
    preserve.current = false;
    setHold(true);
    setSaved(false);
    setNotice(store ? undefined : BLOCKED_STATUS);
    lastNumbers.current = structuredClone(POLAND_DEFAULTS);
    setInput(lastNumbers.current);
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
    lastNumbers.current = snapshot.lastNumbers;
    setInput(snapshot.input);
    setNotice(snapshot.notice);
    const store = storeRef.current;
    if (remember && store) {
      const preference = readRemember(store);
      if (preference === false) return stopRemembering(OPTED_OUT_STATUS);
      try {
        if (preference !== true) throw new Error('Storage unavailable');
        if (store.getItem(INPUT_STORAGE_KEY) !== null) {
          preserve.current = true;
          setHold(true);
          setSaved(false);
          setNotice('Another tab saved new numbers. This draft is in memory only. Reload to see the saved numbers.');
          return;
        }
        if (snapshot.raw != null && (snapshot.preserve || !snapshot.dirty || validateInput(snapshot.input))) {
          store.setItem(INPUT_STORAGE_KEY, snapshot.raw);
          setHold(true);
          setSaved(!snapshot.preserve);
          return;
        }
      } catch {
        setHold(true);
        setSaved(false);
        setNotice(BLOCKED_STATUS);
        return;
      }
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
            status: notice ?? (remember && error ? 'Draft not saved. Fix the highlighted field.'
              : saved && remember ? SAVED_STATUS : undefined),
            saved: saved && remember && !notice && !error,
            resetStep,
            onRemember,
            onResetRequest: () => setResetStep('confirm'),
            onResetConfirm: confirmReset,
            onResetCancel: () => setResetStep(undo.current ? 'undo' : 'idle'),
            onUndo: undoReset,
          }}>
          {result && result.historyLength > 0 && <section aria-labelledby="timeline-title" className="work-panel space-y-3 p-4 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="timeline-title" className="text-base font-semibold">Timeline Analysis</h2>
              <div role="group" aria-label="Timeline scale" className="segments">
                {(['year', 'month'] as const).map(unit =>
                  <button key={unit} onClick={() => setTimeUnit(unit)} aria-pressed={timeUnit === unit}
                    className="segment">
                    {unit === 'year' ? 'Years' : 'Months'}
                  </button>)}
              </div>
            </div>
            {pending && <p className="text-sm text-caution">Previous results. {error ? 'Fix the highlighted field to update the timeline.' : 'Updating timeline…'}</p>}
            {debouncedInput && <Charts result={result} input={debouncedInput} timeUnit={timeUnit} exportDisabled={pending}
              onAnalysis={(id, month) => setAnalysis({ id, month, source: debouncedInput })} />}
            {analysis && debouncedInput && analysis.source === debouncedInput && <Suspense fallback={<p role="status">Loading analysis…</p>}>
              <ScenarioDeepDive previous={pending} input={debouncedInput} result={result}
                initialScenario={analysis.id} initialMonth={analysis.month} onClose={() => setAnalysis(undefined)} />
            </Suspense>}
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
