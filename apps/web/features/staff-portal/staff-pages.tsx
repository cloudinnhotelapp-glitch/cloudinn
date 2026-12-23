// Staff app pages: the simple frame with the employee's name and sign-out (no "Change password" link: owner request
// 2026-11-11) and the attendance page built from the existing attendance screens and APIs. No password change page: Staff
// cannot choose their own password; their Admin or the Super Admin sets it (owner request 2026-12-09).
// Each page waits for the session inside <StaffSessionGate>, so the layout always renders the page itself.
'use client';

import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { CloudInnLogo, CloudInnWordmark } from '@/components/brand/cloudinn-brand';
import { FormErrors } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { EmptyState, LoadingState } from '@/components/ui/states';
import { ProfileMenu } from '@/components/layout/profile-menu';
import { initials, titleCase } from '@/lib/format';
import { AttendanceDashboard } from '@/features/attendance/attendance-view';
import { MyAttendance } from '@/features/attendance/my-attendance-view';
import { errorMessages } from '@/lib/api-client';
import { STAFF_PATHS, StaffSessionGate, staffHasFeature, staffHome, useReadyStaffSession, useStaffSession } from './staff-session';


// The Staff app's pages (My Tasks added with housekeeping, owner decision 2026-11-16).
const STAFF_TABS = [
  { href: STAFF_PATHS.attendance, label: 'Attendance', icon: 'badge', feature: 'attendance' },
  { href: STAFF_PATHS.tasks, label: 'My Tasks', icon: 'sparkles', feature: 'housekeeping' },
] as const;

