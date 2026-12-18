// Public landing page for hotel and resort owners (/home, owner request 2026-12-08). Static apart from the pricing cards and
// the Contact us form, which saves a lead for the Super Admin.
import type { Metadata } from 'next';
import { LandingPage } from '@/features/landing/landing-page';

export const metadata: Metadata = {
  title: 'CloudMyHotel · Hotel and resort management software',
  description: 'Reservations, check-in, billing with GST, housekeeping, staff attendance, your own hotel website, and reports in one app. Plans from ₹4,000 for 3 months.',
  openGraph: {
    title: 'CloudMyHotel · Run your hotel or resort from one simple app',
    description: 'Reservations, check-in, bills, housekeeping, staff, and reports in one place. Plans from ₹4,000 for 3 months.',
    type: 'website',
  },
};

export default function HomeLandingPage() {
  return <LandingPage />;
}
