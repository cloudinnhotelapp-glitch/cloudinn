// Public business referral form (/reseller/register, owner request 2026-12-07): anyone with a valid coupon code can refer a
// business. The referral waits for the Super Admin's review; no CloudMyHotel account is created here.
// No green brand panel on the reseller pages, a wider card for the form, and the brand green around it (owner requests 2026-12-07).
import type { Metadata } from 'next';
import { AuthFootnote, AuthHeading, AuthLayout } from '@/components/auth/auth-layout';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { ReferralForm } from '@/features/resellers/referral-form';
import { RESELLER_PAGE_BACKGROUND } from '@/features/resellers/reseller-format';

export const metadata: Metadata = { title: 'Refer a business · CloudMyHotel' };

export default function ResellerRegisterPage() {
  return (
    <AuthLayout footnote="Reseller partners" homeHref="/reseller" brandPanel={false} cardWidth="max-w-3xl" pageBackground={RESELLER_PAGE_BACKGROUND}>
      <AuthHeading title="Refer a business" subtitle="Enter your coupon code and the business details." />
      <InteractiveAfterHydration>
        <ReferralForm mode="public" />
      </InteractiveAfterHydration>
      <AuthFootnote text="Already a reseller?" linkLabel="Log in" href="/reseller/login" />
    </AuthLayout>
  );
}
