// One role option inside the role-selection popup on /login, styled like the reference popup's option cards: white,
// 16px radius, 2px slate-200 border (slate-300 on hover; emerald-500 with an emerald-100 ring when focused), a large tinted
// icon tile (48px on phones, 56px from sm), a bold title, and a small uppercase badge, all centred (owner request 2026-12-23,
// like the reference role picker; left-aligned 2026-11-19 to 2026-12-23); no description (owner request 2026-11-18: "remove description from the
// boxes and increase icon sizes"). The Staff card (owner request 2026-11-11)
// looks the same and opens the separate staff sign-in.
import Link from 'next/link';
import { Icon, type IconName } from '@/components/ui/icons';
import { T } from '@/lib/i18n/language-scope';
import type { RoleOption } from './business-roles';

// Per-role colours (the reference uses violet, blue, and emerald for its three main options).
const LOOKS: Record<RoleOption['slug'], { tile: string; badge: string; label: string }> = {
  admin: { tile: 'bg-violet-50 text-violet-600', badge: 'bg-violet-100 text-violet-700', label: 'Management' },
  manager: { tile: 'bg-blue-50 text-blue-600', badge: 'bg-blue-100 text-blue-700', label: 'Operations' },
  receptionist: { tile: 'bg-emerald-50 text-emerald-600', badge: 'bg-emerald-100 text-emerald-700', label: 'Front desk' },
};

// Renders the whole card as one link to that role's login page (keeping any "?next=" return address).
export function RoleCard({ option, next }: { option: RoleOption; next: string | null }) {
  const href = next ? `/login/${option.slug}?next=${encodeURIComponent(next)}` : `/login/${option.slug}`;
  return <ChoiceCard href={href} cta={option.cta} icon={option.icon} title={option.title.replace(' Login', '')} look={LOOKS[option.slug]} />;
}

// The Staff card: employees sign in separately to record their attendance (a business-app return address does not apply).
export function StaffCard() {
  return (
    <ChoiceCard
      href="/login/staff"
      cta="Continue as Staff"
      icon="badge"
      title="Staff"
      look={{ tile: 'bg-amber-50 text-amber-600', badge: 'bg-amber-100 text-amber-700', label: 'Attendance' }}
    />
  );
}

// One card: the whole card is a single link.
function ChoiceCard({ href, cta, icon, title, look }: { href: string; cta: string; icon: IconName; title: string; look: { tile: string; badge: string; label: string } }) {
  return (
    <Link
      href={href}
      aria-label={cta}
      className="flex h-full min-h-[120px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-emerald-600 bg-white px-3 py-3 text-center shadow-sm no-underline transition-all hover:-translate-y-0.5 hover:border-emerald-700 hover:shadow-lg focus-visible:border-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-100"
    >
      <span className={`mb-2 grid h-10 w-10 place-items-center rounded-xl ${look.tile}`}>
        <Icon name={icon} className="h-6 w-6" />
      </span>
      <span className="m-0 block text-[15px] font-semibold leading-tight text-slate-800">
        <T>{title}</T>
      </span>
      <span className={`mt-1.5 inline-block rounded px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider ${look.badge}`}>
        <T>{look.label}</T>
      </span>
    </Link>
  );
}
