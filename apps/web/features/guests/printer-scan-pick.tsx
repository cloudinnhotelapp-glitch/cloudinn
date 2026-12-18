// "Scan using printer" for guest ID documents (owner request 2026-11-29: "scan using printer then upload"). A web page
// cannot start a printer's scan, but the printer (or the Windows Scan app) saves each scan into a folder on the
// computer. The receptionist chooses that folder once (Chrome and Edge can open a folder the user picks; the choice is
// remembered on this computer), then for each guest: scan on the printer → "Use latest scan" → the newest JPG, PNG or
// PDF in the folder is shown and uploaded through the usual checks. A scan older than 10 minutes is flagged, so the
// previous guest's ID is not uploaded by mistake. Browsers without folder access are told to use Upload from computer.
'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icons';
import { formatDateTime } from '@/lib/format';

// The parts of the browser's folder access this uses (Chrome and Edge).
interface ScanFileHandle {
  kind: 'file';
  name: string;
  getFile: () => Promise<File>;
}
interface ScanFolderHandle {
  kind: 'directory';
  name: string;
  values: () => AsyncIterable<ScanFileHandle | { kind: 'directory'; name: string }>;
  queryPermission?: (options: { mode: 'read' }) => Promise<PermissionState>;
  requestPermission?: (options: { mode: 'read' }) => Promise<PermissionState>;
}
type FolderPicker = (options?: { id?: string; mode?: 'read'; startIn?: string }) => Promise<ScanFolderHandle>;

const SCAN_FILE = /\.(jpe?g|png|pdf)$/i;
const STALE_MS = 10 * 60 * 1000;
const DB = 'cloudinn-id-scan';
const STORE = 'folders';
const KEY = 'scan-folder';

// The chosen scan folder is kept in this browser's own storage, so it is asked for only once per computer. Storage may
// be unavailable (private windows); then the folder is simply asked for again next time.
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function loadFolder(): Promise<ScanFolderHandle | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const request = db.transaction(STORE).objectStore(STORE).get(KEY);
      request.onsuccess = () => resolve((request.result as ScanFolderHandle | undefined) ?? null);
      request.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}
async function saveFolder(folder: ScanFolderHandle): Promise<void> {
  try {
    const db = await openDb();
    db.transaction(STORE, 'readwrite').objectStore(STORE).put(folder, KEY);
  } catch {
    // Not remembered; the folder is asked for again next time.
  }
}

// Props: called with the chosen scan (or null when none is chosen).
export interface PrinterScanPickProps {
  onPicked: (file: File | null) => void;
  /** What is being scanned, for the wording (default "ID"; e.g. "document" for hotel assets). */
  subject?: string;
  /** Whose document the stale-scan warning names (default "this guest's ID"). */
  owner?: string;
}

// The steps, the folder, and "Use latest scan".
export function PrinterScanPick({ onPicked, subject = 'ID', owner = "this guest's ID" }: PrinterScanPickProps) {
  const picker = typeof window !== 'undefined' ? (window as unknown as { showDirectoryPicker?: FolderPicker }).showDirectoryPicker : undefined;
  const [folder, setFolder] = useState<ScanFolderHandle | null>(null);
  const [scan, setScan] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // True when the picked scan is more than 10 minutes old (worked out when it is picked).
  const [stale, setStale] = useState(false);

  // The folder chosen earlier on this computer.
  useEffect(() => {
    let active = true;
    void loadFolder().then((saved) => {
      if (active && saved) setFolder(saved);
    });
    return () => {
      active = false;
    };
  }, []);

  // Frees the preview's temporary link.
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  // Asks for the scan folder.
  async function chooseFolder() {
    setMessage(null);
    try {
      const chosen = await picker!({ id: 'cloudinn-id-scans', mode: 'read', startIn: 'documents' });
      setFolder(chosen);
      await saveFolder(chosen);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setMessage('The folder could not be opened. Choose it again.');
    }
  }

  // Finds the newest scan in the folder and offers it for upload.
  async function pickLatest() {
    if (!folder) return;
    setBusy(true);
    setMessage(null);
    try {
      if (folder.requestPermission && (await folder.queryPermission?.({ mode: 'read' })) !== 'granted' && (await folder.requestPermission({ mode: 'read' })) !== 'granted') {
        setMessage('CloudMyHotel needs permission to read the scan folder. Allow it, or choose the folder again.');
        return;
      }
      let newest: File | null = null;
      for await (const entry of folder.values()) {
        if (entry.kind !== 'file' || !SCAN_FILE.test(entry.name)) continue;
        const file = await (entry as ScanFileHandle).getFile();
        if (!newest || file.lastModified > newest.lastModified) newest = file;
      }
      if (!newest) {
        setMessage(`No scans (JPG, PNG, or PDF) in "${folder.name}" yet. Scan the ${subject} on the printer, then try again.`);
        onPicked(null);
        return;
      }
      setScan(newest);
      setStale(Date.now() - newest.lastModified > STALE_MS);
      setPreview(newest.type.startsWith('image/') ? URL.createObjectURL(newest) : null);
      onPicked(newest);
    } catch {
      setMessage('The scan folder could not be read. Choose it again.');
    } finally {
      setBusy(false);
    }
  }

  if (!picker) {
    return (
      <p role="note" className="m-0 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
        This browser cannot open the scan folder. Scan the {subject} on the printer, then use <strong>Upload from computer</strong> and choose the scanned file. (Chrome and Edge can pick up the latest scan by themselves.)
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3" data-testid="printer-scan">
      <ol className="m-0 flex flex-col gap-1 pl-5 text-sm text-slate-600 dark:text-slate-300">
        <li>Put the {subject} on the printer&apos;s scanner glass and press Scan (or scan with the Windows Scan app).</li>
        <li>Click <strong>Use latest scan</strong>; the newest scan in the scan folder is picked up.</li>
        <li>Check the picture, then click Upload.</li>
      </ol>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700">
        <Icon name="file" className="h-[18px] w-[18px] text-slate-500" />
        <span className="min-w-0 flex-1 truncate">
          Scan folder: <strong>{folder ? folder.name : 'not chosen yet'}</strong>
        </span>
        <Button type="button" variant="secondary" size="sm" onClick={() => void chooseFolder()}>
          {folder ? 'Change folder' : 'Choose scan folder'}
        </Button>
      </div>
      <div>
        <Button type="button" size="sm" onClick={() => void pickLatest()} disabled={!folder || busy}>
          <Icon name="download" className="h-[18px] w-[18px]" />
          {busy ? 'Looking…' : 'Use latest scan'}
        </Button>
      </div>
      {scan && (
        <div className="flex flex-col gap-2">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- a scan held only in this browser's memory
            <img src={preview} alt="Latest scan" className="max-h-64 w-full rounded-xl border border-slate-200 object-contain dark:border-slate-700" />
          ) : (
            <p className="m-0 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">PDF scan: {scan.name}</p>
          )}
          <p className="m-0 text-xs text-slate-500">
            Scanned {formatDateTime(new Date(scan.lastModified).toISOString())}
          </p>
          {stale && (
            <p role="alert" className="m-0 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
              This scan is more than 10 minutes old. Make sure it is {owner}, or scan again and click Use latest scan.
            </p>
          )}
        </div>
      )}
      {message && (
        <p role="alert" className="m-0 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
          {message}
        </p>
      )}
    </div>
  );
}
