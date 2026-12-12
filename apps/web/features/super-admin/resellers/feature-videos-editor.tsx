'use client';
// The Super Admin chooses the video of each main feature on the public reseller landing page (owner request 2026-12-10,
// "based on these add videos for that"): one published Help Center tutorial per feature, or none for points only. Only
// the chosen ones can be watched there without signing in. Until a choice is saved, matching tutorials are used.
import { useState } from 'react';
import { LANDING_FEATURES, type FeatureVideoSelection, type LandingFeatureKey, type VideoTutorialSummary } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { FormErrors, inputClass } from '@/components/ui/fields';
import { useNotify } from '@/components/ui/notifications';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { Panel } from '@/components/ui/summary-card';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';

type Choices = Record<LandingFeatureKey, string>;

export function FeatureVideosPanel() {
  const tutorials = useApiQuery<VideoTutorialSummary[]>('/super-admin/video-tutorials', { status: 'published' });
  const selection = useApiQuery<FeatureVideoSelection>('/super-admin/feature-videos');
  return (
    <Panel title="Feature videos on the reseller landing page" icon="play">
      {(tutorials.loading && !tutorials.data) || (selection.loading && !selection.data) ? (
        <LoadingState />
      ) : tutorials.error || selection.error || !tutorials.data || !selection.data ? (
        <ErrorState
          error={tutorials.error ?? selection.error}
          onRetry={() => {
            tutorials.reload();
            selection.reload();
          }}
        />
      ) : (
        <FeatureVideosEditor
          key={selection.data.features.map((choice) => choice.tutorialId ?? '').join(',')}
          published={tutorials.data}
          saved={selection.data}
          onSaved={selection.reload}
        />
      )}
    </Panel>
  );
}

function FeatureVideosEditor({ published, saved, onSaved }: { published: VideoTutorialSummary[]; saved: FeatureVideoSelection; onSaved: () => void }) {
  const notify = useNotify();
  // A chosen tutorial that was unpublished since is not shown on the page, so it shows as "No video" here too.
  const initial = Object.fromEntries(
    LANDING_FEATURES.map((feature) => {
      const id = saved.features.find((choice) => choice.feature === feature.key)?.tutorialId ?? '';
      return [feature.key, published.some((tutorial) => tutorial.id === id) ? id : ''];
    }),
  ) as Choices;
  const [choices, setChoices] = useState<Choices>(initial);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const changed = LANDING_FEATURES.some((feature) => choices[feature.key] !== initial[feature.key]);

  async function save() {
    setBusy(true);
    setErrors([]);
    try {
      const features = LANDING_FEATURES.map((feature) => ({ feature: feature.key, tutorialId: choices[feature.key] || null }));
      await apiRequest('PUT', '/super-admin/feature-videos', { body: { features } });
      notify('Feature videos saved.');
      onSaved();
    } catch (failure) {
      setErrors(errorMessages(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-sm text-slate-600 dark:text-slate-300">
        Choose the published Help Center tutorial each main feature plays on the reseller landing page. Visitors can watch only these without signing in. The feature&apos;s points are shown beside its video; with &quot;No video&quot;, only
        the points are shown.
      </p>
      <ol className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Main features">
        {LANDING_FEATURES.map((feature, index) => {
          const id = `feature-video-${feature.key}`;
          return (
            <li key={feature.key} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-100 px-3 py-2 dark:border-slate-800">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-sm font-bold text-brand-700 dark:bg-brand-950 dark:text-brand-300">{index + 1}</span>
              <label htmlFor={id} className="w-56 shrink-0 text-sm font-semibold text-slate-800 dark:text-slate-100">
                {feature.title}
              </label>
              <select id={id} className={`${inputClass} min-w-[14rem] flex-1`} value={choices[feature.key]} onChange={(e) => setChoices((current) => ({ ...current, [feature.key]: e.target.value }))}>
                <option value="">No video</option>
                {published.map((tutorial) => (
                  <option key={tutorial.id} value={tutorial.id}>
                    {tutorial.title}
                  </option>
                ))}
              </select>
            </li>
          );
        })}
      </ol>
      <FormErrors messages={errors} />
      <div>
        <Button busy={busy} disabled={!changed} onClick={() => void save()}>
          Save feature videos
        </Button>
      </div>
    </div>
  );
}
