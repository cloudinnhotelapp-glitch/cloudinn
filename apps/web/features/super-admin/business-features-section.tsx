// Features step of the Super Admin's business page (owner request 2026-12-09: "Enable or disable individual features for
// each business through Super Admin"): one switch per feature. Changes take effect for the business's users on their next
// click (menus hide the feature and its pages are refused); nothing is deleted, so switching a feature back on restores
// it with its data. Saved together with one button, after a confirmation that names what changes. A feature added after
// 2026-12-12 is marked "New": it stays hidden from the business's users until the Super Admin switches it on here (owner
// request 2026-12-12).
'use client';

import { useState } from 'react';
import type { BusinessFeatureKey, BusinessFeatures } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useNotify } from '@/components/ui/notifications';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest } from '@/lib/api-client';

// The step's content: the switches and the Save button.
export function BusinessFeaturesSection({ businessId, businessName }: { businessId: string; businessName: string }) {
  const notify = useNotify();
  const query = useApiQuery<BusinessFeatures>(`/super-admin/businesses/${businessId}/features`);
  const [draft, setDraft] = useState<Record<string, boolean> | null>(null);
  const [confirming, setConfirming] = useState(false);

  if (query.error && !query.data) return <ErrorState error={query.error} onRetry={query.reload} />;
  if (!query.data) return <LoadingState />;
  const saved = query.data.features;
  const enabled = (key: BusinessFeatureKey) => draft?.[key] ?? saved.find((feature) => feature.key === key)!.enabled;
  const changes = saved.filter((feature) => enabled(feature.key) !== feature.enabled);
  const turningOff = changes.filter((feature) => !enabled(feature.key));
  const turningOn = changes.filter((feature) => enabled(feature.key));
  const offCount = saved.filter((feature) => !enabled(feature.key)).length;
  const waitingNew = saved.filter((feature) => !feature.shownByDefault && !enabled(feature.key)).length;

  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-sm text-slate-500">
        Switch off what {businessName} does not use. Its users no longer see a switched-off feature in the menu and cannot open it. Nothing is deleted: switching it back on brings it back with its data.
      </p>
      <p className="m-0 text-sm text-slate-500">New features are hidden from every business until you switch them on here for that business.</p>
      <ul aria-label="Features" className="m-0 grid list-none grid-cols-1 gap-2 p-0 md:grid-cols-2">
        {saved.map((feature) => {
          const on = enabled(feature.key);
          return (
            <li key={feature.key} className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${on ? 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900' : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40'}`}>
              <span className="min-w-0 flex-1">
                <span className={`flex flex-wrap items-center gap-2 text-sm font-semibold ${on ? 'text-slate-800 dark:text-slate-100' : 'text-slate-500'}`}>
                  {feature.label}
                  {!feature.shownByDefault && <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-blue-800 dark:bg-blue-950 dark:text-blue-200">New</span>}
                </span>
                <span className="block text-xs text-slate-500">{feature.description}</span>
                {!feature.shownByDefault && !on && <span className="block text-xs font-medium text-blue-700 dark:text-blue-300">Hidden from this business until you switch it on.</span>}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={feature.label}
                onClick={() => setDraft((current) => ({ ...(current ?? {}), [feature.key]: !on }))}
                className={`relative h-6 w-11 shrink-0 rounded-full border-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 ${on ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'}`}
              >
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] ${on ? 'left-[22px]' : 'left-0.5'}`} />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm text-slate-500" data-testid="features-summary">
          {offCount === 0 ? 'Every feature is on.' : `${offCount} feature${offCount === 1 ? '' : 's'} switched off${waitingNew > 0 ? ` (${waitingNew} new, not allowed yet)` : ''}.`}
        </span>
        <div className="flex gap-2">
          {changes.length > 0 && (
            <Button variant="secondary" onClick={() => setDraft(null)}>
              Undo changes
            </Button>
          )}
          <Button disabled={changes.length === 0} onClick={() => setConfirming(true)}>
            Save features
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={confirming}
        title={`Save features for ${businessName}?`}
        description="The change applies to every user of this business straight away."
        confirmLabel="Save features"
        onClose={() => setConfirming(false)}
        onConfirm={async () => {
          const disabledFeatures = saved.filter((feature) => !enabled(feature.key)).map((feature) => feature.key);
          await apiRequest<BusinessFeatures>('PUT', `/super-admin/businesses/${businessId}/features`, { body: { disabledFeatures } });
          notify('Features saved.');
          setDraft(null);
          query.reload();
        }}
      >
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm" aria-label="Changes">
          {turningOff.map((feature) => (
            <li key={feature.key}>
              <span className="font-semibold text-red-700 dark:text-red-300">Switch off:</span> {feature.label}
            </li>
          ))}
          {turningOn.map((feature) => (
            <li key={feature.key}>
              <span className="font-semibold text-emerald-700 dark:text-emerald-300">Switch on:</span> {feature.label}
            </li>
          ))}
        </ul>
      </ConfirmDialog>
    </div>
  );
}
