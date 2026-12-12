// New business setup page for the Super Admin (/super-admin/businesses/new, owner request 2026-11-16: a page instead of
// the popup, with everything a new hotel needs). Seven steps: Business details, Locations, Floors, Room types, Rooms,
// Conference halls (owner request 2026-11-27), and Business users. The business is created in the first step; the others open once it exists, and the address keeps
// the business and the step (?id=…&step=…) so a reload or a shared link continues where it was. Every step uses the
// existing forms and managers and the existing Super Admin API, with the same rules as the business and location pages.
'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import type { BusinessDetail, BusinessUserDetail, LocationDetail, Paginated } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Field, inputClass } from '@/components/ui/fields';
import { Icon, type IconName } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { HallsManager } from '@/features/conference-halls/halls-manager';
import { FloorsManager } from '@/features/property/floors-manager';
import { RoomsManager } from '@/features/property/rooms-manager';
import { RoomTypesManager } from '@/features/property/room-types-manager';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest } from '@/lib/api-client';
import { titleCase } from '@/lib/format';
import { BusinessForm, businessFormValues } from './business-form';
import { LocationForm, locationFormValues } from './location-form';
import { BusinessUserForm } from './user-create-view';
import { StepCard as SharedStepCard, StepLocationPicker, StepNav } from './business-steps';

// The steps, in setup order.
const STEPS = [
  { id: 'business', label: 'Business details', icon: 'building' },
  { id: 'locations', label: 'Locations', icon: 'mapPin' },
  // Floors and room types share one step (owner request 2026-12-11); the old ?step=room-types opens it too.
  { id: 'floors', label: 'Floors & room types', icon: 'floors' },
  { id: 'rooms', label: 'Rooms', icon: 'bed' },
  { id: 'halls', label: 'Conference halls (optional)', icon: 'hall' },
  { id: 'users', label: 'Business users', icon: 'users' },
] as const satisfies readonly { id: string; label: string; icon: IconName }[];
type StepId = (typeof STEPS)[number]['id'];

// One step's card (shared with the business page).
function StepCard(props: { number: number; title: string; children: ReactNode }) {
  return <SharedStepCard total={STEPS.length} {...props} />;
}

