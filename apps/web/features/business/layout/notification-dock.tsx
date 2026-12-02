// The business app's notification buttons, fixed on the right edge of the screen and centred vertically on every page
// (owner request 2026-11-30: "make these icons as fixed on right side vertically center"): Check-outs today and
// Enquiry follow-ups. They are slim tabs attached to the screen edge, so pages keep their full width (owner request
// 2026-11-19) and the tabs only cover the outer margin, never a page's own buttons. Each opens its panel to the left
// (across the screen on phones). The strip itself lets clicks through.
'use client';

import { EnquiryReminderAlerts } from '@/features/enquiries/enquiry-reminders';
import { CheckoutAlerts } from './checkout-alerts';

// Renders the strip.
export function NotificationDock() {
  return (
    <div role="region" aria-label="Notifications" className="pointer-events-none fixed inset-y-0 right-0 z-40 flex flex-col items-end justify-center gap-2 print:hidden">
      <div className="pointer-events-auto">
        <CheckoutAlerts />
      </div>
      <div className="pointer-events-auto">
        <EnquiryReminderAlerts />
      </div>
    </div>
  );
}
