// The AI Assistant's floating button at the bottom right of every business page (owner request 2026-12-12: "remove ai
// assistant from left menu and use right side bottom with attractive icon and color"). A round gradient button with the
// assistant icon, a soft glow and a small "AI" badge; it opens /ai-assistant. On phones it sits above the bottom bar. It is
// shown only to users who may use the assistant (its permission, which also follows the business's "AI Assistant"
// feature), and not on the assistant page itself.
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon } from '@/components/ui/icons';
import { useBusinessSession } from '@/features/business/business-session';

export function AssistantLauncher() {
  const { can } = useBusinessSession();
  const pathname = usePathname();
  if (!can('assistant.use') || pathname === '/ai-assistant') return null;
  return (
    <Link
      href="/ai-assistant"
      aria-label="Open AI Assistant"
      title="AI Assistant — ask in Malayalam or English"
      data-testid="assistant-launcher"
      className="group fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-40 flex items-center rounded-full outline-none focus-visible:ring-4 focus-visible:ring-sky-300/70 sm:bottom-6 sm:right-6 print:hidden"
    >
      {/* The label slides out on hover (wide screens). It is placed outside the button's box, so only the round button takes
          clicks and the page under the invisible label stays clickable (found 2026-12-12). */}
      <span className="pointer-events-none absolute right-full top-1/2 mr-2 hidden -translate-y-1/2 translate-x-2 whitespace-nowrap rounded-full bg-slate-900/90 px-3 py-1.5 text-xs font-semibold text-white opacity-0 shadow-lg transition-all duration-200 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100 sm:block">
        AI Assistant
      </span>
      <span className="relative flex h-14 w-14 items-center justify-center">
        <span className="absolute inset-0 rounded-full bg-gradient-to-br from-emerald-400 via-teal-500 to-sky-500 opacity-60 blur-md transition-opacity group-hover:opacity-90 motion-safe:animate-pulse" aria-hidden="true" />
        <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 via-teal-500 to-sky-600 text-white shadow-xl ring-2 ring-white/70 transition-transform duration-200 group-hover:scale-105 group-active:scale-95 dark:ring-slate-900/70">
          <Icon name="assistant" className="h-7 w-7" />
        </span>
        <span className="absolute -right-1 -top-1 flex h-5 items-center gap-0.5 rounded-full bg-amber-400 px-1.5 text-[10px] font-bold text-slate-900 shadow ring-2 ring-white dark:ring-slate-900" aria-hidden="true">
          <Icon name="sparkles" className="h-3 w-3" />
          AI
        </span>
      </span>
    </Link>
  );
}
