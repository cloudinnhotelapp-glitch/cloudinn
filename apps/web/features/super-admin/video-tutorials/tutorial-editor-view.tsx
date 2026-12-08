// Super Admin: add or edit one video tutorial (owner request 2026-12-05). Details (English and Malayalam title and
// description, category, display order) come first; once saved, the page adds publishing, the thumbnail, and one section
// per spoken language: upload an MP4/WebM (with progress; the duration is read from the file) or give an https link to a
// video file, preview it, add WebVTT/SubRip subtitles, or remove the version. A tutorial can be published with one
// language; both are not required. The API checks every file again.
'use client';

import { useParams, useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import {
  TUTORIAL_LANGUAGES,
  TUTORIAL_LANGUAGE_LABELS,
  TUTORIAL_MAX_DURATION_SECONDS,
  TUTORIAL_SUBTITLE_MAX_BYTES,
  TUTORIAL_THUMBNAIL_MAX_BYTES,
  TUTORIAL_VIDEO_MAX_BYTES,
  formatTutorialDuration,
  type SaveVideoTutorialRequest,
  type TutorialLanguage,
  type VideoTutorialCategory,
  type VideoTutorialLanguageVersion,
  type VideoTutorialSummary,
} from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { useNotify } from '@/components/ui/notifications';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, apiUpload, errorMessages } from '@/lib/api-client';

const MB = 1024 * 1024;

// The edit page: reads the tutorial id from the address.
export function TutorialEditRoute() {
  const { id } = useParams<{ id: string }>();
  return <TutorialEditorView key={id} id={id} />;
}

// The page for a new tutorial (no id) or an existing one.
export function TutorialEditorView({ id }: { id?: string }) {
  const categories = useApiQuery<VideoTutorialCategory[]>('/super-admin/video-tutorials/categories');
  const tutorial = useApiQuery<VideoTutorialSummary>(id ? `/super-admin/video-tutorials/${id}` : null);
  const error = categories.error ?? tutorial.error;
  if (error) return <ErrorState error={error} onRetry={() => (categories.error ? categories.reload() : tutorial.reload())} />;
  if (!categories.data || (id && !tutorial.data)) return <LoadingState />;
  const current = tutorial.data;
  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="ui-page-title">{current ? 'Edit Tutorial' : 'Add Tutorial'}</h1>
        {current && <StatusBadge status={current.isPublished ? 'ACTIVE' : 'INACTIVE'} label={current.isPublished ? 'Published' : 'Unpublished'} />}
      </div>
      <DetailsForm key={current?.updatedAt ?? 'new'} tutorial={current} categories={categories.data} onSaved={tutorial.reload} />
      {current && (
        <>
          <PublishPanel tutorial={current} onChanged={tutorial.reload} />
          <ThumbnailPanel tutorial={current} onChanged={tutorial.reload} />
          {TUTORIAL_LANGUAGES.map((language) => (
            <LanguagePanel key={`${language}-${current.languages.find((v) => v.language === language)?.videoUrl ?? 'none'}`} tutorial={current} language={language} onChanged={tutorial.reload} />
          ))}
        </>
      )}
    </section>
  );
}