// The Staff app frame: brand, the employee's name and ID, sign-out, and the page menu. There is no business navigation.
// On phones (owner request 2026-11-16) it looks like a mobile app: a compact header and the menu as a fixed bar at the
// bottom of the screen. The header ends with the account chip and menu of the business app (owner request 2026-12-22):
// who is signed in, Zoom and Log out.
export function StaffShell({ children }: { children: ReactNode }) {
  const { info, logout } = useStaffSession();
  const pathname = usePathname();
  // Only the pages of features the business has (owner request 2026-12-21).
  const tabs = STAFF_TABS.filter((tab) => !info || staffHasFeature(info, tab.feature));
  // From desktop width the menu is a left sidebar like the business app (owner request 2026-12-22 "remove top tabs and use
  // left sidebar layout like other business users"); phones and tablets keep the header and the menu fixed at the bottom.
  return (
    <div className="flex min-h-screen flex-1 bg-background">
      <nav
        aria-label="Staff pages"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-shell-line bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(15,23,42,0.06)] backdrop-blur lg:sticky lg:inset-auto lg:top-0 lg:z-auto lg:flex lg:h-[calc(100vh/var(--app-zoom,1))] lg:w-[240px] lg:shrink-0 lg:flex-col lg:border-e lg:border-t-0 lg:bg-shell lg:pb-0 lg:shadow-none lg:backdrop-blur-none dark:border-slate-800 dark:bg-slate-950/95"
      >
        <div className="hidden h-16 shrink-0 items-center gap-3 px-6 lg:flex">
          <CloudInnLogo inverted className="h-10 w-10 shrink-0 border border-shell-line p-1 shadow-[0_0_15px_rgba(0,0,0,0.05)]" />
          <CloudInnWordmark className="truncate text-lg text-slate-800" />
        </div>
        <div className={`mx-auto grid w-full max-w-3xl lg:mx-0 lg:flex lg:max-w-none lg:flex-col lg:gap-0.5 lg:px-3 lg:py-4 ${tabs.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {tabs.map((tab) => {
            const active = pathname === tab.href;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? 'page' : undefined}
                className={`group flex flex-col items-center gap-1 px-3 pb-2 pt-2 text-xs font-semibold no-underline transition-colors lg:flex-row lg:gap-2.5 lg:rounded-xl lg:py-2 lg:text-[13px] lg:font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 ${
                  active ? 'text-brand-700 lg:bg-emerald-600 lg:text-white lg:shadow-md lg:shadow-emerald-600/10 dark:text-brand-300 lg:dark:text-white' : 'text-slate-500 hover:text-slate-800 lg:text-slate-700 lg:hover:bg-emerald-100/40 lg:hover:text-slate-900 dark:hover:text-slate-200 lg:dark:text-slate-300'
                }`}
              >
                <span className={`grid h-8 w-14 place-items-center rounded-full transition-colors lg:h-auto lg:w-auto ${active ? 'bg-brand-100 lg:bg-transparent dark:bg-brand-950 lg:dark:bg-transparent' : ''}`}>
                  <Icon name={tab.icon} filled={active} className="h-6 w-6 lg:h-[18px] lg:w-[18px]" />
                </span>
                {tab.label}
              </Link>
            );
          })}
        </div>
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-shell-line bg-shell/95 px-4 backdrop-blur sm:px-6 dark:border-slate-800 dark:bg-slate-950/95">
          <CloudInnLogo inverted className="h-10 w-10 shrink-0 border border-shell-line p-1 lg:hidden" />
          <CloudInnWordmark className="hidden text-lg text-slate-800 sm:inline lg:hidden" />
          {/* The account chip and menu like the other business users (owner request 2026-12-22 "staff header like other
              business users"): avatar, name and role; the menu shows who is signed in, Zoom and Log out.
              Staff have no theme switch or password change. */}
          <div className="ms-auto">
            <ProfileMenu
              initials={info ? initials(info.user.name) : '…'}
              name={info?.user.name ?? 'Signing in…'}
              subtitle={info ? titleCase(info.user.role) : 'Checking your session'}
              detailLines={info ? [...(info.user.employeeCode ? [`Employee ID ${info.user.employeeCode}`] : []), `${titleCase(info.user.role)} · ${info.business.name}`] : []}
              items={[{ label: 'Log out', icon: 'logOut', onSelect: () => void logout(), danger: true }]}
            />
          </div>
        </header>
        {/* Below desktop width the page leaves room for the bottom menu (and the phone's home indicator). */}
        <main className="mx-auto w-full max-w-5xl flex-1 p-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-6 lg:p-6">
          <InteractiveAfterHydration>{children}</InteractiveAfterHydration>
        </main>
      </div>
    </div>
  );
}

// The current time at the hotel, updated every minute.
function Clock({ timezone }: { timezone: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  // The server and the browser may render a different minute; the browser value wins without a hydration error.
  return <span data-testid="staff-clock" suppressHydrationWarning>{new Intl.DateTimeFormat('en-GB', { timeZone: timezone, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(now)}</span>;
}

// The Staff attendance page, shown once the session has loaded.
export function StaffAttendance() {
  return (
    <StaffSessionGate>
      <AttendancePage />
    </StaffSessionGate>
  );
}

// Who and where, the punch control, today's figures, the month, history, and corrections. Without the Attendance feature
// the page opens My Tasks, or says that nothing is available when Housekeeping is off too.
function AttendancePage() {
  const { info } = useReadyStaffSession();
  const router = useRouter();
  const location = info.locations.find((candidate) => candidate.id === info.activeLocationId);
  const attendance = staffHasFeature(info, 'attendance');
  const home = staffHome(info);
  useEffect(() => {
    if (!attendance && home !== STAFF_PATHS.attendance) router.replace(home);
  }, [attendance, home, router]);

  if (!attendance) return home === STAFF_PATHS.attendance ? <EmptyState message="Your hotel does not use the Staff app at the moment. Ask your manager." /> : <LoadingState />;
  if (info.locations.length === 0) return <EmptyState message="You are not assigned to an active office. Ask your manager to assign you." />;

  return (
    <div className="flex flex-col gap-6">
      {!location ? (
        <>
          <EmployeeCard />
          <EmptyState message="Choose your office to see your attendance." />
        </>
      ) : (
        <div key={location.id} className="flex flex-col gap-8">
          <AttendanceDashboard timezone={location.timezone} embedded whoSlot={<EmployeeCard strip />} />
          <MyAttendance timezone={location.timezone} embedded />
        </div>
      )}
    </div>
  );
}

// Who is signed in, the hotel's time, and the choice of office for a Staff member with several. Also on My Tasks when
// there is no Attendance page. "strip" is the small white strip inside the attendance header, the same look as the
// business app's attendance page (owner request 2026-12-22 "staff page use other users page style").
export function EmployeeCard({ strip = false }: { strip?: boolean }) {
  const { info, chooseLocation } = useReadyStaffSession();
  const [errors, setErrors] = useState<string[]>([]);
  const location = info.locations.find((candidate) => candidate.id === info.activeLocationId);
  const office = info.locations.length > 1 && (
    <label className="flex items-center gap-2 text-xs text-slate-500">
      Office
      <select
        aria-label="Office"
        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-sm text-slate-800"
        value={info.activeLocationId ?? ''}
        onChange={(e) => {
          setErrors([]);
          chooseLocation(e.target.value).catch((error: unknown) => setErrors(errorMessages(error)));
        }}
      >
        {!info.activeLocationId && <option value="">Choose…</option>}
        {info.locations.map((candidate) => (
          <option key={candidate.id} value={candidate.id}>
            {candidate.name}
          </option>
        ))}
      </select>
    </label>
  );
  const who = `${info.user.employeeCode ? `Employee ID ${info.user.employeeCode} · ` : ''}${info.business.name}`;
  if (strip) {
    return (
      <div className="flex flex-col gap-3">
        <section aria-label="Employee" className="flex w-fit max-w-full flex-wrap items-center gap-x-10 gap-y-3 rounded-2xl border border-slate-100 bg-white px-5 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex min-w-0 items-center gap-3">
            <Icon name="building" className="h-5 w-5 shrink-0 text-emerald-600" />
            <div className="min-w-0">
              <p className="m-0 truncate text-sm font-bold text-slate-900 dark:text-white">{info.user.name}</p>
              <p className="m-0 truncate text-xs text-slate-500">{who}</p>
            </div>
          </div>
          {location && (
            <div className="flex min-w-0 items-center gap-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
              <Icon name="calendar" className="h-5 w-5 shrink-0 text-emerald-600" />
              <Clock timezone={location.timezone} />
            </div>
          )}
          {office}
        </section>
        <FormErrors messages={errors} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Employee" className="ui-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="m-0 text-base font-bold text-slate-900">{info.user.name}</p>
          <p className="m-0 text-xs text-slate-500">{who}</p>
        </div>
        <div className="flex flex-col items-end gap-1 text-sm text-slate-700">
          {location && <Clock timezone={location.timezone} />}
          {office}
        </div>
      </section>
      <FormErrors messages={errors} />
    </div>
  );
}
