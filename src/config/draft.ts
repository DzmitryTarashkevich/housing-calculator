import type { SimulationInput } from '../models/types';

// Empty number inputs produce NaN. When a field stops applying (e.g. hiding
// a lease or switching off PMI), do not let that draft block unrelated saves.
// The UI keeps showing the draft until all applicable fields are complete.
export function restoreHiddenNumbers(next: SimulationInput, previous: SimulationInput): SimulationInput {
  function restore<T extends object>(draft: T, before: T | undefined): T {
    const result = { ...draft };
    for (const key of Object.keys(draft) as (keyof T)[]) {
      const n = draft[key];
      if (typeof n !== 'number' || Number.isFinite(n)) continue;
      if (before && Number.isFinite(before[key])) result[key] = before[key];
      else if (before && before[key] === undefined) delete result[key];
    }
    return result;
  }

  return {
    ...next,
    tax: restore(next.tax, previous.tax),
    macro: restore(next.macro, previous.macro),
    temporaryRent: restore(next.temporaryRent, previous.temporaryRent),
    properties: next.properties.map(p => {
      const old = previous.properties.find(x => x.id === p.id);
      const points = p.maintenance.points.map((point, i) => restore(point, old?.maintenance.points[i]));
      return { ...restore(p, old), maintenance: { points } };
    }),
    scenarios: next.scenarios.map(s => {
      const old = previous.scenarios.find(x => x.id === s.id);
      const restored = restore(s, old);
      if (restored.kind !== 'mortgage') return restored;
      const payments = old?.kind === 'mortgage' ? old.lumpSumPrepayments : [];
      return { ...restored, lumpSumPrepayments: restored.lumpSumPrepayments.map((p, i) => restore(p, payments[i])) };
    }),
  };
}
