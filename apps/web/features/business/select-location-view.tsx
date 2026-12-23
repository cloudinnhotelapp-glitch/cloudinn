// Location chooser shown after login when a user is assigned to several locations.
'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/ui/icons';
import { FormErrors } from '@/components/ui/fields';
import { LoadingState } from '@/components/ui/states';
import { errorMessages } from '@/lib/api-client';
import { BUSINESS_PATHS, useBusinessSession } from './business-session';

// Lists the user's assigned locations; choosing one asks the server to switch, then opens the dashboard. Once a location
// is chosen the list is replaced by "Opening …" until the dashboard shows (owner request 2026-11-28: the list stayed on
// screen while the dashboard loaded); if the switch fails, the list comes back with the error. Laid out like the role
// picker on /login (owner request 2026-12-23): centred title and compact centred cards with a green border, side by side.
export function SelectLocationView() {
  const router = useRouter();
  const { info, switchLocation, logout } = useBusinessSession();
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  // Loads the dashboard in the background so it opens quickly after a choice.
  useEffect(() => {
    router.prefetch(BUSINESS_PATHS.dashboard);
  }, [router]);

  // Selects the location and continues to the dashboard.
  async function choose(locationId: string) {
    setChosenId(locationId);
    setErrors([]);
    try {
      await switchLocation(locationId);
      router.replace(BUSINESS_PATHS.dashboard);
    } catch (error) {
      setErrors(errorMessages(error));
      setChosenId(null);
    }
  }

  const chosen = info?.locations.find((location) => location.id === chosenId);
  if (chosenId) {
    return (
      <section className="mx-auto flex max-w-md flex-col gap-4 pt-[min(14vh,9rem)]" data-testid="opening-location">
        <LoadingState label={`Opening ${chosen?.name ?? 'location'}…`} />
      </section>
    );
  }

  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col items-center gap-5 pt-[min(14vh,9rem)]">
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-white text-emerald-600 shadow-sm">
        <Icon name="mapPin" className="h-8 w-8" />
      </span>
      <h1 className="m-0 text-center text-2xl font-extrabold tracking-tight text-slate-800 sm:text-3xl dark:text-white">Choose a location</h1>
      {!info && <LoadingState />}
      <ul className="m-0 grid w-full list-none grid-cols-2 gap-2.5 p-0 sm:flex sm:flex-wrap sm:justify-center sm:gap-3" aria-label="Locations">
        {(info?.locations ?? []).map((location) => (
          <li key={location.id} className="sm:w-[200px]">
            <button
              type="button"
              onClick={() => void choose(location.id)}
              data-testid="location-card"
              className="flex h-full min-h-[120px] w-full cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-emerald-600 bg-white px-3 py-3 text-center shadow-sm transition-all hover:-translate-y-0.5 hover:border-emerald-700 hover:shadow-lg focus-visible:border-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-100"
            >
              <span className="mb-2 grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
                <Icon name="building" className="h-6 w-6" />
              </span>
              <span className="block text-[15px] font-semibold leading-tight text-slate-800">{location.name}</span>
              <span className="mt-1.5 inline-block rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-700">{location.code}</span>
            </button>
          </li>
        ))}
      </ul>
      <FormErrors messages={errors} />
      {/* On phones the header has no user menu and this page has no bottom bar, so signing out is offered here. */}
      <button type="button" onClick={() => void logout()} className="mt-2 cursor-pointer sm:hidden text-sm font-medium text-slate-500 underline-offset-4 hover:text-slate-700 hover:underline">
        Sign out
      </button>
    </section>
  );
}
