// Modal dialog for forms and important actions, built on the native <dialog> element and styled after the reference app:
// - Form/primary dialogs: white 16px-radius card with a large shadow over a 60% slate backdrop with blur; header (p-6,
//   bottom border) with a 20px bold title, a short description, and a close button; body (p-6); footer (border-top) with
//   right-aligned Cancel (white, bordered) and the main action. The card itself never scrolls (so its rounded corners stay
//   intact on all four sides); when the content is taller than the window only the body scrolls, with the slim
//   "ui-scroll" scrollbar, while the header and the buttons stay in place.
// - Danger dialogs (delete, deactivate, suspend): the reference's centred confirmation, with a red icon circle, a bold
//   title, the description, and two full-width buttons (Cancel, then the red action). They open as a card in the middle
//   of the screen (owner request 2026-12-21 "delete confirmation popup center only"); the others slide in from the right.
'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { errorMessages } from '@/lib/api-client';
import { Button } from './button';
import { FormErrors } from './fields';
import { Icon, type IconName } from './icons';

// Dialog widths (reference: max-w-md for confirmations, wider for forms). "narrow" (512px) is the location confirm side popup (owner request 2026-12-23 "reduce side popup width little bit").
const SIZES = { md: 'max-w-md', narrow: 'max-w-lg', lg: 'max-w-xl', xl: 'max-w-3xl', full: 'max-w-[1000px]' } as const;

// Props: visibility, texts, optional extra content (such as a reason field), and the confirm/cancel callbacks.
export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  /** Only real information (what an action will do, or the record's details); no help text under the title (owner
   *  request 2026-11-19 "remove subheading like this"). */
  description?: ReactNode;
  confirmLabel: string;
  tone?: 'primary' | 'danger' | 'whatsapp';
  /** Icon in the red circle of a danger dialog (default: warning). */
  icon?: IconName;
  size?: keyof typeof SIZES;
  children?: ReactNode;
  confirmDisabled?: boolean;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}

// Shows the dialog, runs onConfirm when confirmed, and keeps the dialog open with the error if the action fails.
export function ConfirmDialog({ open, title, description, confirmLabel, tone = 'primary', icon = 'alertTriangle', size, children, confirmDisabled, onConfirm, onClose }: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  // Unique per dialog, so pages with several dialogs never share an element id.
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  // True from Confirm until the action ends, so a second click does nothing even before the busy look shows.
  const running = useRef(false);
  const [errors, setErrors] = useState<string[]>([]);
  const danger = tone === 'danger';

  // Opens or closes the native dialog when the "open" prop changes.
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      running.current = false;
      setBusy(false);
      dialog.showModal();
      // Start focus on the dialog itself rather than its close button (no focus ring on open); Tab reaches every control.
      dialog.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Runs the confirmed action and closes on success.
  // The buttons look busy only when the action takes a moment (over 150 ms), and stay as they are while the dialog
  // slides away after success, so a quick action such as confirming the location does not make them blink (owner report
  // 2026-12-22 "there 2 buttons shows blink before going checkin page"); they are reset when the dialog opens again.
  async function confirm() {
    if (running.current) return;
    running.current = true;
    setErrors([]);
    const slow = setTimeout(() => setBusy(true), 150);
    try {
      await onConfirm();
      clearTimeout(slow);
      onClose();
    } catch (error) {
      clearTimeout(slow);
      setErrors(errorMessages(error));
      setBusy(false);
      running.current = false;
    }
  }

  // Clears old errors and tells the parent the dialog closed (also used for the Escape key).
  function close() {
    if (busy || running.current) return;
    setErrors([]);
    onClose();
  }

  // Every right side popup is 512px wide (owner request 2026-12-23 "all right side popup width reduce same width as
  // this", the Confirm the location popup); only the ID proof print layout (size full, an A4 preview) stays wide.
  // Centred danger confirmations keep their own width.
  const width = danger ? SIZES[size ?? 'md'] : size === 'full' ? SIZES.full : SIZES.narrow;
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      tabIndex={-1}
      onCancel={(event) => {
        // A file picker closed without a file sends a "cancel" event that bubbles up here; only Escape on the popup closes it.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        close();
      }}
      className={`ui-dialog ${danger ? 'm-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] rounded-2xl' : 'ui-drawer w-full'} overflow-hidden border-0 bg-white p-0 outline-none text-slate-900 shadow-2xl backdrop:bg-slate-900/60 backdrop:backdrop-blur-sm dark:bg-slate-900 dark:text-slate-100 ${width}`}
    >
      {danger ? (
        <div className="ui-scroll max-h-[calc(100dvh-2rem)] overflow-y-auto p-6">
          <div className="text-center">
            <span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-50 text-red-500 dark:bg-red-950">
              <Icon name={icon} className="h-[30px] w-[30px]" />
            </span>
            <h2 id={titleId} className="m-0 mb-2 text-xl font-bold text-slate-900 dark:text-white">
              {title}
            </h2>
            {description ? <div className="mb-6 text-slate-500 dark:text-slate-300">{description}</div> : <div className="mb-6" />}
          </div>
          {(children || errors.length > 0) && (
            <div className="mb-6 flex flex-col gap-4 text-left">
              {children}
              <FormErrors messages={errors} />
            </div>
          )}
          <div className="flex items-center gap-3">
            <Button variant="secondary" className="flex-1 font-medium!" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" className="flex-1" onClick={() => void confirm()} busy={busy} disabled={confirmDisabled}>
              {confirmLabel}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex h-full flex-col">
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 p-6 dark:border-slate-800">
            <div className="min-w-0">
              <h2 id={titleId} className="m-0 text-xl font-bold text-slate-900 dark:text-white">
                {title}
              </h2>
              {description ? <div className="mt-1 text-sm text-slate-500 dark:text-slate-300">{description}</div> : null}
            </div>
            <button
              type="button"
              onClick={close}
              disabled={busy}
              aria-label="Close dialog"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 disabled:opacity-50"
            >
              <Icon name="close" className="h-5 w-5" />
            </button>
          </div>
          {(children || errors.length > 0) && (
            <div className="ui-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-6">
              {children}
              <FormErrors messages={errors} />
            </div>
          )}
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-slate-100 px-6 py-4 dark:border-slate-800">
            <Button variant="secondary" className="px-5! font-medium!" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button variant={tone === 'whatsapp' ? 'whatsapp' : 'primary'} className="px-5!" onClick={() => void confirm()} busy={busy} disabled={confirmDisabled}>
              {confirmLabel}
            </Button>
          </div>
        </div>
      )}
    </dialog>
  );
}
