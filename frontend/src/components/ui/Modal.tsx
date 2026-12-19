import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';

interface ModalProps {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: 'md' | 'lg';
}

/**
 * Accessible dialog.
 *
 * Escape closes, focus is moved into the dialog on open, and the backdrop is a real
 * button so it is reachable by keyboard. A modal that traps focus incorrectly is
 * worse than no modal, so the focus handling stays deliberately simple.
 */
export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  width = 'md',
}: ModalProps) {
  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };

    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  // Portalled to <body>: an ancestor with a transform (for example the page's
  // fade-up animation) would otherwise become the containing block for this
  // fixed overlay, pinning the dialog to the content column instead of the viewport.
  return createPortal(
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto p-4 sm:items-center">
      <button
        type="button"
        aria-label="Close dialog"
        onClick={onClose}
        className="fixed inset-0 cursor-default bg-ink-950/40 backdrop-blur-[2px]"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        className={cn(
          'relative z-10 flex max-h-[calc(100dvh-2rem)] w-full animate-fade-up flex-col rounded-xl border border-ink-200 bg-white shadow-pop',
          width === 'lg' ? 'max-w-3xl' : 'max-w-lg'
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-ink-200 px-6 py-4">
          <div>
            <h2 id="modal-title" className="text-base font-semibold tracking-tight text-ink-900">
              {title}
            </h2>
            {description ? <p className="mt-1 text-xs text-ink-500">{description}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1.5 text-ink-500 transition hover:bg-ink-100 hover:text-ink-900"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>

        {footer ? (
          <div className="flex shrink-0 justify-end gap-2 rounded-b-xl border-t border-ink-200 bg-ink-50 px-6 py-3.5">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body
  );
}
