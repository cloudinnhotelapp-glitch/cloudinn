// "Send review & spin wheel link" on the checkout page (owner request 2026-12-06: "add button to send on whatsapp review
// link and spin wheel link sent to guest whatsapp"). The first click creates the guest's feedback link for this stay (the
// same link checkout uses later, never a second one); WhatsApp then opens with the Google review link and the feedback
// and spin wheel link (click to chat: staff send it themselves). Opening WhatsApp is recorded.
'use client';

import { useState } from 'react';
import type { BillFeedbackInvite } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { SendOnWhatsApp } from '@/components/whatsapp/send-on-whatsapp';
import { feedbackUrl } from '@/features/billing/bill-whatsapp';
import { apiRequest, errorMessages } from '@/lib/api-client';

// The WhatsApp message: thanks, the optional Google review link, and the feedback and spin wheel link.
export function feedbackInviteMessage(guestName: string, hotelName: string, googleReviewUrl: string | null, link: string): string {
  return [
    `Hello ${guestName}, thank you for staying at ${hotelName}.`,
    '',
    ...(googleReviewUrl ? [`Please review us on Google: ${googleReviewUrl}`, ''] : []),
    '*Spin & win a reward*',
    `Spin the wheel: ${feedbackUrl(link)}`,
    'Your reward can be used on your next stay with us.',
  ].join('\n');
}

export function FeedbackInviteButton({ stayId, guestName, phone, hotelName, googleReviewUrl, invite: initial }: { stayId: string; guestName: string; phone: string | null; hotelName: string; googleReviewUrl: string | null; invite: BillFeedbackInvite | null }) {
  const notify = useNotify();
  const [invite, setInvite] = useState(initial);
  const [creating, setCreating] = useState(false);
  const [openNow, setOpenNow] = useState(false);
  const label = 'Send review & spin wheel link';

  if (!invite) {
    return (
      <Button
        variant="secondary"
        className="w-full"
        busy={creating}
        onClick={async () => {
          setCreating(true);
          try {
            setInvite(await apiRequest<BillFeedbackInvite>('POST', `/check-out/stays/${stayId}/feedback-invite`));
            setOpenNow(true);
          } catch (error) {
            notify(errorMessages(error).join(' '), 'error');
          } finally {
            setCreating(false);
          }
        }}
      >
        <Icon name="reviews" className="h-[18px] w-[18px]" />
        {label}
      </Button>
    );
  }
  return (
    <div className="flex flex-col gap-1 [&>button]:w-full">
      <SendOnWhatsApp
        key={openNow ? 'open' : 'closed'}
        label={label}
        guestName={guestName}
        phone={phone}
        message={feedbackInviteMessage(guestName, hotelName, googleReviewUrl, invite.link)}
        idPrefix={`checkout-feedback-${stayId}`}
        messageTestId="feedback-invite-message"
        initiallyOpen={openNow}
        onClose={() => setOpenNow(false)}
        onOpened={async () => {
          const updated = await apiRequest<BillFeedbackInvite>('POST', `/guest-feedback/${invite.id}/whatsapp-opened`).catch(() => null);
          if (updated) setInvite(updated);
        }}
      >
        {!phone && (
          <p className="m-0 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100" role="status">
            No phone number is saved for this guest: enter their WhatsApp number above.
          </p>
        )}
      </SendOnWhatsApp>
      <p className="m-0 text-xs text-slate-500" data-testid="feedback-invite-state">
        {invite.whatsappOpenedAt ? 'Link sent on WhatsApp. You can send it again.' : 'Link ready. Send it on WhatsApp.'}
      </p>
    </div>
  );
}
