// Attendance dashboard (/attendance): today's status, the large Punch In / Punch Out control, and the punch flow of location check, live front camera with a face frame, preview, and secure upload. There is deliberately no file picker, and the server repeats every check. The photo is attendance evidence only: no face recognition or liveness check is performed.
'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { AttendanceAction, AttendanceLocationCheck, AttendanceToday, AttendanceTodayStatus } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { FormErrors } from '@/components/ui/fields';
import { Icon, type IconName } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useBusinessSession } from '@/features/business/business-session';
import { formatDateTimeIn, formatDay } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { ApiError, apiRequest, apiUpload, errorMessages, FormValidationError } from '@/lib/api-client';
import { formatClock as formatClock12, shiftLabel } from '@hms/shared';
import { cameraMessage, formatClock, formatDuration, PositionError, readPosition, type LocationStatus } from './attendance-parts';
import { MyAttendance } from './my-attendance-view';

// Steps of the punch flow.
type Stage = 'idle' | 'locating' | 'camera' | 'preview' | 'saving';

// How today's state is named on screen.
const STATUS_LABELS: Record<AttendanceTodayStatus, string> = { NOT_CHECKED_IN: 'Not Punched In', CHECKED_IN: 'Punched In', CHECKED_OUT: 'Punched Out', PENDING_VERIFICATION: 'Pending Verification' };

// Waits for the session, then renders the page for the active location.
export function AttendanceView() {
  const { info, can } = useBusinessSession();
  if (!info) return <LoadingState />;
  if (!can('attendance.self')) return <EmptyState message="You do not have access to attendance." />;
  const timezone = info.locations.find((location) => location.id === info.activeLocationId)?.timezone ?? 'UTC';
  // The punch control with the month below it on one page, like the Staff app (owner request 2026-12-22, from a design).
  return (
    <div key={info.activeLocationId} className="flex flex-col gap-6">
      <AttendanceDashboard timezone={timezone} showManageLink={can('attendance.viewStaff')} who={{ name: info.user.name, business: info.business.name }} />
      <MyAttendance timezone={timezone} embedded />
    </div>
  );
}

// Colours of the four figures of the day.
const STAT_TONES = {
  green: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  teal: 'bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300',
  blue: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
  violet: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300',
} as const;

