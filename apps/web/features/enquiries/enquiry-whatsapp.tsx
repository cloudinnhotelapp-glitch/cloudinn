// "WhatsApp" follow-up for an enquiry (owner request 2026-11-30), used by the reminder bell and the Enquiries page:
// staff check the number and the prepared message, WhatsApp opens with it (staff send it themselves; CloudMyHotel sends
// nothing), and the follow-up is recorded, which clears the reminder (or sets the next one, if ticked).
'use client';

import { useId, useState } from 'react';
import { ENQUIRY_REMINDER_DAYS, addEnquiryDays, enquiryFollowUpMessage, type EnquiryView } from '@hms/shared';
import { useNotify } from '@/components/ui/notifications';
import { SendOnWhatsApp } from '@/components/whatsapp/send-on-whatsapp';
import { apiRequest } from '@/lib/api-client';

// The button and its popup. `today` is the hotel's day ("YYYY-MM-DD"), for the next reminder date. `openNow` shows only
// the popup, opened straight away (right after a new enquiry is saved, owner request 2026-12-24).
export function EnquiryWhatsAppButton({
  enquiry,
  hotel,
  today,
  onDone,
  openNow = false,
  onClose,
}: {
  enquiry: EnquiryView;
  hotel: { name: string; phone: string | null; currencyCode?: string };
  today: string;
  onDone: () => void;
  openNow?: boolean;
  onClose?: () => void;
}) {
  const uid = useId();
  const notify = useNotify();
  const [again, setAgain] = useState(false);
  const next = addEnquiryDays(today, ENQUIRY_REMINDER_DAYS);
  return (
    <SendOnWhatsApp
      label="WhatsApp"
      buttonSize="sm"
      buttonLabel={`Send WhatsApp to ${enquiry.customerName}`}
      guestName={enquiry.customerName}
      phone={enquiry.phone}
      message={enquiryFollowUpMessage(enquiry, hotel)}
      idPrefix={`${uid}-phone`}
      messageTestId="enquiry-whatsapp-message"
      initiallyOpen={openNow}
      noButton={openNow}
      onClose={() => {
        setAgain(false);
        onClose?.();
      }}
      onOpened={async () => {
        await apiRequest('POST', `/enquiries/${enquiry.id}/follow-up`, { body: { remindAgainOn: again ? next : null } });
        notify(again ? `Follow-up recorded for ${enquiry.customerName}. Next reminder in ${ENQUIRY_REMINDER_DAYS} days.` : `Follow-up recorded for ${enquiry.customerName}.`);
        onDone();
      }}
    >
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-600" checked={again} onChange={(e) => setAgain(e.target.checked)} />
        <span>Remind me again in {ENQUIRY_REMINDER_DAYS} days if the customer does not reply</span>
      </label>
    </SendOnWhatsApp>
  );
}