// Renders the setup page.
export function BusinessSetupView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const notify = useNotify();
  const businessId = params.get('id');
  const requested = (params.get('step') === 'room-types' ? 'floors' : params.get('step')) as StepId | null;
  const step: StepId = businessId && requested && STEPS.some((s) => s.id === requested) ? requested : businessId ? 'locations' : 'business';
  const business = useApiQuery<BusinessDetail>(businessId ? `/super-admin/businesses/${businessId}` : null);
  const locations = useApiQuery<Paginated<LocationDetail>>(businessId ? `/super-admin/businesses/${businessId}/locations` : null, { pageSize: 100 });
  const users = useApiQuery<Paginated<BusinessUserDetail>>(businessId ? `/super-admin/businesses/${businessId}/users` : null, { pageSize: 100 });
  // Forms are re-created after each save, so the next entry starts empty.
  const [formKey, setFormKey] = useState(0);
  // A business created from an enquiry (Sales Leads → Create business) or with a referral code (owner request
  // 2026-12-12): the code links it to the referring business for the referral program.
  const salesLeadId = params.get('lead');
  const [referralCode, setReferralCode] = useState(params.get('ref') ?? '');
  const [chosenLocation, setChosenLocation] = useState('');
  const locationList = locations.data?.items ?? [];
  const locationId = locationList.some((l) => l.id === chosenLocation) ? chosenLocation : (locationList[0]?.id ?? '');

  // Opens a step (keeping the business in the address).
  const go = (next: StepId, id = businessId) => router.replace(`${pathname}?${new URLSearchParams(id ? { id, step: next } : { step: next }).toString()}`);
  const index = STEPS.findIndex((s) => s.id === step);
  const nextStep = STEPS[index + 1];
  const previousStep = STEPS[index - 1];

  if (businessId && business.error) return <ErrorState error={business.error} onRetry={business.reload} />;
  if (businessId && !business.data) return <LoadingState />;

  // The location picker of the floor, room type, and room steps.
  const locationPicker = <StepLocationPicker id="setup-location" locations={locationList} value={locationId} onChange={setChosenLocation} />;
  const needsLocation = locationList.length === 0 && (
    <EmptyState message="Add a location first: floors, room types, rooms, and conference halls belong to a location." />
  );
  const apiBase = `/super-admin/locations/${locationId}`;

  return (
    <section className="flex flex-col gap-5">
      <Link href="/super-admin/businesses" className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-slate-500 transition-colors hover:text-brand-700">
        ← Businesses
      </Link>
      <div>
        <h1 className="ui-page-title">{business.data ? `Set up ${business.data.name}` : 'New business'}</h1>
      </div>

      <StepNav label="Setup steps" steps={STEPS} current={step} onSelect={(id) => go(id)} isLocked={(item) => !businessId && item.id !== 'business'} />

      {step === 'business' && (
        <StepCard number={1} title="Business details">
          <div>
            <BusinessForm
              wide
              key={business.data?.updatedAt ?? 'new'}
              initial={business.data ? businessFormValues(business.data) : { ...businessFormValues(), name: params.get('name') ?? '', contactEmail: params.get('email') ?? '', contactPhone: params.get('phone') ?? '' }}
              extraFields={
                business.data ? undefined : (
                  <Field id="business-referral-code" label="Referral code" hint="Optional. The Refer & Earn code of the business that referred this one.">
                    <input id="business-referral-code" className={`${inputClass} font-mono uppercase`} maxLength={16} autoComplete="off" value={referralCode} onChange={(e) => setReferralCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
                  </Field>
                )
              }
              submitLabel={business.data ? 'Save details' : 'Create business and continue'}
              onSubmit={async (values) => {
                if (business.data) {
                  await apiRequest<BusinessDetail>('PATCH', `/super-admin/businesses/${business.data.id}`, { body: values });
                  notify('Business details saved.');
                  business.reload();
                  return;
                }
                const created = await apiRequest<BusinessDetail>('POST', '/super-admin/businesses', { body: { ...values, referralCode: referralCode.trim() || null, ...(salesLeadId ? { salesLeadId } : {}) } });
                notify(`Business "${created.name}" created. Now add its locations.`);
                go('locations', created.id);
              }}
            />
          </div>
        </StepCard>
      )}

      {step === 'locations' && (
        <StepCard number={2} title="Locations">
          {locations.error ? <ErrorState error={locations.error} onRetry={locations.reload} /> : null}
          {locationList.length > 0 && (
            <ul aria-label="Locations of this business" className="m-0 flex list-none flex-col gap-2 p-0">
              {locationList.map((location) => (
                <li key={location.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-4 py-2.5 dark:border-slate-800">
                  <span>
                    <span className="font-semibold text-slate-900 dark:text-white">{location.name}</span>
                    <span className="ml-2 text-xs text-slate-500">
                      {location.code} · {location.timezone} · {location.currencyCode}
                    </span>
                  </span>
                  <StatusBadge status={location.status} />
                </li>
              ))}
            </ul>
          )}
          <h3 className="m-0 text-sm font-bold text-slate-800 dark:text-slate-100">{locationList.length > 0 ? 'Add another location' : 'Add the first location'}</h3>
          <div className="max-w-2xl">
            <LocationForm
              key={formKey}
              initial={locationFormValues()}
              submitLabel="Add location"
              onSubmit={async (values) => {
                const created = await apiRequest<LocationDetail>('POST', `/super-admin/businesses/${businessId}/locations`, { body: values });
                notify(`Location "${created.name}" added.`);
                setChosenLocation(created.id);
                setFormKey((value) => value + 1);
                locations.reload();
              }}
            />
          </div>
        </StepCard>
      )}

      {step === 'floors' && (
        <StepCard number={3} title="Floors & room types">
          {needsLocation || (
            <div className="flex flex-col gap-5">
              {locationPicker}
              <FloorsManager key={`floors-${locationId}`} apiBase={apiBase} canManage />
              <RoomTypesManager key={`types-${locationId}`} apiBase={apiBase} canManage />
            </div>
          )}
        </StepCard>
      )}

      {step === 'rooms' && (
        <StepCard number={4} title="Rooms">
          {needsLocation || (
            <>
              {locationPicker}
              <RoomsManager key={locationId} apiBase={apiBase} canManage />
            </>
          )}
        </StepCard>
      )}

      {/* Conference halls of the location (owner request 2026-11-27); optional, a hotel without halls skips this step. */}
      {step === 'halls' && (
        <StepCard number={5} title="Conference halls">
          {needsLocation || (
            <>
              {locationPicker}
              <HallsManager key={locationId} apiBase={apiBase} canManage />
            </>
          )}
        </StepCard>
      )}

      {step === 'users' && (
        <StepCard number={6} title="Business users">
          {users.error ? <ErrorState error={users.error} onRetry={users.reload} /> : null}
          {(users.data?.items.length ?? 0) > 0 && (
            <ul aria-label="Users of this business" className="m-0 flex list-none flex-col gap-2 p-0">
              {users.data!.items.map((user) => (
                <li key={user.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-4 py-2.5 dark:border-slate-800">
                  <span>
                    <span className="font-semibold text-slate-900 dark:text-white">{user.name}</span>
                    <span className="ml-2 text-xs text-slate-500">{user.email}</span>
                  </span>
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{titleCase(user.role)}</span>
                </li>
              ))}
            </ul>
          )}
          <h3 className="m-0 text-sm font-bold text-slate-800 dark:text-slate-100">Add a user</h3>
          <div className="max-w-xl">
            <BusinessUserForm
              key={formKey}
              businessId={businessId!}
              onCreated={(user) => {
                notify(`User ${user.email} created. They can sign in with the initial password.`);
                setFormKey((value) => value + 1);
                users.reload();
              }}
            />
          </div>
        </StepCard>
      )}

      {businessId && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            {previousStep && (
              <Button variant="secondary" onClick={() => go(previousStep.id)}>
                <Icon name="chevronLeft" className="h-[18px] w-[18px]" />
                {previousStep.label}
              </Button>
            )}
          </div>
          {nextStep ? (
            <Button onClick={() => go(nextStep.id)}>
              Next: {nextStep.label}
              <Icon name="chevronRight" className="h-[18px] w-[18px]" />
            </Button>
          ) : (
            <Button onClick={() => router.push(`/super-admin/businesses/${businessId}`)}>
              <Icon name="checkCircle" className="h-[18px] w-[18px]" />
              Finish setup
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