// Title, descriptions, category, and order.
function DetailsForm({ tutorial, categories, onSaved }: { tutorial?: VideoTutorialSummary; categories: VideoTutorialCategory[]; onSaved: () => void }) {
  const router = useRouter();
  const notify = useNotify();
  const [title, setTitle] = useState(tutorial?.title ?? '');
  const [titleMl, setTitleMl] = useState(tutorial?.titleMl ?? '');
  const [description, setDescription] = useState(tutorial?.description ?? '');
  const [descriptionMl, setDescriptionMl] = useState(tutorial?.descriptionMl ?? '');
  const [categoryId, setCategoryId] = useState(tutorial?.category.id ?? '');
  const [displayOrder, setDisplayOrder] = useState(String(tutorial?.displayOrder ?? 0));
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Saves the details; a new tutorial then opens its own page for the videos.
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setErrors([]);
    const body: SaveVideoTutorialRequest = { title, titleMl: titleMl || null, description: description || null, descriptionMl: descriptionMl || null, categoryId, displayOrder: Number(displayOrder) || 0 };
    try {
      if (tutorial) {
        await apiRequest('PATCH', `/super-admin/video-tutorials/${tutorial.id}`, { body });
        notify('Tutorial details saved.');
        onSaved();
      } else {
        const created = await apiRequest<VideoTutorialSummary>('POST', '/super-admin/video-tutorials', { body });
        notify('Tutorial added. Now add the English or Malayalam video.');
        router.push(`/super-admin/video-tutorials/${created.id}`);
      }
    } catch (problem) {
      setErrors(errorMessages(problem));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} aria-labelledby="tutorial-details-heading" className="ui-card flex flex-col gap-4 p-5">
      <h2 id="tutorial-details-heading" className="ui-section-title m-0">
        Details
      </h2>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field id="tutorial-title" label="Tutorial title (English)" required>
          <input id="tutorial-title" className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} required />
        </Field>
        <Field id="tutorial-title-ml" label="Tutorial title (Malayalam)">
          <input id="tutorial-title-ml" lang="ml" className={inputClass} value={titleMl} onChange={(e) => setTitleMl(e.target.value)} maxLength={320} />
        </Field>
        <Field id="tutorial-description" label="Description (English)">
          <textarea id="tutorial-description" className={inputClass} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} />
        </Field>
        <Field id="tutorial-description-ml" label="Description (Malayalam)">
          <textarea id="tutorial-description-ml" lang="ml" className={inputClass} rows={3} value={descriptionMl} onChange={(e) => setDescriptionMl(e.target.value)} maxLength={2000} />
        </Field>
        <Field id="tutorial-category" label="Category" required>
          <select id="tutorial-category" className={inputClass} value={categoryId} onChange={(e) => setCategoryId(e.target.value)} required>
            <option value="">Choose a category</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="tutorial-order" label="Display order" hint="Lower numbers are shown first within the category.">
          <input id="tutorial-order" type="number" min={0} max={9999} className={inputClass} value={displayOrder} onChange={(e) => setDisplayOrder(e.target.value)} />
        </Field>
      </div>
      <FormErrors messages={errors} />
      <div>
        <Button type="submit" busy={busy}>
          {tutorial ? 'Save details' : 'Add tutorial'}
        </Button>
      </div>
    </form>
  );
}

