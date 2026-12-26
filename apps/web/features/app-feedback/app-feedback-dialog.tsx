// CloudMyHotel rating (owner request 2026-12-11: "Need a popup in every month 15th review about our cloud app. How's your
// experience? 😔😐🙂😍 Anything we can improve? (Optional) also need this on side menu dropdown right side"; a text box
// for the experience itself next to the smileys, owner request 2026-12-11).
// - Monthly popup: from the 15th (hotel date) the server says whether to ask; the popup waits a few seconds after the page
//   opens and never covers another popup (such as a maintenance reminder). "Not now" closes it for the month.
// - Account menu (top right): "Rate CloudMyHotel" opens the same form at any time (openAppFeedback()).
// Mounted once in the notification dock of the business app.
'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { APP_FEEDBACK_FACES, APP_FEEDBACK_RATINGS, type AppFeedbackPrompt, type AppFeedbackRating, type AppFeedbackSource } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { FormErrors, inputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { useBusinessSession } from '@/features/business/business-session';
import { apiRequest, errorMessages } from '@/lib/api-client';

const OPEN_EVENT = 'hms:open-app-feedback';
// How long the monthly popup waits after a page opens.
const PROMPT_DELAY_MS = 3_000;

// Opens the rating form (the account menu's "Rate CloudMyHotel").
export function openAppFeedback() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

// The form, shown as the monthly popup or from the account menu.
export function AppFeedbackDialog() {
  const { info } = useBusinessSession();
  const isBusinessUser = Boolean(info && ['ADMIN', 'MANAGER', 'RECEPTIONIST'].includes(info.user.role));
  const [source, setSource] = useState<AppFeedbackSource | null>(null);
  const [rating, setRating] = useState<AppFeedbackRating | null>(null);
  const [experience, setExperience] = useState('');
  const [comment, setComment] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const experienceId = useId();
  const commentId = useId();
  const notify = useNotify();

  // The account menu opens it at any time.
  useEffect(() => {
    const open = () => setSource('ACCOUNT_MENU');
    window.addEventListener(OPEN_EVENT, open);
    return () => window.removeEventListener(OPEN_EVENT, open);
  }, []);

  // The monthly popup: asked once per sign-in and location, a few seconds after the page opens, unless another popup is open.
  const activeLocationId = info?.activeLocationId ?? null;
  useEffect(() => {
    if (!isBusinessUser || !activeLocationId) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void apiRequest<AppFeedbackPrompt>('GET', '/app-feedback/prompt')
        .then((prompt) => {
          if (cancelled || !prompt.show || document.querySelector('dialog[open]')) return;
          setSource((current) => current ?? 'MONTHLY_POPUP');
        })
        .catch(() => undefined);
    }, PROMPT_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isBusinessUser, activeLocationId]);

  // Opens or closes the native modal dialog.
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (source && !element.open) {
      element.showModal();
      element.focus();
    }
    if (!source && element.open) element.close();
  }, [source]);

  function reset() {
    setSource(null);
    setRating(null);
    setExperience('');
    setComment('');
    setErrors([]);
  }

  // "Not now": from the popup, no popup again this month; from the menu, just closes.
  async function notNow() {
    if (busy) return;
    if (source === 'MONTHLY_POPUP') void apiRequest('POST', '/app-feedback/prompt/dismiss').catch(() => undefined);
    reset();
  }

  async function submit() {
    if (!rating) {
      setErrors(['Choose how your experience is.']);
      return;
    }
    setBusy(true);
    setErrors([]);
    try {
      await apiRequest('POST', '/app-feedback', { body: { rating, experience: experience.trim() || null, comment: comment.trim() || null, source } });
      reset();
      notify('Thank you for your feedback! It helps us improve CloudMyHotel.');
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setBusy(false);
    }
  }

  if (!isBusinessUser) return null;
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      data-testid="app-feedback-dialog"
      onCancel={(event) => {
        // A file picker closed without a file sends a "cancel" event that bubbles up here; only Escape on the popup closes it.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        void notNow();
      }}
      className="pointer-events-auto m-auto w-[calc(100%-2rem)] max-w-md overflow-hidden rounded-2xl border-0 bg-white p-0 text-slate-800 shadow-2xl outline-none backdrop:bg-slate-900/60 backdrop:backdrop-blur-sm dark:bg-slate-900 dark:text-slate-100"
    >
      <div className="relative flex flex-col items-center gap-5 p-6 text-center">
        <button type="button" aria-label="Close" className="absolute right-3 top-3 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800" onClick={() => void notNow()}>
          <Icon name="close" className="h-5 w-5" />
        </button>
        <div>
          <p className="m-0 text-xs font-semibold uppercase tracking-wide text-brand-600">Rate CloudMyHotel</p>
          <h2 id={titleId} className="m-0 mt-1 text-xl font-bold">
            How’s your experience?
          </h2>
        </div>
        <div role="radiogroup" aria-label="Your experience" className="grid w-full grid-cols-4 gap-2">
          {APP_FEEDBACK_RATINGS.map((value) => {
            const face = APP_FEEDBACK_FACES[value];
            const chosen = rating === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={chosen}
                aria-label={face.label}
                onClick={() => {
                  setRating(value);
                  setErrors([]);
                }}
                className={`flex flex-col items-center gap-1 rounded-2xl border-2 px-1 py-3 ${
                  chosen ? 'border-brand-500 bg-brand-50 shadow-md ring-2 ring-brand-500/30 dark:bg-brand-950/40' : 'border-slate-200 hover:border-brand-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
                }`}
              >
                <span aria-hidden className={`text-4xl leading-none ${rating && !chosen ? 'opacity-40 grayscale' : ''}`}>
                  {face.emoji}
                </span>
                <span className={`text-xs font-semibold ${chosen ? 'text-brand-700 dark:text-brand-300' : 'text-slate-500'}`}>{face.label}</span>
              </button>
            );
          })}
        </div>
        <div className="w-full text-left">
          <label htmlFor={experienceId} className="mb-1 block text-sm font-semibold">
            Tell us about your experience <span className="font-normal text-slate-500">(Optional)</span>
          </label>
          <textarea id={experienceId} className={`${inputClass} min-h-20`} maxLength={1000} placeholder="What do you like about CloudMyHotel? How does it help your hotel?" value={experience} onChange={(e) => setExperience(e.target.value)} />
        </div>
        <div className="w-full text-left">
          <label htmlFor={commentId} className="mb-1 block text-sm font-semibold">
            Anything we can improve? <span className="font-normal text-slate-500">(Optional)</span>
          </label>
          <textarea id={commentId} className={`${inputClass} min-h-20`} maxLength={1000} placeholder="Tell us what would make CloudMyHotel better for your hotel" value={comment} onChange={(e) => setComment(e.target.value)} />
        </div>
        {errors.length > 0 && (
          <div className="w-full text-left">
            <FormErrors messages={errors} />
          </div>
        )}
        <div className="grid w-full grid-cols-2 gap-3">
          <Button variant="secondary" disabled={busy} onClick={() => void notNow()}>
            Not now
          </Button>
          <Button disabled={busy} onClick={() => void submit()}>
            {busy ? 'Sending…' : 'Submit'}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
