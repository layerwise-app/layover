import { useEffect, useRef, type ReactNode } from 'react';

/** A sheet over the page. The browser's own dialog keeps focus inside it. */
export function Panel({
  title,
  onClose,
  children,
  wide = false
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    const from = document.activeElement as HTMLElement | null;
    el?.showModal();
    return () => {
      el?.close();
      from?.focus?.();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className={wide ? 'panel wide' : 'panel'}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      <div className='panel-in'>
        <header>
          <h2>{title}</h2>
          <button type='button' className='textlink' onClick={onClose}>
            Close
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
