// Reviews, Photos & Videos, and Google Posts pages of Google Business Profile (owner request 2026-12-11).
// Reviews: copied from Google, with star / replied filters, search, and pages; a reply is only sent to Google when the
// Admin presses Post reply and confirms (never automatically), with Google's 4096-byte limit counted as you type, and a
// reply history. Photos: Google's limits (JPG or PNG, 10 KB–5 MB, at least 250 × 250) are checked before upload and again on
// the server. Posts: What's New, Offer, and Event, with a preview and a confirmation before publishing.
'use client';

import { useState } from 'react';
import {
  GOOGLE_MEDIA_DESCRIPTION_MAX,
  GOOGLE_PHOTO_CATEGORIES,
  GOOGLE_PHOTO_CATEGORY_LABELS,
  GOOGLE_PHOTO_MAX_BYTES,
  GOOGLE_PHOTO_MIN_BYTES,
  GOOGLE_PHOTO_MIN_SIDE,
  GOOGLE_POST_ACTION_LABELS,
  GOOGLE_POST_ACTIONS,
  GOOGLE_POST_SUMMARY_MAX,
  GOOGLE_POST_TITLE_MAX,
  GOOGLE_POST_TYPE_LABELS,
  GOOGLE_POST_TYPES,
  GOOGLE_REVIEW_FILTER_LABELS,
  GOOGLE_REVIEW_FILTERS,
  GOOGLE_REVIEW_REPLY_MAX_BYTES,
  utf8Bytes,
  type GoogleMediaRow,
  type GooglePhotoCategory,
  type GooglePostAction,
  type GooglePostRow,
  type GooglePostType,
  type GoogleReviewFilter,
  type GoogleReviewHistoryRow,
  type GoogleReviewList,
  type GoogleReviewRow,
  type SaveGooglePostBody,
  formatClock,
} from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { compactInputClass, Field, FormErrors, inputClass, searchPillClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, apiUpload, errorMessages } from '@/lib/api-client';
import { Card, formatWhen, GoogleFrame } from './google-frame';

function RefreshButton({ path, onDone, label = 'Refresh from Google' }: { path: string; onDone: () => void; label?: string }) {
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="secondary"
      busy={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await apiRequest('POST', path);
          notify('Read again from Google.', 'success');
          onDone();
        } catch (error) {
          notify(errorMessages(error).join(' '), 'error');
        } finally {
          setBusy(false);
        }
      }}
    >
      <Icon name="sync" className="h-4 w-4" />
      {label}
    </Button>
  );
}

// ───────────── Reviews ─────────────

export function GoogleReviewsView() {
  return (
    <GoogleFrame title="Reviews" description="Google reviews of this location. Replies are public on Google.">
      {(ctx) => <Reviews canManage={ctx.canManage} />}
    </GoogleFrame>
  );
}

function Stars({ rating }: { rating: number | null }) {
  if (rating == null) return <span className="text-xs text-slate-400">No rating</span>;
  return (
    <span className="text-amber-500" aria-label={`${rating} out of 5 stars`}>
      {'★'.repeat(rating)}
      <span className="text-slate-300">{'★'.repeat(5 - rating)}</span>
    </span>
  );
}

