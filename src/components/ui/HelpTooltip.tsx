import { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle } from 'lucide-react';

interface HelpTooltipProps {
  label: string;
  content: string;
}

export function HelpTooltip({ label, content }: HelpTooltipProps) {
  const id = useId();
  const [position, setPosition] = useState<{ top: number; left: number; above: boolean }>();
  const buttonRef = useRef<HTMLButtonElement>(null);

  function show(button: HTMLButtonElement) {
    const rect = button.getBoundingClientRect();
    const above = rect.top > window.innerHeight / 2;
    setPosition({ top: above ? rect.top : rect.bottom, left: Math.max(8, Math.min(rect.left, window.innerWidth - 264)), above });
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
        className="inline-flex shrink-0 items-center justify-center w-4 h-4 ml-1 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
        onFocus={e => show(e.currentTarget)}
        onBlur={() => setPosition(undefined)}
        onPointerEnter={e => { if (e.pointerType === 'mouse') show(e.currentTarget); }}
        onPointerLeave={e => { if (e.relatedTarget !== document.getElementById(id)) hideIfNotFocused(); }}
        onClick={e => { e.currentTarget.focus(); show(e.currentTarget); }}
        onKeyDown={e => { if (e.key === 'Escape') setPosition(undefined); }}
      >
        <HelpCircle className="w-4 h-4" />
      </button>
      
      {position && createPortal(
        <div id={id} role="tooltip"
          className="fixed z-[9999] w-64 max-w-[calc(100vw-16px)] max-h-[45vh] overflow-auto p-3 text-sm text-gray-700 bg-white border border-gray-200 rounded-lg shadow-xl dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600"
          style={{ top: position.top, left: position.left, transform: position.above ? 'translateY(-100%)' : undefined }}
          onPointerLeave={hideIfNotFocused}
        >
          {content}
        </div>,
        document.body
      )}
    </>
  );
}

