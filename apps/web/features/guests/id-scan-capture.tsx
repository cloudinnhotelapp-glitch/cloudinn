// "Scan with camera" for guest ID documents (owner request 2026-11-29: upload the ID from the computer or scan it
// directly). Browsers cannot drive a printer's scanner, but a document camera (the usual front-desk ID scanner, which
// connects like a webcam), a laptop webcam, or a tablet's back camera can be used straight from the page: a live view,
// a choice of camera when several are connected, Capture, and Retake. The picture becomes a JPEG file that goes through
// the same upload and server checks as a file chosen from the computer. The camera stays on while the picture is
// checked (so Retake is instant; asking a just-released camera again can fail for a moment) and is turned off when the
// popup closes; nothing is kept in the browser.
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icons';
import { cameraMessage } from '@/features/attendance/attendance-parts';

// Props: called with the captured picture (or null after Retake).
export interface IdScanCaptureProps {
  onCaptured: (file: File | null) => void;
  /** What is being scanned, for the wording (default "ID"; e.g. "warranty card" for hotel assets). */
  subject?: string;
}

// Live camera view with Capture / Retake.
export function IdScanCapture({ onCaptured, subject = 'ID' }: IdScanCaptureProps) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [cameraId, setCameraId] = useState<string>('');
  // The camera the receptionist picked from the list ('' = the default camera); Retake and Try again use it.
  const [chosenId, setChosenId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  // Turns the camera off.
  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  }, []);

  // Starts the chosen camera (or the back/document camera by default) at a high resolution, so ID text stays sharp.
  const start = useCallback(
    async (deviceId: string) => {
      stop();
      setError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('This browser cannot use a camera here. Use a current browser on a secure (https) connection, or upload the file from the computer.');
        return;
      }
      setStarting(true);
      try {
        // A camera that was just released can report "not found" or "in use" for a moment, so busy answers are retried.
        const open = async (choice: MediaTrackConstraints) => {
          for (let attempt = 0; ; attempt++) {
            try {
              return await navigator.mediaDevices.getUserMedia({ video: { ...choice, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
            } catch (err) {
              const name = err instanceof DOMException ? err.name : '';
              if (attempt >= 10 || (name !== 'NotReadableError' && name !== 'AbortError' && name !== 'NotFoundError')) throw err;
              await new Promise((resolve) => setTimeout(resolve, 400));
            }
          }
        };
        try {
          stream.current = await open(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'environment' });
        } catch (err) {
          // A camera that cannot be found by its id (unplugged, or the browser reports another id): use the default one.
          const name = err instanceof DOMException ? err.name : '';
          if (!deviceId || (name !== 'NotFoundError' && name !== 'OverconstrainedError')) throw err;
          stream.current = await open({ facingMode: 'environment' });
        }
        // A camera that stops by itself (unplugged, or taken by another app) is reported instead of freezing the view.
        const current = stream.current;
        current.getVideoTracks()[0]?.addEventListener('ended', () => {
          if (stream.current === current) setError('The camera stopped. Check that it is connected, then try again.');
        });
        if (video.current) {
          video.current.srcObject = stream.current;
          await video.current.play().catch(() => undefined);
        }
        // Camera names are only available once the camera is allowed.
        const devices = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === 'videoinput');
        setCameras(devices);
        const active = stream.current.getVideoTracks()[0]?.getSettings().deviceId;
        if (active) setCameraId(active);
      } catch (err) {
        setError(cameraMessage(err));
      } finally {
        setStarting(false);
      }
    },
    [stop],
  );

  // Starts the camera when the scan view opens, and turns it off when it closes.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- starting the camera sets its state once it answers
    void start('');
    return stop;
  }, [start, stop]);

  // Frees the captured picture's temporary link.
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  // Takes the picture from the live view as a JPEG file.
  function capture() {
    const el = video.current;
    if (!el || el.videoWidth === 0) {
      setError('The camera is not ready yet. Wait a moment, then capture again.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = el.videoWidth;
    canvas.height = el.videoHeight;
    canvas.getContext('2d')!.drawImage(el, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError('The picture could not be taken. Try again.');
          return;
        }
        const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
        const file = new File([blob], `id-scan-${stamp}.jpg`, { type: 'image/jpeg' });
        setPreview(URL.createObjectURL(blob));
        onCaptured(file);
      },
      'image/jpeg',
      0.92,
    );
  }

  // Back to the live view (the camera is still on; it is started again only if it stopped).
  function retake() {
    setPreview(null);
    onCaptured(null);
    if (!stream.current?.active) void start(chosenId);
  }

  return (
    <div className="flex flex-col gap-3" data-testid="id-scan">
      {cameras.length > 1 && !preview && (
        <label className="flex flex-col gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200">
          Camera
          <select
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal dark:border-slate-700 dark:bg-slate-900"
            value={cameraId}
            onChange={(e) => {
              setCameraId(e.target.value);
              setChosenId(e.target.value);
              void start(e.target.value);
            }}
          >
            {cameras.map((camera, index) => (
              <option key={camera.deviceId || index} value={camera.deviceId}>
                {camera.label || `Camera ${index + 1}`}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="relative overflow-hidden rounded-xl bg-slate-900" style={{ aspectRatio: '16 / 10' }}>
        {/* The live view stays on the page while the captured picture is shown over it, so the camera is never
            detached; Retake simply shows it again. */}
        <video
          ref={(el) => {
            video.current = el;
            if (el && stream.current && el.srcObject !== stream.current) {
              el.srcObject = stream.current;
              void el.play().catch(() => undefined);
            }
          }}
          muted
          playsInline
          aria-label="Camera view"
          aria-hidden={preview ? true : undefined}
          className={`h-full w-full object-contain ${preview ? 'invisible' : ''}`}
        />
        {preview && (
          // eslint-disable-next-line @next/next/no-img-element -- a picture held only in this browser's memory
          <img src={preview} alt={`Scanned ${subject}`} className="absolute inset-0 h-full w-full object-contain" />
        )}
        {!preview && !error && (
          // A guide frame the size of an ID card, to place the document in.
          <div aria-hidden="true" className="pointer-events-none absolute inset-[12%_14%] rounded-xl border-2 border-dashed border-white/80" />
        )}
        {starting && <p className="absolute inset-0 m-0 grid place-items-center text-sm font-semibold text-white">Starting the camera…</p>}
      </div>
      {error && (
        <p role="alert" className="m-0 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {preview ? (
          <Button type="button" variant="secondary" size="sm" onClick={retake}>
            Retake
          </Button>
        ) : (
          <>
            <Button type="button" size="sm" onClick={capture} disabled={starting || Boolean(error)}>
              <Icon name="camera" className="h-[18px] w-[18px]" />
              Capture
            </Button>
            {error && (
              <Button type="button" variant="secondary" size="sm" onClick={() => void start(chosenId)}>
                Try again
              </Button>
            )}
          </>
        )}
      </div>
      <p className="m-0 text-xs text-slate-500">Place the {subject} inside the frame, flat and well lit, then capture. Works with a document camera, a webcam, or a tablet camera.</p>
    </div>
  );
}
