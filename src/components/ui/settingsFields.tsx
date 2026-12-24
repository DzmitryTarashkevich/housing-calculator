import type { ReactNode } from 'react';
import { Input } from './Input';

export const action = 'control control-secondary';
export const fieldGrid = 'form-grid grid-cols-[repeat(auto-fit,minmax(min(100%,7.5rem),1fr))]';
export const fieldRow = 'form-grid max-w-lg grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))]';
export const select = 'field-control w-full min-w-0 px-2.5 py-1.5 text-sm';
export const rowAction = `${action} row-start-2 size-9 p-0`;

type NumericKey<T> = { [K in keyof T]-?: T[K] extends number | undefined ? K : never }[keyof T] & string;

type FieldLock = { value?: number; button: ReactNode };
export function fields<T extends object>(scope: string, model: T, update: (next: T) => void,
  lockFor?: (key: NumericKey<T>) => FieldLock | undefined) {
  return (key: NumericKey<T>, label: string, suffix: string, tooltip: string, fallback?: number) => {
    const lock = lockFor?.(key);
    const value = lock?.value ?? (model[key] as number | undefined) ?? fallback;
    const scale = suffix.startsWith('%') ? 100 : 1;
    const compact = scale === 100 || ['years', 'months', 'm²'].includes(suffix);
    return <Input id={`${scope}-${key}`} type="number" step="any" label={label} suffix={suffix} tooltip={tooltip}
      readOnly={lock?.value !== undefined} labelAction={lock?.button}
      className={`w-full ${lock ? 'max-w-52' : compact ? 'max-w-32' : 'max-w-44'}`}
      value={value === undefined ? '' : scale === 1 ? value : Number((value * scale).toPrecision(12))}
      onChange={e => update({ ...model, [key]: e.currentTarget.valueAsNumber / scale })} />;
  };
}
