// Business login entry page (/login): the shared sign-in layout (no app header, footer, or navigation) with the
// role-selection popup open on top; choosing Admin, Manager, or Receptionist opens that role's login page.
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthLayout } from '@/components/auth/auth-layout';
import { T } from '@/lib/i18n/language-scope';
import { RoleSelection, RoleSelectionFromAddress } from '@/features/business/login/role-selection';

// Browser tab title.
export const metadata: Metadata = { title: 'Business login · CloudMyHotel' };

// Renders the page behind the popup and the popup itself. Reading "?next=" from the URL needs Suspense; its fallback is
// the same popup without the return address, so the popup is in the first HTML and shows at once (owner report
// 2026-11-17: the page behind it used to show first).
export default function BusinessLoginPage() {
  return (
    <AuthLayout footnote="Secure business sign-in">
      {/* Plain text, not a heading: the popup's title is the page heading while it is open. */}
      <div className="mb-4">
        <p className="m-0 mb-1 text-2xl font-black text-slate-900 sm:text-3xl">
          <T>Business sign-in</T>
        </p>
        <p className="m-0 text-sm text-slate-500">
          <T>Choose your role to open the matching sign-in page.</T>
        </p>
      </div>
      {/* The Super Admin's background for the role page (owner request 2026-12-23): a small style sheet from the API
          (empty for the default look). React puts it in the head and the page waits for it, so the background shows
          from the first paint while the page itself stays static. */}
      {/* eslint-disable-next-line @next/next/no-css-tags -- the API builds this sheet from the Super Admin setting */}
      <link rel="stylesheet" href="/api/v1/login-appearance/style.css" precedence="login-appearance" />
      <Suspense fallback={<RoleSelection next={null} />}>
        <RoleSelectionFromAddress />
      </Suspense>
    </AuthLayout>
  );
}
