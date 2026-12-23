// The business app's notification buttons, fixed on the right edge of the screen and centred vertically on every page
// (owner request 2026-11-30: "make these icons as fixed on right side vertically center"): Check-outs today and
// Arrival reminders (advance bookings 2 days before check-in, owner request 2026-12-09), Enquiry follow-ups, and New website bookings (only while there are
// any, owner request 2026-12-21). They are slim tabs attached to the screen edge, so pages keep their full width (owner request
// 2026-11-19) and the tabs only cover the outer margin, never a page's own buttons. Each opens its panel to the left
// (across the screen on phones). The strip itself lets clicks through.
'use client';

import { AppFeedbackDialog } from '@/features/app-feedback/app-feedback-dialog';
import { EnquiryReminderAlerts } from '@/features/enquiries/enquiry-reminders';
import { MaintenanceReminderPopup } from '@/features/maintenance/maintenance-reminder-popup';
import { ArrivalReminderAlerts } from '@/features/reservations/arrival-reminders';
import { WebsiteBookingAlerts } from '@/features/website/website-booking-alerts';
import { CheckoutAlerts } from './checkout-alerts';

// Renders the strip.
export function NotificationDock() {
  return (
    <div role="region" aria-label="Notifications" className="pointer-events-none fixed inset-y-0 right-0 z-40 flex flex-col items-end justify-center gap-2 print:hidden">
      <WebsiteBookingAlerts />
      <div className="pointer-events-auto">
        <CheckoutAlerts />
      </div>
      <div className="pointer-events-auto">
        <ArrivalReminderAlerts />
      </div>
      <div className="pointer-events-auto">
        <EnquiryReminderAlerts />
      </div>
      {/* Scheduled maintenance reminders open as a popup over the page (owner request 2026-12-11). */}
      <MaintenanceReminderPopup />
      {/* The CloudMyHotel rating: monthly from the 15th, or from the account menu (owner request 2026-12-11). */}
      <AppFeedbackDialog />
    </div>
  );
}