function Reviews({ canManage }: { canManage: boolean }) {
  const [filter, setFilter] = useState<GoogleReviewFilter>('ALL');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const list = useApiQuery<GoogleReviewList>('/google-business/reviews', { filter, search: query || undefined, page, pageSize });
  const [history, setHistory] = useState<GoogleReviewRow | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Filter reviews" className={compactInputClass} value={filter} onChange={(e) => (setFilter(e.target.value as GoogleReviewFilter), setPage(1))}>
            {GOOGLE_REVIEW_FILTERS.map((f) => (
              <option key={f} value={f}>
                {GOOGLE_REVIEW_FILTER_LABELS[f]}
              </option>
            ))}
          </select>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(search.trim());
              setPage(1);
            }}
          >
            <input type="search" aria-label="Search reviews" placeholder="Search reviews" className={`${searchPillClass} ui-search`} value={search} onChange={(e) => setSearch(e.target.value)} />
          </form>
        </div>
        <RefreshButton path="/google-business/reviews/refresh" onDone={list.reload} />
      </div>
      {list.data ? (
        <p className="m-0 text-sm text-slate-600 dark:text-slate-300">
          {list.data.averageRating != null ? <strong>{list.data.averageRating.toFixed(1)} ★</strong> : null}
          {list.data.totalReviewCount != null ? ` · ${list.data.totalReviewCount} reviews on Google` : ''} · Read from Google {formatWhen(list.data.syncedAt)}
        </p>
      ) : null}
      {list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : null}
      {list.loading && !list.data ? <LoadingState /> : null}
      {list.data && list.data.items.length === 0 ? <EmptyState message={list.data.syncedAt ? 'No reviews match.' : 'Reviews have not been read from Google yet.'} hint={list.data.syncedAt ? undefined : 'Press Refresh from Google.'} icon="reviews" /> : null}
      {list.data && list.data.items.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-3 p-0" aria-label="Reviews">
          {list.data.items.map((review) => (
            <ReviewCard key={review.id} review={review} canManage={canManage} onChanged={list.reload} onHistory={() => setHistory(review)} />
          ))}
        </ul>
      ) : null}
      {list.data && list.data.total > 0 ? <Pagination page={page} pageSize={pageSize} total={list.data.total} onPageChange={setPage} onPageSizeChange={(s) => (setPageSize(s), setPage(1))} /> : null}
      {history ? <HistoryDialog review={history} onClose={() => setHistory(null)} /> : null}
    </div>
  );
}

