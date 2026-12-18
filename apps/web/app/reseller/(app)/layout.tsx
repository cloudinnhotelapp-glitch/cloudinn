// Layout of the signed-in reseller pages (owner request 2026-12-07): notifications, the reseller session check, and the frame.
import type { Metadata } from 'next';
import { Suspense, type ReactNode } from 'react';
import { NotificationsProvider } from '@/components/ui/notifications';
import { LoadingState } from '@/components/ui/states';
import { ResellerShell } from '@/features/resellers/reseller-shell';
import { ResellerSessionLoader } from '@/features/resellers/server-session';

export const metadata: Metadata = { title: 'Reseller · CloudMyHotel' };

export default function ResellerAppLayout({ children }: { children: ReactNode }) {
  return (
    <NotificationsProvider>
      <Suspense fallback={<LoadingState label="Checking your session…" />}>
        <ResellerSessionLoader>
          <ResellerShell>{children}</ResellerShell>
        </ResellerSessionLoader>
      </Suspense>
    </NotificationsProvider>
  );
}
