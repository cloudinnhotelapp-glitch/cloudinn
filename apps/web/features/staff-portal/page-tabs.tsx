// Tabs of the Staff Management menu items that hold two pages (owner requests 2026-12-21 "these two make it one page" and
// "make these together in one page"): the daily or per-person page, and its monthly report. Both pages of an item need the
// same permission.
'use client';

import Link from 'next/link';

const ATTENDANCE_TABS = [
  { label: 'Daily Attendance', href: '/attendance/manage' },
  { label: 'Attendance Report', href: '/attendance/manage/report' },
] as const;

const SALARY_TABS = [
  { label: 'Salary Details', href: '/salary' },
  { label: 'Salary Report', href: '/salary/report' },
] as const;

// Links drawn as tabs, with the open page marked.
function PageTabs<T extends { label: string; href: string }>({ label, tabs, current }: { label: string; tabs: readonly T[]; current: T['href'] }) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-2">
      {tabs.map((tab) => (
        <Link key={tab.href} href={tab.href} aria-current={tab.href === current ? 'page' : undefined} className="ui-filter-pill">
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

// The two pages of Staff Attendance.
export function AttendanceTabs({ current }: { current: (typeof ATTENDANCE_TABS)[number]['href'] }) {
  return <PageTabs label="Staff attendance sections" tabs={ATTENDANCE_TABS} current={current} />;
}

// The two pages of Salary.
export function SalaryTabs({ current }: { current: (typeof SALARY_TABS)[number]['href'] }) {
  return <PageTabs label="Salary sections" tabs={SALARY_TABS} current={current} />;
}