function ReviewCard({ review, canManage, onChanged, onHistory }: { review: GoogleReviewRow; canManage: boolean; onChanged: () => void; onHistory: () => void }) {
  const notify = useNotify();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(review.reply?.comment ?? '');
  const [confirming, setConfirming] = useState<'post' | 'delete' | null>(null);
  const bytes = utf8Bytes(text.trim());
  const tooLong = bytes > GOOGLE_REVIEW_REPLY_MAX_BYTES;
  const name = review.reviewerIsAnonymous ? 'A Google user' : (review.reviewerName ?? 'A Google user');

  return (
    <li className="ui-card flex flex-col gap-3 p-4" data-testid="google-review">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-slate-900 dark:text-white">{name}</span>
        <span className="flex items-center gap-3 text-xs text-slate-500">
          <Stars rating={review.rating} />
          {formatWhen(review.createTime)}
        </span>
      </div>
      {review.comment ? <p className="m-0 whitespace-pre-line text-sm text-slate-700 dark:text-slate-200">{review.comment}</p> : <p className="m-0 text-sm italic text-slate-400">Rating without a comment.</p>}
      {review.reply && !editing ? (
        <div className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800">
          <p className="m-0 flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500">
            Your reply · {formatWhen(review.reply.updateTime)}
            {review.reply.state && review.reply.state !== 'PUBLISHED' ? <StatusBadge status="PENDING" label={review.reply.state === 'PENDING' ? 'Waiting for Google' : review.reply.state} /> : null}
          </p>
          <p className="m-0 mt-1 whitespace-pre-line">{review.reply.comment}</p>
        </div>
      ) : null}
      {editing ? (
        <div className="flex flex-col gap-2">
          <label htmlFor={`reply-${review.id}`} className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Reply
          </label>
          <textarea id={`reply-${review.id}`} rows={4} className={inputClass} value={text} onChange={(e) => setText(e.target.value)} aria-invalid={tooLong} />
          <p className={`m-0 text-xs ${tooLong ? 'text-red-600' : 'text-slate-500'}`}>
            {bytes} / {GOOGLE_REVIEW_REPLY_MAX_BYTES} bytes{tooLong ? ' — shorten the reply (Google’s limit)' : ''}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => (setEditing(false), setText(review.reply?.comment ?? ''))}>
              Cancel
            </Button>
            <Button size="sm" disabled={!text.trim() || tooLong} onClick={() => setConfirming('post')}>
              {review.reply ? 'Update reply' : 'Post reply'}
            </Button>
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {canManage && !editing ? (
          <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
            <Icon name="edit" className="h-4 w-4" />
            {review.reply ? 'Edit reply' : 'Reply'}
          </Button>
        ) : null}
        {canManage && review.reply && !editing ? (
          <Button variant="ghost" size="sm" onClick={() => setConfirming('delete')}>
            Delete reply
          </Button>
        ) : null}
        <Button variant="ghost" size="sm" onClick={onHistory}>
          Reply history
        </Button>
      </div>
      <ConfirmDialog
        open={confirming === 'post'}
        title={review.reply ? 'Update reply on Google' : 'Post reply on Google'}
        description={
          <span className="block">
            This reply is shown publicly under {name}’s review on Google:
            <span className="mt-2 block whitespace-pre-line rounded-lg bg-slate-50 p-2 text-slate-700 dark:bg-slate-800 dark:text-slate-200">{text.trim()}</span>
          </span>
        }
        confirmLabel={review.reply ? 'Update reply' : 'Post reply'}
        onConfirm={async () => {
          await apiRequest('PUT', `/google-business/reviews/${review.id}/reply`, { body: { comment: text.trim() } });
          notify('Reply sent to Google.', 'success');
          setEditing(false);
          onChanged();
        }}
        onClose={() => setConfirming(null)}
      />
      <ConfirmDialog
        open={confirming === 'delete'}
        tone="danger"
        title="Delete reply"
        description="Your reply is removed from Google. It stays in CloudMyHotel’s reply history."
        confirmLabel="Delete reply"
        onConfirm={async () => {
          await apiRequest('DELETE', `/google-business/reviews/${review.id}/reply`);
          notify('Reply deleted from Google.');
          setText('');
          onChanged();
        }}
        onClose={() => setConfirming(null)}
      />
    </li>
  );
}

function HistoryDialog({ review, onClose }: { review: GoogleReviewRow; onClose: () => void }) {
  const history = useApiQuery<GoogleReviewHistoryRow[]>(`/google-business/reviews/${review.id}/history`);
  const labels = { REPLIED: 'Replied', REPLY_UPDATED: 'Reply updated', REPLY_DELETED: 'Reply deleted' } as const;
  return (
    <ConfirmDialog open title="Reply history" confirmLabel="Close" onConfirm={async () => undefined} onClose={onClose}>
      {history.error ? <ErrorState error={history.error} /> : null}
      {history.loading && !history.data ? <LoadingState /> : null}
      {history.data && history.data.length === 0 ? <p className="m-0 text-sm text-slate-500">No replies were sent from CloudMyHotel.</p> : null}
      {history.data && history.data.length > 0 ? (
        <ol className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
          {history.data.map((h) => (
            <li key={h.id} className="rounded-lg border border-slate-100 p-2 dark:border-slate-800">
              <p className="m-0 text-xs font-semibold text-slate-500">
                {labels[h.action]} · {formatWhen(h.createdAt)}
                {h.userName ? ` · ${h.userName}` : ''}
              </p>
              {h.comment ? <p className="m-0 mt-1 whitespace-pre-line">{h.comment}</p> : null}
            </li>
          ))}
        </ol>
      ) : null}
    </ConfirmDialog>
  );
}

// ───────────── Photos & Videos ─────────────

export function GoogleMediaView() {
  return (
    <GoogleFrame title="Photos & Videos" description="Photos and videos on your Google Business Profile.">
      {(ctx) => <Media canManage={ctx.canManage} />}
    </GoogleFrame>
  );
}

/** Reads a photo's size in the browser (the server checks again). */
function photoSize(file: File): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      resolve(null);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}

