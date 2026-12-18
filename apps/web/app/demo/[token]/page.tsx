// A 1-Day Demo's own page (/demo/<token>, owner request 2026-12-11): the link a visitor got from Request demo on the home or
// reseller page. It shows the demo hotel and when the demo ends, and signs in with the shared demo login. The unguessable
// token is the key (read in the browser); search engines are asked not to index it.
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthLayout } from '@/components/auth/auth-layout';
import { DemoSignInFromAddress } from '@/features/demo/demo-sign-in';

export const metadata: Metadata = { title: '1-Day Demo · CloudMyHotel', robots: { index: false, follow: false } };

export default function DemoPage() {
  return (
    <AuthLayout footnote="Your 1-Day Demo of CloudMyHotel" homeHref="/home">
      <Suspense fallback={<p className="m-0 text-sm text-slate-500">Loading your demo…</p>}>
        <DemoSignInFromAddress />
      </Suspense>
    </AuthLayout>
  );
}
