import { LockKeyhole, LockKeyholeOpen, X } from 'lucide-react';
import type { LockedTerms } from '../models/types';
import type { TermKey } from '../logic/lockedTerms';
import { formatMoney, formatRate } from '../utils/helpers';
import { TERM_LABELS as labels } from '../config/constants';

function scope(key: TermKey) {
  if (key === 'investmentDiscipline') return 'all scenarios';
  return key === 'rentInflationAnnual' ? 'all rentals' : 'all mortgages';
}

function summary(key: TermKey, value: number | string) {
  if (typeof value === 'string') return value === 'linear' ? 'Linear' : 'Annuity';
  if (key === 'mortgageTermYears') return `${value} yr`;
  if (key === 'extraMonthlyPrincipal') return `${formatMoney(value)}/mo`;
  return formatRate(value);
}

export interface TermControls {
  locks?: LockedTerms;
  onToggleLock: (key: TermKey) => void;
  canLock: boolean;
}

export function TermLock({ term, locks, onToggleLock, canLock }: TermControls & { term: TermKey }) {
  const locked = locks?.[term] !== undefined;
  const label = `${locked ? 'Unlock' : 'Lock'} ${labels[term]} for ${scope(term)}`;
  return <button type="button" className="control control-quiet ml-auto size-6 min-h-0 p-0 aria-pressed:bg-accent-soft aria-pressed:text-accent"
    aria-label={label} aria-pressed={locked} disabled={!locked && !canLock}
    title={locked ? `${label} and restore individual values` : canLock ? label : 'Fix invalid inputs before locking'}
    onClick={() => onToggleLock(term)}>
    {locked ? <LockKeyhole size={15} aria-hidden /> : <LockKeyholeOpen size={15} aria-hidden />}
  </button>;
}

export function ActiveLocks({ locks, onUnlock }: { locks?: LockedTerms; onUnlock: (key: TermKey) => void }) {
  if (!locks || !Object.keys(locks).length) return null;
  return <div role="group" aria-label="Locked settings" className="flex flex-wrap items-center gap-1.5 px-4 pb-3 text-xs sm:px-5">
    <span className="inline-flex items-center gap-1 font-medium text-muted"><LockKeyhole size={14} aria-hidden /> Locked</span>
    {(Object.keys(labels) as TermKey[]).map(key => {
      const value = locks[key];
      if (value === undefined) return null;
      const label = `Unlock ${labels[key]} for ${scope(key)}`;
      return <button key={key} className="control min-h-7 bg-accent-soft px-2 text-accent hover:underline"
        title={`${label} and restore individual values`} aria-label={label} onClick={() => onUnlock(key)}>
        {labels[key]} {summary(key, value)} <X size={13} aria-hidden />
      </button>;
    })}
  </div>;
}