function Media({ canManage }: { canManage: boolean }) {
  const notify = useNotify();
  const media = useApiQuery<{ items: GoogleMediaRow[]; syncedAt: string | null }>('/google-business/media');
  const [file, setFile] = useState<File | null>(null);
  const [category, setCategory] = useState<GooglePhotoCategory>('ROOMS');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [categoryFilter, setCategoryFilter] = useState('');

  const upload = async () => {
    if (!file) return;
    const problems: string[] = [];
    if (file.type !== 'image/jpeg' && file.type !== 'image/png') problems.push('Choose a JPG or PNG photo.');
    if (file.size < GOOGLE_PHOTO_MIN_BYTES || file.size > GOOGLE_PHOTO_MAX_BYTES) problems.push('Google accepts photos from 10 KB to 5 MB.');
    const size = problems.length ? null : await photoSize(file);
    if (!problems.length && (!size || size.width < GOOGLE_PHOTO_MIN_SIDE || size.height < GOOGLE_PHOTO_MIN_SIDE)) problems.push(`Google needs photos of at least ${GOOGLE_PHOTO_MIN_SIDE} × ${GOOGLE_PHOTO_MIN_SIDE} pixels.`);
    setErrors(problems);
    if (problems.length) return;
    const form = new FormData();
    form.append('file', file);
    form.append('category', category);
    if (description.trim()) form.append('description', description.trim());
    setProgress(0);
    try {
      await apiUpload('/google-business/media', form, setProgress);
      notify('Photo uploaded to Google.', 'success');
      setFile(null);
      setDescription('');
      media.reload();
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setProgress(null);
    }
  };

  const items = (media.data?.items ?? []).filter((m) => !categoryFilter || m.category === categoryFilter);
  return (
    <div className="flex flex-col gap-5">
      {canManage ? (
        <Card title="Upload a photo">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Field id="gbp-photo" label="Photo" hint="JPG or PNG, 10 KB–5 MB, at least 250 × 250 pixels.">
              <input id="gbp-photo" type="file" accept="image/jpeg,image/png" className={inputClass} onChange={(e) => (setFile(e.target.files?.[0] ?? null), setErrors([]))} />
            </Field>
            <Field id="gbp-photo-category" label="Category">
              <select id="gbp-photo-category" className={inputClass} value={category} onChange={(e) => setCategory(e.target.value as GooglePhotoCategory)}>
                {GOOGLE_PHOTO_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {GOOGLE_PHOTO_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="gbp-photo-description" label="Description (optional)">
              <input id="gbp-photo-description" className={inputClass} maxLength={GOOGLE_MEDIA_DESCRIPTION_MAX} value={description} onChange={(e) => setDescription(e.target.value)} />
            </Field>
          </div>
          <FormErrors messages={errors} />
          <div className="flex items-center justify-end gap-3">
            {progress !== null ? <span className="text-sm text-slate-500">Uploading… {progress}%</span> : null}
            <Button disabled={!file} busy={progress !== null} onClick={upload}>
              <Icon name="upload" className="h-4 w-4" />
              Upload to Google
            </Button>
          </div>
        </Card>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <select aria-label="Filter by category" className={compactInputClass} value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="">All categories</option>
          {GOOGLE_PHOTO_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {GOOGLE_PHOTO_CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
        <RefreshButton path="/google-business/media/refresh" onDone={media.reload} />
      </div>
      {media.error ? <ErrorState error={media.error} onRetry={media.reload} /> : null}
      {media.loading && !media.data ? <LoadingState /> : null}
      {media.data && items.length === 0 ? <EmptyState message={media.data.syncedAt ? 'No photos.' : 'Photos have not been read from Google yet.'} icon="image" /> : null}
      {items.length > 0 ? (
        <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" aria-label="Photos">
          {items.map((m) => (
            <li key={m.id} className="ui-card overflow-hidden p-0">
              {m.thumbnailUrl || m.googleUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- Google-hosted image addresses
                <img src={m.thumbnailUrl ?? m.googleUrl ?? ''} alt={m.description ?? GOOGLE_PHOTO_CATEGORY_LABELS[m.category ?? ''] ?? 'Photo'} className="aspect-square w-full object-cover" loading="lazy" referrerPolicy="no-referrer" />
              ) : (
                <div className="aspect-square w-full bg-slate-100 dark:bg-slate-800" />
              )}
              <div className="p-2 text-xs">
                <p className="m-0 font-semibold">{GOOGLE_PHOTO_CATEGORY_LABELS[m.category ?? ''] ?? m.category ?? m.mediaFormat}</p>
                <p className="m-0 text-slate-500">
                  {m.mediaFormat === 'VIDEO' ? 'Video · ' : ''}
                  {m.width && m.height ? `${m.width} × ${m.height} · ` : ''}
                  {formatWhen(m.createTime)}
                </p>
                {m.uploadedByName ? <p className="m-0 text-slate-500">Uploaded by {m.uploadedByName}</p> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {media.data ? <p className="m-0 text-xs text-slate-500">Read from Google {formatWhen(media.data.syncedAt)}. Videos are added in Google’s Business Profile manager.</p> : null}
    </div>
  );
}

// ───────────── Google Posts ─────────────

export function GooglePostsView() {
  return (
    <GoogleFrame title="Google Posts" description="Updates, offers, and events shown on your Google Business Profile.">
      {(ctx) => <Posts canManage={ctx.canManage} />}
    </GoogleFrame>
  );
}

const EMPTY_POST: SaveGooglePostBody = { topicType: 'STANDARD', summary: '', title: null, startDate: null, endDate: null, startTime: null, endTime: null, actionType: null, actionUrl: null, imageUrl: null, couponCode: null, redeemOnlineUrl: null, termsConditions: null };

function postBody(p: GooglePostRow): SaveGooglePostBody {
  return { topicType: p.topicType, summary: p.summary, title: p.title, startDate: p.startDate, endDate: p.endDate, startTime: p.startTime, endTime: p.endTime, actionType: p.actionType, actionUrl: p.actionUrl, imageUrl: p.imageUrl, couponCode: p.couponCode, redeemOnlineUrl: p.redeemOnlineUrl, termsConditions: p.termsConditions };
}

function postProblems(p: SaveGooglePostBody): string[] {
  const out: string[] = [];
  if (!p.summary.trim()) out.push('Write the post.');
  if (p.topicType !== 'STANDARD') {
    if (!p.title?.trim()) out.push(`Enter the ${p.topicType === 'EVENT' ? 'event' : 'offer'} title.`);
    if (!p.startDate || !p.endDate) out.push('Enter the start and end dates.');
    else if (p.endDate < p.startDate) out.push('The end date must be on or after the start date.');
  }
  if (p.actionType && p.actionType !== 'CALL' && !p.actionUrl?.trim()) out.push('Enter the button link.');
  return out;
}

function Posts({ canManage }: { canManage: boolean }) {
  const notify = useNotify();
  const posts = useApiQuery<{ items: GooglePostRow[]; syncedAt: string | null }>('/google-business/posts');
  const [editing, setEditing] = useState<{ id: string | null; body: SaveGooglePostBody } | null>(null);
  const [removing, setRemoving] = useState<GooglePostRow | null>(null);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap justify-end gap-2">
        <RefreshButton path="/google-business/posts/refresh" onDone={posts.reload} />
        {canManage && !editing ? (
          <Button onClick={() => setEditing({ id: null, body: EMPTY_POST })}>
            <Icon name="plus" className="h-4 w-4" />
            New post
          </Button>
        ) : null}
      </div>
      {editing ? (
        <PostComposer
          key={editing.id ?? 'new'}
          initial={editing.body}
          postId={editing.id}
          onDone={() => {
            setEditing(null);
            posts.reload();
          }}
          onCancel={() => setEditing(null)}
        />
      ) : null}
      {posts.error ? <ErrorState error={posts.error} onRetry={posts.reload} /> : null}
      {posts.loading && !posts.data ? <LoadingState /> : null}
      {posts.data && posts.data.items.length === 0 ? <EmptyState message="No posts yet." icon="campaign" /> : null}
      {posts.data && posts.data.items.length > 0 ? (
        <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-2" aria-label="Posts">
          {posts.data.items.map((p) => (
            <li key={p.id} className="ui-card flex flex-col gap-2 p-4" data-testid="google-post">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{GOOGLE_POST_TYPE_LABELS[p.topicType]}</span>
                <StatusBadge status={p.state === 'LIVE' ? 'ACTIVE' : p.state === 'REJECTED' || p.state === 'DELETED' ? 'CANCELLED' : 'PENDING'} label={p.state ?? 'Unknown'} />
              </div>
              <PostPreview body={postBody(p)} />
              <p className="m-0 text-xs text-slate-500">
                {formatWhen(p.createTime)}
                {p.createdByName ? ` · ${p.createdByName}` : ''}
              </p>
              <div className="flex flex-wrap gap-2">
                {p.searchUrl ? (
                  <a href={p.searchUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-brand-600">
                    View on Google
                  </a>
                ) : null}
                {canManage && p.state !== 'DELETED' && p.googlePostName ? (
                  <>
                    <Button variant="secondary" size="sm" onClick={() => setEditing({ id: p.id, body: postBody(p) })}>
                      Edit
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setRemoving(p)}>
                      Delete
                    </Button>
                  </>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        tone="danger"
        title="Delete post"
        description="The post is removed from your Google Business Profile. CloudMyHotel keeps it in the post history."
        confirmLabel="Delete post"
        onConfirm={async () => {
          await apiRequest('DELETE', `/google-business/posts/${removing!.id}`);
          notify('Post deleted from Google.');
          posts.reload();
        }}
        onClose={() => setRemoving(null)}
      />
    </div>
  );
}

function PostComposer({ initial, postId, onDone, onCancel }: { initial: SaveGooglePostBody; postId: string | null; onDone: () => void; onCancel: () => void }) {
  const notify = useNotify();
  const [p, setP] = useState<SaveGooglePostBody>(initial);
  const [errors, setErrors] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const set = (patch: Partial<SaveGooglePostBody>) => setP({ ...p, ...patch });
  const dated = p.topicType !== 'STANDARD';
  return (
    <Card title={postId ? 'Edit post' : 'New post'}>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[3fr_2fr]">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field id="gbp-post-type" label="Post type">
            <select id="gbp-post-type" className={inputClass} value={p.topicType} disabled={postId !== null} onChange={(e) => set({ topicType: e.target.value as GooglePostType })}>
              {GOOGLE_POST_TYPES.map((t) => (
                <option key={t} value={t}>
                  {GOOGLE_POST_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </Field>
          {dated ? (
            <Field id="gbp-post-title" label={p.topicType === 'EVENT' ? 'Event title' : 'Offer title'} required>
              <input id="gbp-post-title" className={inputClass} maxLength={GOOGLE_POST_TITLE_MAX} value={p.title ?? ''} onChange={(e) => set({ title: e.target.value })} />
            </Field>
          ) : (
            <span />
          )}
          <div className="md:col-span-2">
            <Field id="gbp-post-summary" label={`Text (${p.summary.length}/${GOOGLE_POST_SUMMARY_MAX})`} required>
              <textarea id="gbp-post-summary" rows={5} className={inputClass} maxLength={GOOGLE_POST_SUMMARY_MAX} value={p.summary} onChange={(e) => set({ summary: e.target.value })} />
            </Field>
          </div>
          {dated ? (
            <>
              <Field id="gbp-post-start" label="Start date" required>
                <input id="gbp-post-start" type="date" className={inputClass} value={p.startDate ?? ''} onChange={(e) => set({ startDate: e.target.value || null })} />
              </Field>
              <Field id="gbp-post-end" label="End date" required>
                <input id="gbp-post-end" type="date" className={inputClass} value={p.endDate ?? ''} onChange={(e) => set({ endDate: e.target.value || null })} />
              </Field>
              {p.topicType === 'EVENT' ? (
                <>
                  <Field id="gbp-post-start-time" label="Start time (optional)">
                    <input id="gbp-post-start-time" type="time" className={inputClass} value={p.startTime ?? ''} onChange={(e) => set({ startTime: e.target.value || null })} />
                  </Field>
                  <Field id="gbp-post-end-time" label="End time (optional)">
                    <input id="gbp-post-end-time" type="time" className={inputClass} value={p.endTime ?? ''} onChange={(e) => set({ endTime: e.target.value || null })} />
                  </Field>
                </>
              ) : null}
            </>
          ) : null}
          {p.topicType === 'OFFER' ? (
            <>
              <Field id="gbp-post-coupon-code" label="Coupon code (optional)">
                <input id="gbp-post-coupon-code" className={inputClass} maxLength={58} value={p.couponCode ?? ''} onChange={(e) => set({ couponCode: e.target.value || null })} />
              </Field>
              <Field id="gbp-post-redeem-url" label="Redeem online link (optional)">
                <input id="gbp-post-redeem-url" type="url" className={inputClass} placeholder="https://" value={p.redeemOnlineUrl ?? ''} onChange={(e) => set({ redeemOnlineUrl: e.target.value || null })} />
              </Field>
              <div className="md:col-span-2">
                <Field id="gbp-post-terms" label="Terms and conditions (optional)">
                  <textarea id="gbp-post-terms" rows={2} className={inputClass} value={p.termsConditions ?? ''} onChange={(e) => set({ termsConditions: e.target.value || null })} />
                </Field>
              </div>
            </>
          ) : null}
          <Field id="gbp-post-action" label="Button (optional)">
            <select id="gbp-post-action" className={inputClass} value={p.actionType ?? ''} onChange={(e) => set({ actionType: (e.target.value || null) as GooglePostAction | null })}>
              <option value="">No button</option>
              {GOOGLE_POST_ACTIONS.map((a) => (
                <option key={a} value={a}>
                  {GOOGLE_POST_ACTION_LABELS[a]}
                </option>
              ))}
            </select>
          </Field>
          {p.actionType && p.actionType !== 'CALL' ? (
            <Field id="gbp-post-action-url" label="Button link" required>
              <input id="gbp-post-action-url" type="url" className={inputClass} placeholder="https://" value={p.actionUrl ?? ''} onChange={(e) => set({ actionUrl: e.target.value || null })} />
            </Field>
          ) : (
            <span />
          )}
          {postId === null ? (
            <div className="md:col-span-2">
              <Field id="gbp-post-image-url" label="Photo address (optional)" hint="A public https:// address of a JPG or PNG; Google copies the photo.">
                <input id="gbp-post-image-url" type="url" className={inputClass} placeholder="https://" value={p.imageUrl ?? ''} onChange={(e) => set({ imageUrl: e.target.value || null })} />
              </Field>
            </div>
          ) : null}
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Preview</span>
          <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
            <PostPreview body={p} />
          </div>
        </div>
      </div>
      <FormErrors messages={errors} />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          onClick={() => {
            const found = postProblems(p);
            setErrors(found);
            if (!found.length) setConfirming(true);
          }}
        >
          {postId ? 'Save changes' : 'Publish'}
        </Button>
      </div>
      <ConfirmDialog
        open={confirming}
        title={postId ? 'Update post on Google' : 'Publish on Google'}
        description="This post is shown publicly on your Google Business Profile, as in the preview. Google may review it before it appears."
        confirmLabel={postId ? 'Save changes' : 'Publish'}
        onConfirm={async () => {
          try {
            await apiRequest(postId ? 'PATCH' : 'POST', postId ? `/google-business/posts/${postId}` : '/google-business/posts', { body: p });
            notify(postId ? 'Post updated on Google.' : 'Post published on Google.', 'success');
            onDone();
          } catch (error) {
            setErrors(errorMessages(error));
            throw error;
          }
        }}
        onClose={() => setConfirming(false)}
      />
    </Card>
  );
}

function PostPreview({ body }: { body: SaveGooglePostBody }) {
  const dates = body.startDate && body.endDate ? `${body.startDate}${body.startTime ? ` ${formatClock(body.startTime)}` : ''} – ${body.endDate}${body.endTime ? ` ${formatClock(body.endTime)}` : ''}` : null;
  return (
    <div className="flex flex-col gap-2 text-sm">
      {body.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- a preview of the address the Admin entered
        <img src={body.imageUrl} alt="" className="aspect-video w-full rounded-lg object-cover" referrerPolicy="no-referrer" />
      ) : null}
      {body.topicType !== 'STANDARD' && body.title ? <p className="m-0 text-base font-bold text-slate-900 dark:text-white">{body.title}</p> : null}
      {body.topicType !== 'STANDARD' && dates ? <p className="m-0 text-xs text-slate-500">{dates}</p> : null}
      <p className="m-0 whitespace-pre-line text-slate-700 dark:text-slate-200">{body.summary || <span className="text-slate-400">Your post text…</span>}</p>
      {body.couponCode ? (
        <p className="m-0 rounded-lg border border-dashed border-slate-300 p-2 text-center text-xs">
          Coupon code: <strong>{body.couponCode}</strong>
        </p>
      ) : null}
      {body.actionType ? <span className="self-start rounded-full border border-brand-500 px-3 py-1 text-xs font-semibold text-brand-600">{GOOGLE_POST_ACTION_LABELS[body.actionType]}</span> : null}
    </div>
  );
}
