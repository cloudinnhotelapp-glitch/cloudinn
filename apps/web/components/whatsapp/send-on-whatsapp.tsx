// "Send on WhatsApp" button and popup, shared by the Guest Registration Card (after check-in) and the bill (after checkout,
// owner request 2026-11-24). Staff check the guest's number (editable, with the country code) and the prepared message, then
// WhatsApp's "click to chat" link opens with it; staff send it themselves. CloudMyHotel sends nothing and stores nothing.
//
// With a picture (Offers, owner request 2026-12-07 "link preview, the closest thing to an attached picture"): a WhatsApp
// link carries text only, so the picture travels as the preview card of the offer link in the message (the offer page's
// og:image). The popup shows the message as WhatsApp will: the preview card with the picture, then the text. Nothing is
// copied or pasted. WhatsApp can only fetch the preview from a public address, so on localhost the popup says so.
'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { normalizeWhatsAppPhone, whatsAppLink } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { PhoneInput } from '../ui/phone-input';
import { withCountryCode } from '@/lib/country-codes';

// A picture sent with the message: loaded when the popup opens.
export interface WhatsAppPicture {
  /** Identifies the picture; it is loaded again only when this changes. */
  id: string;
  load: () => Promise<Blob>;
  alt: string;
}

export interface SendOnWhatsAppProps {
  label: string;
  guestName: string;
  phone: string | null;
  message: string;
  /** Prefix of the number field's id (unique on the page) */
  idPrefix: string;
  messageTestId: string;
  /** Opens the popup straight away (the bill right after checkout). */
  initiallyOpen?: boolean;
  /** Shows only the popup, without its button (opened straight away, for example right after saving an enquiry). */
  noButton?: boolean;
  onClose?: () => void;
  /** Extra choices shown above the message (the bill's Google review consent). */
  children?: ReactNode;
  /** Smaller button (lists and the enquiry reminders). */
  buttonSize?: 'md' | 'sm';
  /** Accessible name of the button when the label alone is not enough (several on one list). */
  buttonLabel?: string;
  /** Runs after WhatsApp was opened (an enquiry records its follow-up, owner request 2026-11-30). */
  onOpened?: () => Promise<void> | void;
  /** A picture to send with the message (Offers). */
  picture?: WhatsAppPicture;
}

// The button and its popup.
export function SendOnWhatsApp({ label, guestName, phone: initialPhone, message, idPrefix, messageTestId, initiallyOpen = false, noButton = false, onClose, children, buttonSize, buttonLabel, onOpened, picture }: SendOnWhatsAppProps) {
  const [open, setOpen] = useState(initiallyOpen);
  // A saved number without a country code gets the picker's default (+91), so what is shown is what is checked and sent.
  const [phone, setPhone] = useState(() => withCountryCode(initialPhone));
  const number = normalizeWhatsAppPhone(phone);
  const pictureUrl = usePictureUrl(open ? picture : undefined);
  // WhatsApp fetches the link preview from the web; it cannot reach this computer's own address.
  const localOnly = typeof window !== 'undefined' && /^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(window.location.hostname);
  const linkHost = typeof window !== 'undefined' ? window.location.host : '';

  function close() {
    setOpen(false);
    onClose?.();
  }

  return (
    <>
      {!noButton && (
        <Button variant="whatsapp" size={buttonSize} aria-label={buttonLabel} onClick={() => setOpen(true)}>
          {label}
        </Button>
      )}
      <ConfirmDialog
        open={open}
        size="lg"
        title={`Send to ${guestName} on WhatsApp`}
        description={
          picture
            ? 'WhatsApp opens with this message ready. Its offer link brings the picture as a preview card: wait a moment until the picture shows in the chat, then send.'
            : 'WhatsApp opens with this message ready; you send it yourself. CloudMyHotel does not send it or track delivery.'
        }
        confirmLabel="Open WhatsApp"
        tone="whatsapp"
        confirmDisabled={!number.ok}
        onConfirm={async () => {
          if (!number.ok) throw new Error(number.reason);
          // Opened straight from the click so the browser does not block the new tab.
          window.open(whatsAppLink(number.digits, message), '_blank', 'noopener,noreferrer');
          await onOpened?.();
        }}
        onClose={close}
      >
        <div className="flex flex-col gap-3">
          <label htmlFor={idPrefix} className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Guest’s WhatsApp number
          </label>
          <PhoneInput id={idPrefix} value={phone} onChange={setPhone} aria-describedby={`${idPrefix}-hint`} />
          <p id={`${idPrefix}-hint`} className={`m-0 text-xs ${number.ok ? 'text-slate-500' : 'text-red-600'}`}>
            {number.ok ? `To +${number.digits}` : number.reason}
          </p>
          {children}
          {/* The message as WhatsApp shows it: the link's preview card with the picture, then the text. */}
          <div className="max-h-[26rem] overflow-y-auto rounded-xl bg-[#efeae2] p-3 dark:bg-slate-800">
            <div className="ml-auto max-w-sm overflow-hidden rounded-lg bg-[#d9fdd3] p-1 shadow-sm dark:bg-emerald-950">
              {picture && (
                <div className="overflow-hidden rounded-md bg-[#c8ecc1] dark:bg-emerald-900" data-testid={`${messageTestId}-link-preview`}>
                  {pictureUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a private picture held only in this browser's memory
                    <img src={pictureUrl} alt={picture.alt} className="block max-h-64 w-full object-cover" data-testid={`${messageTestId}-picture`} />
                  ) : (
                    <div className="h-40 w-full animate-pulse bg-emerald-100 dark:bg-emerald-900" />
                  )}
                  <div className="px-2.5 py-1.5">
                    <p className="m-0 truncate text-[13px] font-semibold text-slate-800 dark:text-slate-100">{picture.alt}</p>
                    <p className="m-0 truncate text-[11px] text-slate-500 dark:text-slate-400">{linkHost}</p>
                  </div>
                </div>
              )}
              <p className="m-0 whitespace-pre-wrap px-2 py-1.5 text-[13px] text-slate-800 dark:text-slate-100" data-testid={messageTestId}>
                {whatsAppPreview(message)}
              </p>
            </div>
          </div>
          {picture && localOnly && (
            <p className="m-0 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-200" data-testid={`${messageTestId}-local-note`}>
              The picture preview appears only when CloudMyHotel runs on its public web address. WhatsApp cannot open this computer’s address ({linkHost}), so here only the text is sent.
            </p>
          )}
        </div>
      </ConfirmDialog>
    </>
  );
}

// Loads the picture while the popup is open, for the preview card.
function usePictureUrl(picture: WhatsAppPicture | undefined): string | null {
  const [loaded, setLoaded] = useState<string | null>(null);
  const latest = useRef(picture);
  useEffect(() => {
    latest.current = picture;
  });
  const id = picture?.id;
  useEffect(() => {
    const current = latest.current;
    if (!id || !current) return;
    const { load } = current;
    let cancelled = false;
    let url: string | null = null;
    (async () => {
      const blob = await load();
      if (cancelled) return;
      url = URL.createObjectURL(blob);
      setLoaded(url);
    })().catch(() => undefined);
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
      setLoaded(null);
    };
  }, [id]);
  return loaded;
}

// The message as WhatsApp shows it: *text* in bold (the asterisks are WhatsApp's bold marks, not shown).
function whatsAppPreview(message: string) {
  return message.split(/(\*[^*\n]+\*)/).map((part, i) => (/^\*[^*\n]+\*$/.test(part) ? <strong key={i}>{part.slice(1, -1)}</strong> : part));
}
