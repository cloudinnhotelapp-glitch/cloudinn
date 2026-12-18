'use client';
// Sign-in on a 1-Day Demo's page (owner request 2026-12-11): the demo hotel, when the demo ends, and the shared demo login
// (shown and filled in, since every demo uses the same one; the link decides which demo opens). An ended or unknown demo
// points back to Request demo.
import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { DEMO_LOGIN, SUBSCRIPTION_PAGE_PATH, type BusinessSessionInfo, type DemoInfo } from '@hms/shared';
import { AuthError, AuthField, AuthSubmit } from '@/components/auth/auth-fields';
import { Icon } from '@/components/ui/icons';
import { ApiError, apiRequest, errorMessages } from '@/lib/api-client';
import { forgetClosedSidebarGroups } from '@/lib/sidebar-groups';
import { startFresh } from '@/lib/start-fresh';
import { demoEndText } from './request-demo';

type Loaded = { kind: 'loading' } | { kind: 'ready'; info: DemoInfo } | { kind: 'ended'; info: DemoInfo | null; reason: 'ended' | 'unknown' } | { kind: 'error'; messages: string[] };

function RequestAgain({ reason }: { reason: 'ended' | 'unknown' }) {
  return (
    <div role="status" className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
      <p className="m-0 flex items-center gap-2 text-base font-bold">
        <Icon name="schedule" className="h-5 w-5 text-amber-700" />
        {reason === 'ended' ? 'This demo has ended' : 'This demo link is not valid'}
      </p>
      <p className="m-0 text-sm">
        {reason === 'ended' ? 'Every demo lasts 24 hours.' : 'Check that you opened the whole link.'} Request a new demo to try CloudMyHotel again, or contact us for a walk-through.
      </p>
      <Link
        href="/home#demo"
        className="inline-flex items-center justify-center gap-2 self-start rounded-xl bg-[#2d7d62] px-5 py-2.5 text-sm font-bold text-white no-underline hover:bg-[#236350]"
      >
        Request a new demo
        <Icon name="arrowRight" className="h-4 w-4" />
      </Link>
    </div>
  );
}

// Reads the token from the address (/demo/<token>).
export function DemoSignInFromAddress() {
  const params = useParams<{ token: string }>();
  return <DemoSignIn token={params.token ?? ''} />;
}

export function DemoSignIn({ token }: { token: string }) {
  const [loaded, setLoaded] = useState<Loaded>({ kind: 'loading' });
  const [username, setUsername] = useState<string>(DEMO_LOGIN.username);
  const [password, setPassword] = useState<string>(DEMO_LOGIN.password);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    apiRequest<DemoInfo>('GET', `/public/demos/${encodeURIComponent(token)}`)
      .then((info) => live && setLoaded(info.expired ? { kind: 'ended', info, reason: 'ended' } : { kind: 'ready', info }))
      .catch((error: unknown) => {
        if (!live) return;
        if (error instanceof ApiError && error.status === 404) setLoaded({ kind: 'ended', info: null, reason: 'unknown' });
        else setLoaded({ kind: 'error', messages: errorMessages(error) });
      });
    return () => {
      live = false;
    };
  }, [token]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setErrors([]);
    setBusy(true);
    try {
      const info = await apiRequest<BusinessSessionInfo>('POST', `/public/demos/${encodeURIComponent(token)}/login`, { body: { username: username.trim(), password } });
      forgetClosedSidebarGroups();
      startFresh(info.subscription.access ? '/dashboard' : SUBSCRIPTION_PAGE_PATH);
    } catch (error) {
      if (error instanceof ApiError && error.status === 410 && loaded.kind === 'ready') setLoaded({ kind: 'ended', info: loaded.info, reason: 'ended' });
      else setErrors(errorMessages(error));
      setBusy(false);
    }
  }

  const shown = loaded.kind === 'ready' || loaded.kind === 'ended' ? loaded.info : null;
  const title = shown?.businessName ?? 'CloudMyHotel demo';

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="m-0 mb-1 text-xs font-bold uppercase tracking-widest text-[#2d7d62]">1-Day Demo</p>
        <h1 className="m-0 text-2xl font-black text-slate-900 sm:text-3xl">{title}</h1>
        {loaded.kind === 'ready' && (
          <p className="m-0 mt-1 text-sm text-slate-500">
            Your demo is open until <strong className="text-slate-700">{demoEndText(loaded.info.expiresAt)}</strong>.
          </p>
        )}
      </div>

      {loaded.kind === 'loading' && <p className="m-0 text-sm text-slate-500">Loading your demo…</p>}
      {loaded.kind === 'error' && <AuthError messages={loaded.messages} />}
      {loaded.kind === 'ended' && <RequestAgain reason={loaded.reason} />}
      {loaded.kind === 'ready' && (
        <form aria-label="Sign in to the demo" noValidate onSubmit={submit} className="flex flex-col gap-4">
          <div className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            Demo login: username <strong className="font-mono">{DEMO_LOGIN.username}</strong>, password <strong className="font-mono">{DEMO_LOGIN.password}</strong>
          </div>
          <AuthError messages={errors} />
          <AuthField id="demo-username" label="Username" icon="user" autoComplete="off" required value={username} onChange={(e) => setUsername(e.target.value)} />
          <AuthField id="demo-password" label="Password" icon="lock" type="password" autoComplete="off" required value={password} onChange={(e) => setPassword(e.target.value)} />
          <AuthSubmit busy={busy} busyLabel="Opening your demo…">
            Open demo
          </AuthSubmit>
          <p className="m-0 text-xs text-slate-500">Sample data only. Everything in this demo is removed when it ends.</p>
        </form>
      )}
    </div>
  );
}
