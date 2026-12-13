import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface ModalProps {
  title: string;
  className: string;
  onClose: () => void;
  children: ReactNode;
}

export function Modal({ title, className, onClose, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => { dialog.close(); };
  }, []);

  return createPortal(
    <dialog
      ref={ref}
      aria-label={title}
      className={`m-auto w-[calc(100%-1rem)] rounded-lg bg-white text-gray-900 shadow-xl backdrop:bg-black/50 dark:bg-gray-800 dark:text-white ${className}`}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    >
      {children}
    </dialog>,
    document.body,
  );
}