// One figure of the day.
function Stat({ label, value, icon, tone }: { label: string; value: string; icon: IconName; tone: keyof typeof STAT_TONES }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${STAT_TONES[tone]}`}>
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <dt className="text-xs font-medium text-slate-500">{label}</dt>
        <dd className="m-0 text-base font-bold tabular-nums text-slate-900 dark:text-white">{value}</dd>
      </div>
    </div>
  );
}

// The attendance dashboard for the active location; "embedded" is the Staff app, where history sits on the same page and
// the employee card above names the person. `who` names them in the business app.
// A clean look from the owner's design (owner request 2026-12-22 "for attendance page ui dektop and mobile like this"):
// a title card, who and when, the day card with notices beside it, a ringed punch button, and four figures in a row.
export function AttendanceDashboard({ timezone, showManageLink = false, embedded = false, who, whoSlot }: { timezone: string; showManageLink?: boolean; embedded?: boolean; who?: { name: string; business: string }; whoSlot?: ReactNode }) {
  const notify = useNotify();
  const today = useApiQuery<AttendanceToday>('/attendance/today');
  const [stage, setStage] = useState<Stage>('idle');
  const [action, setAction] = useState<AttendanceAction>('CHECK_IN');
  const [errors, setErrors] = useState<string[]>([]);
  const [locationStatus, setLocationStatus] = useState<LocationStatus | null>(null);
  const [token, setToken] = useState('');
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [progress, setProgress] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Keeps the working duration current.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // Turns the camera off.
  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  // Forgets the taken photo.
  const clearPhoto = useCallback(() => {
    setPhoto((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return null;
    });
  }, []);

  // Never leaves the camera on after leaving the page.
  useEffect(() => stopCamera, [stopCamera]);

  // Shows the live picture whenever a video element is on screen, also when React re-creates it while the camera step
  // stays open (for example after the attendance data refreshes); otherwise the new element stayed blank, the photo
  // could never be taken, and the browser test waiting for the first frame failed at random. play() is called as well,
  // because autoplay alone does not always start a stream set after the element appeared.
  const attachVideo = useCallback((video: HTMLVideoElement | null) => {
    videoRef.current = video;
    const stream = streamRef.current;
    if (!video || !stream || video.srcObject === stream) return;
    video.srcObject = stream;
    void video.play().catch(() => undefined);
  }, []);

  // Also attaches the stream when the camera step opens on an element that is already there.
  useEffect(() => {
    if (stage === 'camera') attachVideo(videoRef.current);
  }, [stage, attachVideo]);

  // Starts the front camera, explaining any failure.
  async function openCamera() {
    if (!window.isSecureContext) throw new FormValidationError(['The camera only works on a secure (https) connection.']);
    if (!navigator.mediaDevices?.getUserMedia) throw new FormValidationError(['This browser cannot use the camera here. Use a current browser on a secure (https) connection.']);
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 720 } }, audio: false });
    } catch (error) {
      throw new FormValidationError([cameraMessage(error)]);
    }
    setStage('camera');
  }

  // First steps of a punch: the physical location, then the camera.
  async function startPunch(next: AttendanceAction) {
    setAction(next);
    setErrors([]);
    setLocationStatus(null);
    setStage('locating');
    try {
      const position = await readPosition();
      const check = await apiRequest<AttendanceLocationCheck>('POST', '/attendance/verify-location', { body: { ...position, action: next } });
      setLocationStatus(check.insideArea ? 'Location Verified' : 'Outside Allowed Location');
      setToken(check.captureToken);
      await openCamera();
    } catch (error) {
      if (error instanceof PositionError) setLocationStatus(error.status);
      else if (error instanceof ApiError) setLocationStatus(error.status === 403 ? 'Outside Allowed Location' : 'Verification Failed');
      setErrors(errorMessages(error));
      setStage('idle');
    }
  }

  // Takes the photo from the live picture.
  function capture() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) {
      setErrors(['The camera is still starting. Try again in a moment.']);
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')?.drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setErrors(['The photo could not be taken. Try again.']);
          return;
        }
        setErrors([]);
        setPhoto({ blob, url: URL.createObjectURL(blob) });
        setStage('preview');
      },
      'image/jpeg',
      0.85,
    );
  }

  // Goes back to the live camera for another photo; it stays on during the preview so a retake is instant.
  async function retake() {
    clearPhoto();
    setErrors([]);
    if (streamRef.current) {
      setStage('camera');
      return;
    }
    try {
      await openCamera();
    } catch (error) {
      setErrors(errorMessages(error));
      setStage('idle');
    }
  }

  // Leaves the flow without recording anything.
  function cancel() {
    stopCamera();
    clearPhoto();
    setErrors([]);
    setStage('idle');
  }

  // Uploads the photo with a fresh position; on failure the photo stays so the user can try again.
  async function confirm() {
    if (!photo) return;
    setErrors([]);
    setProgress(0);
    setStage('saving');
    stopCamera();
    try {
      const position = await readPosition();
      const form = new FormData();
      form.set('latitude', String(position.latitude));
      form.set('longitude', String(position.longitude));
      form.set('accuracy', String(position.accuracy));
      form.set('captureToken', token);
      form.set('selfie', photo.blob, 'selfie.jpg');
      await apiUpload(action === 'CHECK_IN' ? '/attendance/check-in' : '/attendance/check-out', form, setProgress);
      notify(action === 'CHECK_IN' ? 'Punched in.' : 'Punched out.');
      clearPhoto();
      setStage('idle');
      today.reload();
    } catch (error) {
      setErrors(errorMessages(error));
      setStage('preview');
    }
  }

  const state = today.data;
  const open = state?.open ?? null;
  const openHere = open !== null && open.location.id === state?.location.id && !state?.earlierOpen;
  const canPunchIn = state !== undefined && open === null && !state.today;
  const usable = state?.location.configured && state.location.enabled;
  const working = state?.today ? (state.today.checkOutAt ? (state.today.workingMinutes ?? 0) : Math.max(0, Math.floor((now - Date.parse(state.today.checkInAt)) / 60_000))) : 0;
  const punchLabel = action === 'CHECK_IN' ? 'punch in' : 'punch out';

  return (
    <section className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      {/* The page header from the owner's design (2026-12-22 "use this ui matches our theme"): icon chip, big title,
          subtitle, then who and when in a white strip. The design's photo on the right is left out ("exclude banner image"). */}
      <div className="flex flex-col gap-4 rounded-3xl bg-gradient-to-r from-white via-emerald-50/60 to-emerald-100/70 p-5 dark:from-slate-900 dark:via-slate-900 dark:to-emerald-950/60">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-emerald-100 bg-emerald-50 text-emerald-600 shadow-sm dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">
              <Icon name="calendar" className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              {embedded ? <h2 className="ui-page-title m-0">Staff Attendance</h2> : <h1 className="ui-page-title m-0">Staff Attendance</h1>}
              <p className="m-0 mt-0.5 text-sm text-slate-600 dark:text-slate-300">Track your working hours and attendance details</p>
            </div>
          </div>
          {(!embedded || showManageLink) && (
            <div className="flex gap-3">
              {!embedded && (
                <Link href="/attendance/history" className="text-sm font-semibold text-brand-700 hover:underline dark:text-emerald-300">
                  History
                </Link>
              )}
              {showManageLink && (
                <Link href="/attendance/manage" className="text-sm font-semibold text-brand-700 hover:underline dark:text-emerald-300">
                  Manage
                </Link>
              )}
            </div>
          )}
        </div>

        {/* The Staff app puts its own employee strip (with the office choice) here. */}
        {whoSlot}
        {who && (
          <div aria-label="Who and when" role="group" className="flex w-fit max-w-full flex-wrap items-center gap-x-10 gap-y-3 rounded-2xl border border-slate-100 bg-white px-5 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex min-w-0 items-center gap-3">
              <Icon name="building" className="h-5 w-5 shrink-0 text-emerald-600" />
              <div className="min-w-0">
                <p className="m-0 truncate text-sm font-bold text-slate-900 dark:text-white">{who.name}</p>
                <p className="m-0 truncate text-xs text-slate-500">{who.business}</p>
              </div>
            </div>
            <div className="flex min-w-0 items-center gap-3">
              <Icon name="calendar" className="h-5 w-5 shrink-0 text-emerald-600" />
              <p className="m-0 text-sm font-semibold text-slate-700 dark:text-slate-200">{formatDateTimeIn(new Date(now).toISOString(), timezone)}</p>
            </div>
          </div>
        )}
      </div>

      {today.error ? <ErrorState error={today.error} onRetry={today.reload} /> : null}
      {today.loading && !state ? <LoadingState /> : null}

      {state && (
        <>
          {/* One green day card; today's notices sit on its right behind a thin divider on wide screens, below on phones. */}
          <div className="grid gap-4 rounded-3xl bg-gradient-to-r from-emerald-700 via-emerald-600 to-emerald-500 p-5 text-white shadow-md lg:grid-cols-[auto_minmax(0,1fr)] lg:items-center lg:gap-0">
            <div className="flex items-center gap-4 lg:pe-8">
              <span aria-hidden="true" className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white/15">
                <Icon name="calendarCheck" className="h-9 w-9" />
              </span>
              <div className="min-w-0">
                <p className="m-0 text-xl font-bold">{new Date(`${state.date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })}</p>
                <p className="m-0 text-sm text-emerald-50">{formatDay(state.date)}</p>
                <p className="m-0 mt-1 flex items-center gap-1.5 text-sm">
                  <Icon name="mapPin" className="h-4 w-4 shrink-0" />
                  {state.location.name}
                </p>
                {state.shift && (
                  <p data-testid="today-shift" className="m-0 mt-1 flex items-center gap-1.5 text-sm">
                    <Icon name={/night/i.test(state.shift.name) ? 'darkMode' : 'schedule'} className="h-4 w-4 shrink-0" />
                    {shiftLabel(state.shift.name)} - {formatClock12(state.shift.startTime)} - {formatClock12(state.shift.endTime)}
                  </p>
                )}
              </div>
            </div>

            {state.notices.length > 0 && (
              <ul aria-label="Attendance notices" className="m-0 flex list-none flex-col gap-2 border-white/30 p-0 lg:border-s lg:ps-8">
                {state.notices.map((notice) => (
                  <li key={notice.kind} className="flex items-center gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950 shadow-sm">
                    <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-200 text-amber-700">
                      <Icon name="schedule" className="h-[18px] w-[18px]" />
                    </span>
                    {notice.message}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2" data-testid="attendance-status">
            <StatusBadge status={state.status === 'PENDING_VERIFICATION' ? 'PENDING' : state.status} label={STATUS_LABELS[state.status]} />
            {state.timing && <StatusBadge status={state.timing} label={state.timing === 'LATE' ? 'Late' : 'On Time'} />}
            {locationStatus && <StatusBadge status={locationStatus === 'Location Verified' ? 'ON_TIME' : 'LATE'} label={locationStatus} />}
          </div>
          <FormErrors messages={errors} />

          {!state.location.configured && <EmptyState message="Attendance is not set up for this location yet. A Super Admin must set its attendance area." />}
          {state.location.configured && !state.location.enabled && <EmptyState message="Attendance is turned off for this location." />}

          {stage === 'camera' && (
            <div className="flex flex-col items-center gap-3">
              <p className="m-0 text-center text-sm font-semibold text-slate-800 dark:text-slate-100">Look at the camera and position your face inside the frame.</p>
              <div className="relative aspect-[3/4] w-full max-w-sm overflow-hidden rounded-2xl bg-slate-900">
                {/* The picture is mirrored like a mirror; the saved photo is not. */}
                <video ref={attachVideo} autoPlay playsInline muted aria-label="Camera" className="h-full w-full object-cover -scale-x-100" />
                <div aria-hidden="true" data-testid="face-frame" className="pointer-events-none absolute left-1/2 top-1/2 h-[68%] w-[64%] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-4 border-dashed border-white/90 shadow-[0_0_0_999px_rgba(0,0,0,0.45)]" />
              </div>
              <div className="flex w-full max-w-sm flex-col gap-2">
                <Button className="min-h-12 w-full" onClick={capture}>
                  <Icon name="camera" className="h-5 w-5" />
                  Take photo
                </Button>
                <Button variant="secondary" className="min-h-12 w-full" onClick={cancel}>
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {(stage === 'preview' || stage === 'saving') && photo && (
            <div className="flex flex-col items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- a local photo that exists only in this browser */}
              <img src={photo.url} alt="Your photo" className="aspect-[3/4] w-full max-w-sm rounded-2xl object-cover" />
              {stage === 'saving' && (
                <div role="progressbar" aria-label="Uploading photo" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} className="h-2 w-full max-w-sm overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  <div className="h-full bg-brand-500 transition-all" style={{ width: `${progress}%` }} />
                </div>
              )}
              <div className="flex w-full max-w-sm flex-col gap-2">
                <Button className="min-h-12 w-full" busy={stage === 'saving'} onClick={() => void confirm()}>
                  Confirm {punchLabel}
                </Button>
                <Button variant="secondary" className="min-h-12 w-full" disabled={stage === 'saving'} onClick={() => void retake()}>
                  Retake
                </Button>
                <Button variant="secondary" className="min-h-12 w-full" disabled={stage === 'saving'} onClick={cancel}>
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {(stage === 'idle' || stage === 'locating') && usable && (
            <div className="flex flex-col items-center gap-3 py-2">
              {(canPunchIn || openHere) && (
                // The button in a soft halo with sound-wave arcs on both sides, as in the owner's design.
                <div className={`flex items-center gap-2 ${canPunchIn ? 'text-emerald-500' : 'text-rose-500'}`}>
                  <PunchWaves />
                  <span className={`rounded-full p-3 ${canPunchIn ? 'bg-emerald-100/70 dark:bg-emerald-900/40' : 'bg-rose-100/70 dark:bg-rose-900/40'}`}>
                    <button
                      type="button"
                      disabled={stage === 'locating'}
                      onClick={() => void startPunch(canPunchIn ? 'CHECK_IN' : 'CHECK_OUT')}
                      className={`flex h-36 w-36 flex-col items-center justify-center gap-1 rounded-full border-4 border-white text-white shadow-xl transition-transform focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/50 active:scale-95 disabled:opacity-70 dark:border-slate-900 ${canPunchIn ? 'bg-gradient-to-br from-emerald-600 to-emerald-800' : 'bg-gradient-to-br from-rose-500 to-rose-700'}`}
                    >
                      <Icon name={stage === 'locating' ? 'spinner' : 'camera'} className={`h-10 w-10 ${stage === 'locating' ? 'animate-spin' : ''}`} />
                      <span className="text-base font-black tracking-wide">{stage === 'locating' ? 'CHECKING…' : canPunchIn ? 'PUNCH IN' : 'PUNCH OUT'}</span>
                    </button>
                  </span>
                  <PunchWaves mirrored />
                </div>
              )}
              {state.today?.checkOutAt && <p className="m-0 text-sm font-semibold text-slate-600 dark:text-slate-300">Your attendance for today is complete.</p>}
              {open && !openHere && !state.earlierOpen && <p className="m-0 text-center text-sm text-slate-600 dark:text-slate-300">You are punched in at {open.location.name}. Switch to that location to punch out.</p>}
              {canPunchIn && state.location.radiusMeters !== null && (
                <p className="m-0 flex items-center justify-center gap-1 text-center text-xs text-slate-500">
                  <Icon name="mapPin" className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  You must be within {state.location.radiusMeters} m of this property.
                </p>
              )}
            </div>
          )}

          <dl className="m-0 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Today">
            <Stat label="Total Hours" value={formatDuration(working)} icon="schedule" tone="green" />
            <Stat label="Total Punches" value={String(state.punches)} icon="checkCircle" tone="teal" />
            <Stat label="Punch-in" value={formatClock(state.today?.checkInAt, timezone)} icon="arrivals" tone="blue" />
            <Stat label="Punch-out" value={formatClock(state.today?.checkOutAt, timezone)} icon="departures" tone="violet" />
          </dl>
        </>
      )}
    </section>
  );
}

// Three fading arcs beside the punch button; mirrored for the right side. Decoration only.
function PunchWaves({ mirrored = false }: { mirrored?: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 120" className={`h-28 w-11 shrink-0 ${mirrored ? '-scale-x-100' : ''}`} fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="3">
      <path d="M42 38 Q30 60 42 82" opacity="0.55" />
      <path d="M30 26 Q14 60 30 94" opacity="0.35" />
      <path d="M18 14 Q-2 60 18 106" opacity="0.2" />
    </svg>
  );
}
