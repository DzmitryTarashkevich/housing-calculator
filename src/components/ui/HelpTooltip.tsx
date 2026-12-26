import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle } from 'lucide-react';

interface HelpTooltipProps {
  label: string;
  content: React.ReactNode;
  onDismiss?: () => void;
  onKeyDown?: React.KeyboardEventHandler<HTMLButtonElement>;
  triggerClassName?: string;
  children?: React.ReactNode;
}

export function HelpTooltip({ label, content, children, onDismiss, onKeyDown, triggerClassName }: HelpTooltipProps) {
  const id = useId();
  const [position, setPosition] = useState<{ top: number; left: number; above: boolean; container: HTMLElement }>();
  const buttonRef = useRef<HTMLButtonElement>(null);

  const visible = !!position;
  useEffect(() => {
    if (!visible) onDismiss?.();
  }, [visible, onDismiss]);

  useEffect(() => {
    if (!position) return;
    function dismiss(event: Event) {
      if (event.target instanceof Node && document.getElementById(id)?.contains(event.target)) return;
      setPosition(undefined);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setPosition(undefined);
      }
    }
    window.addEventListener('keydown', escape);
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('keydown', escape);
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [id, position]);

  function show(button: HTMLButtonElement) {
    const rect = button.getBoundingClientRect();
    const above = rect.top > window.innerHeight / 2;
    setPosition({
      top: above ? rect.top : rect.bottom,
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 264)),
      above,
      container: button.closest('dialog') ?? document.body,
    });
  }

  function hideIfNotFocused() {
    if (document.activeElement !== buttonRef.current) setPosition(undefined);
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`Help: ${label}`}
        aria-describedby={position ? id : undefined}
        onKeyDown={event => {
          onKeyDown?.(event);
          if (!position && event.defaultPrevented) show(event.currentTarget);
        }}
        className={triggerClassName ?? (children ? 'inline-flex shrink-0 cursor-help items-center justify-center rounded-sm' :
          '-my-0.5 inline-flex size-6 shrink-0 cursor-help items-center justify-center rounded-full text-muted hover:text-ink')}
        onFocus={e => show(e.currentTarget)}
        onBlur={() => setPosition(undefined)}
        onPointerEnter={e => { if (e.pointerType === 'mouse') show(e.currentTarget); }}
        onPointerLeave={e => {
          if (onDismiss) setPosition(undefined);
          else if (e.relatedTarget !== document.getElementById(id)) hideIfNotFocused();
        }}
        onClick={e => { e.currentTarget.focus(); show(e.currentTarget); }}
      >
        {children ?? <HelpCircle className="w-4 h-4" />}
      </button>
      
      {position && createPortal(
        <div id={id} role="tooltip"
          className="work-panel fixed z-[9999] max-h-[45vh] w-64 max-w-[calc(100vw-16px)] overflow-auto p-3 text-sm text-ink shadow-xl"
          style={{ top: position.top, left: position.left, transform: position.above ? 'translateY(-100%)' : undefined }}
          onPointerLeave={hideIfNotFocused}
        >
          {content}
        </div>,
        position.container
      )}
    </>
  );
}