// Published / Unpublished.
function PublishPanel({ tutorial, onChanged }: { tutorial: VideoTutorialSummary; onChanged: () => void }) {
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  // Publishes or unpublishes.
  async function toggle() {
    setBusy(true);
    setErrors([]);
    try {
      await apiRequest('PATCH', `/super-admin/video-tutorials/${tutorial.id}/${tutorial.isPublished ? 'unpublish' : 'publish'}`);
      notify(tutorial.isPublished ? 'Tutorial unpublished. Business users no longer see it.' : 'Tutorial published. Business users can watch it now.');
      onChanged();
    } catch (problem) {
      setErrors(errorMessages(problem));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="tutorial-publish-heading" className="ui-card flex flex-col gap-3 p-5">
      <h2 id="tutorial-publish-heading" className="ui-section-title m-0">
        Publishing
      </h2>
      <p className="m-0 text-sm text-slate-500">
        {tutorial.isPublished
          ? 'Published: Admins, Managers, and Receptionists of every business can watch it.'
          : tutorial.languages.length === 0
            ? 'Add an English or Malayalam video to publish this tutorial. One language is enough.'
            : 'Unpublished: only you can see it.'}
      </p>
      <FormErrors messages={errors} />
      <div>
        <Button variant={tutorial.isPublished ? 'secondary' : 'primary'} onClick={() => void toggle()} busy={busy} disabled={!tutorial.isPublished && tutorial.languages.length === 0}>
          {tutorial.isPublished ? 'Unpublish' : 'Publish'}
        </Button>
      </div>
    </section>
  );
}

// The thumbnail image.
function ThumbnailPanel({ tutorial, onChanged }: { tutorial: VideoTutorialSummary; onChanged: () => void }) {
  const notify = useNotify();
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Uploads the chosen image.
  async function upload() {
    if (!file) return;
    if (file.size > TUTORIAL_THUMBNAIL_MAX_BYTES) return setErrors(['The image is larger than 2 MB.']);
    setBusy(true);
    setErrors([]);
    try {
      const form = new FormData();
      form.append('file', file);
      await apiUpload(`/super-admin/video-tutorials/${tutorial.id}/thumbnail`, form, undefined, 'PUT');
      notify('Thumbnail saved.');
      setFile(null);
      onChanged();
    } catch (problem) {
      setErrors(errorMessages(problem));
    } finally {
      setBusy(false);
    }
  }

  // Removes the thumbnail.
  async function remove() {
    setBusy(true);
    try {
      await apiRequest('DELETE', `/super-admin/video-tutorials/${tutorial.id}/thumbnail`);
      notify('Thumbnail removed.');
      onChanged();
    } catch (problem) {
      setErrors(errorMessages(problem));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="tutorial-thumbnail-heading" className="ui-card flex flex-col gap-3 p-5">
      <h2 id="tutorial-thumbnail-heading" className="ui-section-title m-0">
        Thumbnail
      </h2>
      <div className="flex flex-wrap items-start gap-4">
        <div className="aspect-video w-56 overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800">
          {tutorial.thumbnailUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- a private image streamed by the API for the Super Admin
            <img src={tutorial.thumbnailUrl} alt="Current thumbnail" className="h-full w-full object-cover" />
          ) : (
            <p className="m-0 flex h-full items-center justify-center text-sm text-slate-400">No thumbnail</p>
          )}
        </div>
        <div className="flex min-w-0 max-w-full flex-col gap-2">
          <label htmlFor="tutorial-thumbnail-file" className="text-sm font-semibold text-slate-600 dark:text-slate-300">
            Thumbnail image (JPG or PNG, up to 2 MB)
          </label>
          <input id="tutorial-thumbnail-file" type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void upload()} busy={busy} disabled={!file}>
              Upload thumbnail
            </Button>
            {tutorial.thumbnailUrl && (
              <Button size="sm" variant="secondary" onClick={() => void remove()} disabled={busy}>
                Remove thumbnail
              </Button>
            )}
          </div>
        </div>
      </div>
      <FormErrors messages={errors} />
    </section>
  );
}

// Reads a local video file's duration in the browser (null when the browser cannot tell).
function readDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    const done = (value: number | null) => {
      URL.revokeObjectURL(url);
      resolve(value);
    };
    probe.onloadedmetadata = () => done(Number.isFinite(probe.duration) && probe.duration > 0 ? Math.round(probe.duration) : null);
    probe.onerror = () => done(null);
    probe.src = url;
  });
}

