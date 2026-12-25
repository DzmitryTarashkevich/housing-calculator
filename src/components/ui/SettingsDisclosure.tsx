import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

const summary = 'cursor-pointer list-none [&::-webkit-details-marker]:hidden';

export function SettingsDisclosure({ title, children, id, className = '' }: { title: ReactNode; children: ReactNode; id?: string; className?: string }) {
  return <details className={`group min-w-0 ${className}`} onToggle={event => {
    const group = event.currentTarget;
    const panel = group.closest('aside');
    if (!group.open || !panel || group.firstElementChild !== document.activeElement) return;
    const bounds = panel.getBoundingClientRect();
    const top = group.getBoundingClientRect().top;
    if (bounds.bottom - top < 280) panel.scrollTop += top - bounds.top - 12;
  }}>
    <summary id={id} className={`${summary} flex min-h-9 items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-sm font-medium hover:bg-soft group-open:bg-soft`}>
      <span className="min-w-0 flex-1">{title}</span>
      <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-muted group-open:rotate-180" />
    </summary>
    <div className="space-y-3 px-2.5 pt-3 pb-3">{children}</div>
  </details>;
}

interface SettingsMenuProps {
  label: ReactNode;
  children: ReactNode;
  id?: string;
  ariaLabel?: string;
  primary?: boolean;
}

export function SettingsMenu({ label, children, id, ariaLabel, primary }: SettingsMenuProps) {
  return <details className="relative shrink-0" onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
  }} onKeyDown={e => {
    if (e.key === 'Escape' && e.currentTarget.open) {
      e.preventDefault();
      e.currentTarget.open = false;
      e.currentTarget.querySelector('summary')?.focus();
    }
  }}>
    <summary id={id} aria-label={ariaLabel} title={ariaLabel} className={`${summary} control ${primary ? 'control-primary' : 'control-quiet'}`}>{label}</summary>
    <div className="work-panel absolute top-full right-0 z-30 mt-1 flex min-w-40 flex-col p-1 shadow-lg [&_button]:rounded-md [&_button]:px-2.5 [&_button]:py-1.5 [&_button]:text-left [&_button]:text-sm [&_button:disabled]:opacity-40 [&_button:enabled]:cursor-pointer [&_button:enabled:hover]:bg-soft"
      onClick={e => {
        const menu = e.currentTarget.parentElement as HTMLDetailsElement | null;
        if (!(e.target instanceof Element) || !e.target.closest('button') || !menu) return;
        menu.open = false;
        if (menu.contains(document.activeElement)) menu.querySelector('summary')?.focus();
      }}>
      {children}
    </div>
  </details>;
}
