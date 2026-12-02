// "Send on WhatsApp" button and popup, shared by the Guest Registration Card (after check-in) and the bill (after checkout,
// owner request 2026-11-24). Staff check the guest's number (editable, with the country code) and the prepared message, then
// WhatsApp's "click to chat" link opens with it; staff send it themselves. CloudInn sends nothing and stores nothing.
'use client';

import { useState, type ReactNode } from 'react';
import { normalizeWhatsAppPhone, whatsAppLink } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { PhoneInput } from '../ui/phone-input';
import { withCountryCode } from '@/lib/country-codes';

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
  onClose?: () => void;
  /** Extra choices shown above the message (the bill's Google review consent). */
  children?: ReactNode;
  /** Smaller button (lists and the enquiry reminders). */
  buttonSize?: 'md' | 'sm';
  /** Accessible name of the button when the label alone is not enough (several on one list). */
  buttonLabel?: string;
  /** Runs after WhatsApp was opened (an enquiry records its follow-up, owner request 2026-11-30). */
  onOpened?: () => Promise<void> | void;
}

// The button and its popup.
export function SendOnWhatsApp({ label, guestName, phone: initialPhone, message, idPrefix, messageTestId, initiallyOpen = false, onClose, children, buttonSize, buttonLabel, onOpened }: SendOnWhatsAppProps) {
  const [open, setOpen] = useState(initiallyOpen);
  // A saved number without a country code gets the picker's default (+91), so what is shown is what is checked and sent.
  const [phone, setPhone] = useState(() => withCountryCode(initialPhone));
  const number = normalizeWhatsAppPhone(phone);
  return (
    <>
      <Button variant="secondary" size={buttonSize} aria-label={buttonLabel} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <ConfirmDialog
        open={open}
        size="lg"
        title={`Send to ${guestName} on WhatsApp`}
        description="WhatsApp opens with this message ready; you send it yourself. CloudInn does not send it or track delivery."
        confirmLabel="Open WhatsApp"
        confirmDisabled={!number.ok}
        onConfirm={async () => {
          if (!number.ok) throw new Error(number.reason);
          // Opened straight from the click so the browser does not block the new tab.
          window.open(whatsAppLink(number.digits, message), '_blank', 'noopener,noreferrer');
          await onOpened?.();
        }}
        onClose={() => {
          setOpen(false);
          onClose?.();
        }}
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
          <p className="m-0 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs text-slate-800 dark:bg-slate-800 dark:text-slate-100" data-testid={messageTestId}>
            {whatsAppPreview(message)}
          </p>
        </div>
      </ConfirmDialog>
    </>
  );
}

// The message as WhatsApp shows it: *text* in bold (the asterisks are WhatsApp's bold marks, not shown).
function whatsAppPreview(message: string) {
  return message.split(/(\*[^*\n]+\*)/).map((part, i) => (/^\*[^*\n]+\*$/.test(part) ? <strong key={i}>{part.slice(1, -1)}</strong> : part));
}
