import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface ModalProps {
  id?: string;
  title: string;
  className: string;
  onClose: () => void;
  dismissOnBackdrop?: boolean;
  children: ReactNode;
}

export function Modal({ id, title, className, onClose, dismissOnBackdrop = true, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => { dialog.close(); };
  }, []);

  return createPortal(
    <dialog
      ref={ref}
      id={id}
      aria-label={title}
      className={`work-panel m-auto w-[calc(100%-1rem)] text-ink shadow-xl backdrop:bg-black/50 ${className}`}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (dismissOnBackdrop && event.target === event.currentTarget) onClose(); }}
    >
      {children}
    </dialog>,
    document.body,
  );
}
