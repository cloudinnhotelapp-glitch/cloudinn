// Location chooser shown after login when a user is assigned to several locations.
'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormErrors } from '@/components/ui/fields';
import { LoadingState } from '@/components/ui/states';
import { errorMessages } from '@/lib/api-client';
import { BUSINESS_PATHS, useBusinessSession } from './business-session';

// Lists the user's assigned locations; choosing one asks the server to switch, then opens the dashboard. Once a location
// is chosen the list is replaced by "Opening …" until the dashboard shows (owner request 2026-11-28: the list stayed on
// screen while the dashboard loaded); if the switch fails, the list comes back with the error.
export function SelectLocationView() {
  const router = useRouter();
  const { info, switchLocation } = useBusinessSession();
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
      <section className="mx-auto flex max-w-md flex-col gap-4" data-testid="opening-location">
        <LoadingState label={`Opening ${chosen?.name ?? 'location'}…`} />
      </section>
    );
  }

  return (
    <section className="mx-auto flex max-w-md flex-col gap-4">
      <h1 className="ui-page-title">Choose a location</h1>
      {!info && <LoadingState />}
      <ul className="flex flex-col gap-2">
        {(info?.locations ?? []).map((location) => (
          <li key={location.id}>
            <Button variant="secondary" className="w-full justify-between" onClick={() => void choose(location.id)}>
              <span>{location.name}</span>
              <span className="font-mono text-xs text-slate-500">{location.code}</span>
            </Button>
          </li>
        ))}
      </ul>
      <FormErrors messages={errors} />
    </section>
  );
}
