// Side panel that holds a page's add/edit form (owner request 2026-12-19 "display list first then add button to add form
// use this flow site wide"). The page shows its list first; an "Add …" button (or a row's Edit) opens the form here, in
// the same right-side slide-in panel as every other popup (dialog.ui-drawer in globals.css). The form inside keeps its
// own fields and Save button; the panel only adds the title, a close button, and a scrolling body.
'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Icon } from './icons';

// Panel widths: every right side popup is 512px wide (owner request 2026-12-23 "all right side popup width reduce same
// width as this"); the sizes are kept so callers need no change.
const SIZES = { md: 'max-w-lg', lg: 'max-w-lg', xl: 'max-w-lg' } as const;

export interface FormDrawerProps {
  open: boolean;
  title: string;
  size?: keyof typeof SIZES;
  /** Closes the panel (close button, Escape). The page decides whether to clear the form. */
  onClose: () => void;
  children: ReactNode;
}

// Opens and closes the native modal dialog with the "open" prop.
export function FormDrawer({ open, title, size = 'lg', onClose, children }: FormDrawerProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      dialog.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      tabIndex={-1}
      onCancel={(event) => {
        // A file picker closed without a file sends a "cancel" event that bubbles up here; only Escape on the popup closes it.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      className={`ui-dialog ui-drawer w-full overflow-hidden border-0 bg-white p-0 text-slate-900 shadow-2xl outline-none backdrop:bg-slate-900/60 backdrop:backdrop-blur-sm dark:bg-slate-900 dark:text-slate-100 ${SIZES[size]}`}
    >
      <div className="flex h-full flex-col">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 p-6 dark:border-slate-800">
          <h2 id={titleId} className="m-0 min-w-0 text-xl font-bold text-slate-900 dark:text-white">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100"
          >
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>
        <div className="ui-scroll min-h-0 flex-1 overflow-y-auto p-6">{open ? children : null}</div>
      </div>
    </dialog>
  );
}