// One spoken-language version: upload or link, duration, preview, subtitles, and removal.
function LanguagePanel({ tutorial, language, onChanged }: { tutorial: VideoTutorialSummary; language: TutorialLanguage; onChanged: () => void }) {
  const notify = useNotify();
  const version: VideoTutorialLanguageVersion | undefined = tutorial.languages.find((entry) => entry.language === language);
  const name = TUTORIAL_LANGUAGE_LABELS[language];
  const heading = language === 'en' ? 'English video' : 'Malayalam video';
  const prefix = `tutorial-${language}`;
  const [source, setSource] = useState<'UPLOAD' | 'URL'>(version?.source ?? 'UPLOAD');
  const [file, setFile] = useState<File | null>(null);
  const [link, setLink] = useState(version?.source === 'URL' ? version.videoUrl : '');
  const [duration, setDuration] = useState(version?.durationSeconds ? String(version.durationSeconds) : '');
  const [progress, setProgress] = useState<number | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [subtitleFile, setSubtitleFile] = useState<File | null>(null);
  const [removing, setRemoving] = useState(false);
  const busy = progress !== null;

  // Picks a video file and reads its duration.
  async function chooseFile(next: File | null) {
    setFile(next);
    if (next) {
      const seconds = await readDuration(next);
      if (seconds) setDuration(String(Math.min(seconds, TUTORIAL_MAX_DURATION_SECONDS)));
    }
  }

  // Saves the video (file or link) and the duration.
  async function save(event: FormEvent) {
    event.preventDefault();
    setErrors([]);
    if (source === 'UPLOAD' && file && file.size > TUTORIAL_VIDEO_MAX_BYTES) return setErrors([`The video is larger than ${TUTORIAL_VIDEO_MAX_BYTES / MB} MB.`]);
    if (!version && source === 'UPLOAD' && !file) return setErrors(['Choose a video file to upload.']);
    if (source === 'URL' && !link.trim()) return setErrors(['Enter the https:// link to the video file.']);
    const form = new FormData();
    if (duration.trim()) form.append('durationSeconds', duration.trim());
    if (source === 'URL') form.append('videoUrl', link.trim());
    if (source === 'UPLOAD' && file) form.append('file', file);
    setProgress(0);
    try {
      await apiUpload(`/super-admin/video-tutorials/${tutorial.id}/languages/${language}`, form, setProgress, 'PUT');
      notify(`${heading} saved.`);
      setFile(null);
      onChanged();
    } catch (problem) {
      setErrors(errorMessages(problem));
    } finally {
      setProgress(null);
    }
  }

  // Uploads or removes subtitles.
  async function saveSubtitles(remove: boolean) {
    setErrors([]);
    if (!remove && subtitleFile && subtitleFile.size > TUTORIAL_SUBTITLE_MAX_BYTES) return setErrors(['The subtitle file is larger than 1 MB.']);
    setProgress(0);
    try {
      if (remove) {
        await apiRequest('DELETE', `/super-admin/video-tutorials/${tutorial.id}/languages/${language}/subtitles`);
        notify(`${name} subtitles removed.`);
      } else if (subtitleFile) {
        const form = new FormData();
        form.append('file', subtitleFile);
        await apiUpload(`/super-admin/video-tutorials/${tutorial.id}/languages/${language}/subtitles`, form, setProgress, 'PUT');
        notify(`${name} subtitles saved.`);
        setSubtitleFile(null);
      }
      onChanged();
    } catch (problem) {
      setErrors(errorMessages(problem));
    } finally {
      setProgress(null);
    }
  }

  return (
    <section aria-labelledby={`${prefix}-heading`} className="ui-card flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id={`${prefix}-heading`} className="ui-section-title m-0">
          {heading}
          {language !== 'en' && <span lang={language}> ({name})</span>}
        </h2>
        <StatusBadge status={version ? 'ACTIVE' : 'INACTIVE'} label={version ? 'Added' : 'Not added'} />
      </div>

      {version && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,24rem)_1fr]">
          <video data-testid={`${prefix}-preview`} src={version.videoUrl} controls preload="metadata" className="aspect-video w-full rounded-xl bg-black">
            {version.subtitleUrl && <track kind="subtitles" src={version.subtitleUrl} srcLang={language} label={name} />}
          </video>
          <dl className="m-0 grid h-fit grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-slate-500">Video</dt>
            <dd className="m-0 break-all">
              {version.source === 'UPLOAD' ? `${version.videoFileName ?? 'Uploaded file'}${version.videoSizeBytes ? ` (${(version.videoSizeBytes / MB).toFixed(1)} MB)` : ''}` : version.videoUrl}
            </dd>
            <dt className="text-slate-500">Duration</dt>
            <dd className="m-0">{formatTutorialDuration(version.durationSeconds) || 'Not set'}</dd>
            <dt className="text-slate-500">Subtitles</dt>
            <dd className="m-0">{version.subtitleUrl ? (version.subtitleFileName ?? 'Added') : 'None'}</dd>
          </dl>
        </div>
      )}

      <form onSubmit={save} className="flex flex-col gap-3" aria-label={`${heading} file or link`}>
        <fieldset className="m-0 flex flex-wrap gap-4 border-0 p-0">
          <legend className="sr-only">Video source</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name={`${prefix}-source`} checked={source === 'UPLOAD'} onChange={() => setSource('UPLOAD')} />
            Upload a video file
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name={`${prefix}-source`} checked={source === 'URL'} onChange={() => setSource('URL')} />
            Link to a video file
          </label>
        </fieldset>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_12rem]">
          {source === 'UPLOAD' ? (
            <Field id={`${prefix}-file`} label={`${name} video file`} hint={`MP4 or WebM, up to ${TUTORIAL_VIDEO_MAX_BYTES / MB} MB${version ? '. Leave empty to keep the current video.' : '.'}`}>
              <input id={`${prefix}-file`} type="file" accept="video/mp4,video/webm,.mp4,.m4v,.webm" onChange={(e) => void chooseFile(e.target.files?.[0] ?? null)} />
            </Field>
          ) : (
            <Field id={`${prefix}-link`} label={`${name} video link`} hint="A full https:// link to an .mp4 or .webm file.">
              <input id={`${prefix}-link`} type="url" className={inputClass} value={link} onChange={(e) => setLink(e.target.value)} maxLength={1000} placeholder="https://" />
            </Field>
          )}
          <Field id={`${prefix}-duration`} label="Duration (seconds)" hint={duration ? formatTutorialDuration(Number(duration)) : 'Read from the file when possible.'}>
            <input id={`${prefix}-duration`} type="number" min={1} max={TUTORIAL_MAX_DURATION_SECONDS} className={inputClass} value={duration} onChange={(e) => setDuration(e.target.value)} />
          </Field>
        </div>
        {progress !== null && (
          <div role="progressbar" aria-label={`Uploading the ${name} video`} aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div className="h-full bg-brand-500 transition-[width]" style={{ width: `${progress}%` }} />
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" busy={busy}>
            Save {name} video
          </Button>
          {version && (
            <Button variant="softDanger" onClick={() => setRemoving(true)} disabled={busy}>
              Remove {name} version
            </Button>
          )}
        </div>
      </form>

      {version && (
        <div className="flex flex-col gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <label htmlFor={`${prefix}-subtitles`} className="text-sm font-semibold text-slate-600 dark:text-slate-300">
            {name} subtitles (WebVTT .vtt or SubRip .srt, UTF-8, optional)
          </label>
          <input id={`${prefix}-subtitles`} type="file" accept=".vtt,.srt,text/vtt" onChange={(e) => setSubtitleFile(e.target.files?.[0] ?? null)} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void saveSubtitles(false)} disabled={!subtitleFile || busy}>
              Upload {name} subtitles
            </Button>
            {version.subtitleUrl && (
              <Button size="sm" variant="secondary" onClick={() => void saveSubtitles(true)} disabled={busy}>
                Remove subtitles
              </Button>
            )}
          </div>
        </div>
      )}
      <FormErrors messages={errors} />

      <ConfirmDialog
        open={removing}
        title={`Remove the ${name} version?`}
        description={`The ${name} video${version?.subtitleUrl ? ' and its subtitles' : ''} will be removed from this tutorial.`}
        confirmLabel="Remove version"
        tone="danger"
        icon="trash"
        onClose={() => setRemoving(false)}
        onConfirm={async () => {
          await apiRequest('DELETE', `/super-admin/video-tutorials/${tutorial.id}/languages/${language}`);
          notify(`${name} version removed.`);
          setRemoving(false);
          onChanged();
        }}
      />
    </section>
  );
}
