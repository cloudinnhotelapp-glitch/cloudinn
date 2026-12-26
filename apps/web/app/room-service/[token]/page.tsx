// Guest room service menu (owner request 2026-12-24): opened from the hotel's common QR code. Public, no sign-in.
import type { Metadata, Viewport } from 'next';
import { Suspense } from 'react';
import { GuestMenu } from '@/features/room-service/guest-menu';

export const metadata: Metadata = { title: 'Room Service', robots: { index: false, follow: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0f172a' };

async function Menu({ params }: { params: PageProps<'/room-service/[token]'>['params'] }) {
  const { token } = await params;
  return <GuestMenu token={token} />;
}

export default function RoomServicePage({ params }: PageProps<'/room-service/[token]'>) {
  return (
    <Suspense fallback={null}>
      <Menu params={params} />
    </Suspense>
  );
}
