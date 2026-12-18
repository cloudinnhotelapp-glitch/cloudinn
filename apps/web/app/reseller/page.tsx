// Public landing page of the reseller programme (/reseller, owner request 2026-12-07). Static: the same for every visitor.
import type { Metadata } from 'next';
import { ResellerLanding } from '@/features/resellers/reseller-landing';

export const metadata: Metadata = {
  title: 'Become a CloudMyHotel reseller · Earn commission on hotel subscriptions',
  description: 'Refer hotels to CloudMyHotel with your coupon code and earn commission on their subscription payments. Track referrals, your commission wallet, and withdrawals.',
  openGraph: {
    title: 'CloudMyHotel reseller programme',
    description: 'Refer hotels to CloudMyHotel and earn commission on their subscriptions.',
    type: 'website',
  },
};

export default function ResellerLandingPage() {
  return <ResellerLanding />;
}
