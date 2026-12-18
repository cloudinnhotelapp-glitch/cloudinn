// Public business registration (owner request 2026-12-18, "Customer Business Onboarding System"): hotel owners send their
// details for the Super Admin to review, configure, approve, and activate.
import type { Metadata } from 'next';
import { BusinessRegistrationForm } from '@/features/onboarding/business-registration-form';

export const metadata: Metadata = {
  title: 'Register your property · CloudMyHotel',
  description: 'Register your hotel, resort, or homestay with CloudMyHotel. Our team sets up your rooms, prices, and GST, and sends your login.',
};

export default function RegisterBusinessPage() {
  return <BusinessRegistrationForm />;
}
