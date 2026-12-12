// Shown when an All-in-One address has no published page.
import { siteFont } from '@/features/website/site-font';

export default function AllInOneNotFound() {
  return (
    <main className={`${siteFont.className} flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#f5f6fa] px-6 text-center`}>
      <h1 className="m-0 text-2xl font-extrabold text-[#2d7d62]">This page is not available</h1>
      <p className="m-0 max-w-md text-[15px] text-slate-500">The hotel may not have published this page yet, or the address is not correct.</p>
    </main>
  );
}
