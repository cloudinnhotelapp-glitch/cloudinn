// Business Settings page (/settings), opened from the Settings item at the bottom of the sidebar (owner decision
// 2026-11-16). It gathers what used to be separate sidebar items: Property Setup (Floors, Room Types, and Rooms, for users
// who may view the property), Location Details (Admins: the active location's name, address, tax rate, and check-in and
// check-out times; owner request 2026-11-24). The Archived card was removed at the owner's request (2026-11-27); deleted
// bookings are found with the Archived status filter of the booking lists. The Change Password card was removed at the
// owner's request (2026-12-11); the password is changed from the account menu (Change password, /change-password).
'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { PastelTile, type PastelTone } from '@/components/ui/pastel-tile';
import type { IconName } from '@/components/ui/icons';
import { useBusinessSession } from './business-session';
import { BusinessLogoForm } from './business-logo-form';
import { GrcNumberingForm } from './grc-numbering-form';
import { LocationSettingsForm } from './location-settings-form';

// The Property Setup tabs, each opened from its own tile.
const PROPERTY_LINKS: { label: string; href: string; icon: IconName; tone: PastelTone }[] = [
  { label: 'Floors', href: '/property/floors', icon: 'floors', tone: 'blue' },
  { label: 'Room Types', href: '/property/room-types', icon: 'tag', tone: 'lavender' },
  { label: 'Rooms', href: '/property/rooms', icon: 'hotel', tone: 'green' },
  // Conference halls and their rates (owner request 2026-11-27).
  { label: 'Conference Halls', href: '/property/conference-halls', icon: 'hall', tone: 'peach' },
];

// One titled card of the Settings page.
function SettingsCard({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h2 id={id} className="m-0 text-base font-extrabold text-slate-800 dark:text-white">
        {title}
      </h2>
      {children}
    </section>
  );
}

// Renders the Settings page.
export function SettingsView() {
  const { can } = useBusinessSession();
  return (
    <div className="flex flex-col gap-5">
      <h1 className="ui-page-title">Settings</h1>
      {can('property.view') && (
        <SettingsCard id="settings-property" title="Property Setup">
          <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4">
            {PROPERTY_LINKS.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="group block rounded-2xl no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500">
                  <PastelTile tone={item.tone} icon={item.icon} label={item.label} />
                </Link>
              </li>
            ))}
          </ul>
        </SettingsCard>
      )}
      {can('location.manage') && (
        <SettingsCard id="settings-location" title="Location Details">
          <LocationSettingsForm />
        </SettingsCard>
      )}
      {/* The business logo printed on invoices (owner request 2026-12-18; Admins). */}
      {can('location.manage') && (
        <SettingsCard id="settings-logo" title="Business Logo">
          <BusinessLogoForm />
        </SettingsCard>
      )}
      {/* The business's GRC number format (owner request 2026-12-11; Admins, permission "grc.manage"). */}
      {can('grc.manage') && (
        <SettingsCard id="settings-grc" title="GRC Number Configuration">
          <GrcNumberingForm apiPath="/grc-numbering" />
        </SettingsCard>
      )}
    </div>
  );
}
