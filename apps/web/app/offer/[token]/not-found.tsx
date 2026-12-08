// Shown when an offer link is wrong, or the offer was deleted.
import { siteFont } from '@/features/website/site-font';

export default function OfferNotFound() {
  return (
    <main className={`${siteFont.className} flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#f5f6fa] px-6 text-center`}>
      <h1 className="m-0 text-2xl font-extrabold text-[#2f5bea]">This offer is not available</h1>
      <p className="m-0 max-w-md text-[15px] text-slate-500">The offer may have ended, or the link is not correct.</p>
    </main>
  );
}
