import { useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { TermKey } from '../logic/lockedTerms';
import { newProperty, newScenario } from '../config/defaults';
import { displayNames } from '../config/constants';
import type { InputIssue, LockedTerms, PropertyId, PropertyInputs, Scenario, ScenarioId, ScenarioKind, SimulationInput } from '../models/types';
import { ComparisonBreakdown, type ComparisonSnapshot } from './ComparisonBreakdown';
import { InputPanel, type InputPersistence } from './InputPanel';
import { ScenarioEditor } from './ScenarioEditor';
import { InputIssueContext } from './ui/fieldIssue';
import { PaymentUnitContext } from './paymentUnit';
import type { PaymentUnit } from './overview/paymentData';

interface CalculatorWorkspaceProps {
  input: SimulationInput;
  onChange: (input: SimulationInput) => void;
  snapshot?: ComparisonSnapshot;
  error?: InputIssue;
  selectedId?: ScenarioId;
  onSelect: (id?: ScenarioId) => void;
  persistence: InputPersistence;
  children?: ReactNode;
}

function uniqueName(items: { name: string }[], base: string) {
  const names = new Set(items.map(s => s.name.trim()));
  let name = base;
  for (let n = 2; names.has(name); n++) name = `${base} ${n}`;
  return name;
}

function focusField(field: string) {
  const element = document.getElementById(field);
  if (!element) return;
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (parent instanceof HTMLDetailsElement && element !== parent.firstElementChild) parent.open = true;
  }
  element.focus({ preventScroll: true });
  element.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}

export function CalculatorWorkspace({ input, onChange, snapshot, error, selectedId, onSelect, persistence, children }: CalculatorWorkspaceProps) {
  const paymentUnit = useState<PaymentUnit>('money');
  const { scenarios, properties } = input;
  const index = scenarios.findIndex(s => s.id === selectedId);
  const selected = scenarios[index];
  const included = scenarios.filter(s => s.enabled);
  const visibleIndex = included.findIndex(s => s.id === selectedId);
  const counter = useRef(scenarios.length + 1);
  const current = snapshot?.input === input;

  function goTo(field: string, id?: ScenarioId) {
    if (id !== selectedId) flushSync(() => onSelect(id));
    focusField(field);
  }

  function closeEditor() {
    flushSync(() => onSelect());
    focusField(selected?.enabled ? `edit-scenario-${selectedId}` : 'add-scenario');
  }

  function nextId(prefix: string) {
    let id: string;
    do { id = `${prefix}${counter.current++}`; }
    while (scenarios.some(s => s.id === id) || properties.some(p => p.id === id));
    return id;
  }

  function add(kind: ScenarioKind, original?: Scenario) {
    const homes = kind !== 'rent' && !properties.length ? [newProperty(nextId('p'), 'Property 1')] : properties;
    const id = nextId('s');
    const item = original ? { ...structuredClone(original), id } : newScenario(kind, id, homes[0]?.id);
    item.name = uniqueName(scenarios, item.name || kind);
    const next = [...scenarios];
    next.splice(original ? scenarios.indexOf(original) + 1 : next.length, 0, item);
    flushSync(() => {
      onChange({ ...input, properties: homes, scenarios: next });
      onSelect(id);
    });
    focusField('scenario-editor-title');
  }

  function updateScenario(next: Scenario, homes = properties) {
    onChange({ ...input, properties: homes, scenarios: scenarios.map(s => s.id === next.id ? next : s) });
  }

  function toggleLock(key: TermKey) {
    if (input.lockedTerms?.[key] !== undefined) {
      const remaining = { ...input.lockedTerms };
      delete remaining[key];
      onChange({ ...input, lockedTerms: Object.keys(remaining).length ? remaining : undefined });
      return;
    }
    if (error || !selected?.enabled) return;
    const source: LockedTerms = selected;
    if (source[key] !== undefined) {
      onChange({ ...input, lockedTerms: { ...input.lockedTerms, [key]: source[key] } });
    }
  }

  function move(by: -1 | 1) {
    const neighbor = included[visibleIndex + by];
    if (visibleIndex < 0 || !neighbor) return;
    const next = [...scenarios];
    next.splice(scenarios.indexOf(neighbor), 0, ...next.splice(index, 1));
    onChange({ ...input, scenarios: next });
  }

  function toggleIncluded(scenario: Scenario) {
    flushSync(() => {
      updateScenario({ ...scenario, enabled: !scenario.enabled });
      if (scenario.enabled && scenario.id === selectedId) onSelect();
    });
    focusField(scenario.enabled ? 'add-scenario' : `edit-scenario-${scenario.id}`);
  }

  function deleteScenario(id: ScenarioId) {
    if (scenarios.length <= 1) return;
    flushSync(() => {
      onChange({ ...input, scenarios: scenarios.filter(s => s.id !== id) });
      if (id === selectedId) onSelect();
    });
    focusField('add-scenario');
  }

  function editProperty(id: PropertyId) {
    const price = `property-${id}-propertyPrice`;
    const summary = document.getElementById(`property-${id}-summary`);
    if (summary?.parentElement instanceof HTMLDetailsElement) summary.parentElement.open = true;
    goTo(document.getElementById(price) ? price : `property-${id}-summary`);
  }

  function addProperty(original?: PropertyInputs) {
    if (!selected || selected.kind === 'rent') return;
    const id = nextId('p');
    const name = uniqueName(properties, original ? `${original.name} copy` : 'Property');
    const home = original ? { ...structuredClone(original), id, name } : newProperty(id, name);
    flushSync(() => updateScenario({ ...selected, propertyId: id }, [...properties, home]));
    editProperty(id);
  }

  return <InputIssueContext.Provider value={error}>
    <div className="grid items-start gap-4 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-5">
      <InputPanel input={input} onChange={onChange} result={snapshot?.result} current={current} persistence={persistence} />
      <div className="min-w-0 space-y-4 lg:space-y-5">
        <PaymentUnitContext.Provider value={paymentUnit}>
          <ComparisonBreakdown input={input} snapshot={snapshot} selectedId={selected?.id} goTo={goTo}
            onEdit={id => goTo('scenario-editor-title', id)}
            onUnlock={toggleLock} onToggle={toggleIncluded} onDelete={deleteScenario}
            onAdd={add} />
          {children}
        </PaymentUnitContext.Provider>
      </div>
    </div>
    {selected && <ScenarioEditor result={current ? snapshot?.result : undefined} key={selected.id} scenario={selected} name={displayNames(selected.enabled ? included : scenarios)[selected.id]}
      locks={input.lockedTerms} onToggleLock={toggleLock} canLock={!error}
      properties={properties} index={visibleIndex} count={included.length}
      onChange={updateScenario} onClose={closeEditor} onMove={move} onDuplicate={() => add(selected.kind, selected)}
      onEditProperty={editProperty} onAddProperty={addProperty} />}
  </InputIssueContext.Provider>;
}
