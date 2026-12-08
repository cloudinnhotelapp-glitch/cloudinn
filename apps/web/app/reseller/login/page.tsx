// Reseller login page (/reseller/login, owner request 2026-12-07), separate from the hotel and console logins.
// No green brand panel on the reseller pages; the brand green around the card instead (owner requests 2026-12-07).
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthFootnote, AuthHeading, AuthLayout } from '@/components/auth/auth-layout';
import { LoadingState } from '@/components/ui/states';
import { ResellerLoginForm } from '@/features/resellers/reseller-login-form';
import { RESELLER_PAGE_BACKGROUND } from '@/features/resellers/reseller-format';

export const metadata: Metadata = { title: 'Reseller login · CloudInn' };

// The form reads "?next=" from the URL, so it sits inside Suspense.
export default function ResellerLoginPage() {
  return (
    <AuthLayout footnote="Reseller partners" homeHref="/reseller" brandPanel={false} pageBackground={RESELLER_PAGE_BACKGROUND}>
      <AuthHeading title="Reseller login" subtitle="Sign in with the username the CloudInn team gave you." />
      <Suspense fallback={<LoadingState />}>
        <ResellerLoginForm />
      </Suspense>
      <AuthFootnote text="Want to refer a business?" linkLabel="Register a business" href="/reseller/register" />
    </AuthLayout>
  );
}
