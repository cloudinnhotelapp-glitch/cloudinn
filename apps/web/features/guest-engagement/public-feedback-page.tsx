// The guest's spin wheel page (/spin/<token>, owner request 2026-12-06; old /feedback/<token> links redirect here),
// opened from the WhatsApp link without signing in and made for phones: the hotel's name and logo and the prize wheel
// only (owner: "remove reviews from that page only spinner"; the Google review link stays in the WhatsApp message). Owner decision
// 2026-12-06 ("no feedback just spinner only"): no feedback form and no staff confirmation; the guest spins straight
// away. The server picks each spin's result; the wheel only turns to it. A reward never depends on a public review.
'use client';

import { useCallback, useEffect, useState } from 'react';
import type { PublicFeedbackPage, PublicRewardView, SpinResult } from '@hms/shared';
import { Icon } from '@/components/ui/icons';
import { rotationFor, SpinWheelGraphic } from './spin-wheel-graphic';

const SPIN_MS = 5200;

// Reads the API's error message.
async function failure(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: string | string[] };
    if (Array.isArray(body.message)) return body.message.join(' ');
    if (body.message) return body.message;
  } catch {
    // Not JSON.
  }
  return response.status === 429 ? 'Too many tries. Please wait a minute and try again.' : 'Something went wrong. Please try again.';
}

function formatDate(date: string): string {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}

export function PublicFeedbackPageView({ token }: { token: string }) {
  const url = `/api/v1/public/feedback/${encodeURIComponent(token)}`;
  const [page, setPage] = useState<PublicFeedbackPage | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [spinError, setSpinError] = useState<string | null>(null);
  const [result, setResult] = useState<SpinResult | null>(null);
  const [revealed, setRevealed] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store' });
      if (response.status === 404) return setNotFound(true);
      if (!response.ok) return setLoadError(await failure(response));
      setLoadError(null);
      setPage((await response.json()) as PublicFeedbackPage);
    } catch {
      setLoadError('Could not reach the hotel. Check your connection and try again.');
    }
  }, [url]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the page once in the browser
    void load();
  }, [load]);

  async function spin() {
    if (!page || spinning) return;
    setSpinning(true);
    setSpinError(null);
    setRevealed(false);
    try {
      const response = await fetch(`${url}/spin`, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: '{}' });
      if (!response.ok) {
        setSpinError(await failure(response));
        setSpinning(false);
        void load();
        return;
      }
      const spun = (await response.json()) as SpinResult;
      setResult(spun);
      const index = Math.max(0, Math.min(page.wheel.segments.length - 1, spun.position));
      setRotation((from) => rotationFor(index, page.wheel.segments.length, from, 7));
    } catch {
      setSpinError('Could not reach the hotel. Check your connection and try again.');
      setSpinning(false);
    }
  }

  function spinEnded() {
    setSpinning(false);
    setRevealed(true);
    void load();
  }

  if (notFound) {
    return (
      <Shell>
        <div className="rounded-2xl bg-white p-6 text-center shadow-sm">
          <h1 className="m-0 text-xl font-bold text-slate-900">This link is not valid</h1>
          <p className="m-0 mt-2 text-sm text-slate-500">Please check the link in your WhatsApp message, or ask the hotel to send it again.</p>
        </div>
      </Shell>
    );
  }
  if (!page) {
    return (
      <Shell>
        <p className="text-center text-sm text-slate-500" role="status">
          {loadError ?? 'Loading…'}
        </p>
        {loadError && (
          <button type="button" className="mx-auto block rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white" onClick={() => void load()}>
            Try again
          </button>
        )}
      </Shell>
    );
  }

  const wheel = page.wheel;
  const canSpin = wheel.published && !wheel.lockedReason && wheel.spinsLeft > 0;
  // Locked and no prize being shown: dim the wheel and show a disabled button with the reason under it.
  const locked = !canSpin && !spinning && !revealed && page.rewards.length === 0;
  // The reward just won (shown after the wheel stops), or the rewards already won before.
  const justWon = revealed && result ? result.reward : null;
  const shownRewards = page.rewards.filter((r) => !justWon || r.code !== justWon.code);

  return (
    <Shell>
      <header className="flex flex-col items-center gap-2 text-center">
        {page.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- a hotel logo from the API, any size
          <img src={page.logoUrl} alt={`${page.hotelName} logo`} className="h-16 max-w-[200px] object-contain" />
        ) : (
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-2xl font-bold text-white" aria-hidden>
            {page.hotelName.slice(0, 1)}
          </div>
        )}
        <h1 className="m-0 text-2xl font-extrabold text-slate-900">{page.hotelName}</h1>
        <p className="m-0 text-[15px] text-slate-600">
          Hello {page.guestFirstName}, {page.thankYouMessage ?? 'thank you for staying with us!'}
        </p>
      </header>


      {!wheel.published && (
        <section className="rounded-2xl bg-white p-5 text-center text-sm text-slate-600 shadow-sm" role="status" data-testid="wheel-locked">
          {wheel.lockedReason}
        </section>
      )}

      {wheel.published && (
        <section className="flex flex-col items-center gap-4 rounded-2xl bg-white p-5 shadow-sm" aria-labelledby="wheel-title">
          <h2 id="wheel-title" className="m-0 self-start text-lg font-bold text-slate-900">
            Spin to win
          </h2>
          {/* While locked the wheel is dimmed with a lock, so it does not look broken (owner report 2026-12-06). */}
          <div className="relative w-full">
            <div className={locked ? 'opacity-40 grayscale-[40%]' : undefined}>
              <SpinWheelGraphic slices={wheel.segments} rotation={rotation} durationMs={spinning ? SPIN_MS : 0} size={300} onSpinEnd={spinEnded} />
            </div>
            {locked && (
              <div className="absolute inset-0 flex items-center justify-center" aria-hidden>
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-900/85 text-3xl shadow-lg">🔒</span>
              </div>
            )}
          </div>
          {locked && (
            <button type="button" disabled className="w-full cursor-not-allowed rounded-xl bg-slate-200 px-4 py-3.5 text-base font-bold text-slate-500">
              🔒 Spin the wheel
            </button>
          )}
          {canSpin || spinning ? (
            <button type="button" onClick={() => void spin()} disabled={spinning} className="w-full rounded-xl bg-slate-900 px-4 py-3.5 text-base font-bold text-white disabled:opacity-60">
              {spinning ? 'Spinning…' : `Spin the wheel${wheel.spinsLeft > 1 ? ` (${wheel.spinsLeft} spins left)` : ''}`}
            </button>
          ) : (
            !revealed && (
              <p className="m-0 text-center text-sm text-slate-600" role="status" data-testid="wheel-locked">
                {wheel.lockedReason}
              </p>
            )
          )}
          {spinError && (
            <p className="m-0 text-center text-sm text-red-600" role="alert">
              {spinError}
            </p>
          )}
          {revealed && result && !result.reward && (
            <p className="m-0 text-center text-base font-semibold text-slate-700" role="status" data-testid="spin-result">
              {result.label}. {result.spinsLeft > 0 ? 'Try again!' : 'Thank you for your feedback!'}
            </p>
          )}
        </section>
      )}

      {justWon && <RewardCard reward={justWon} highlight />}
      {shownRewards.map((reward) => (
        <RewardCard key={reward.code} reward={reward} />
      ))}

      <footer className="pb-6 text-center text-xs text-slate-400">{page.businessName} · powered by CloudInn</footer>
    </Shell>
  );
}

function RewardCard({ reward, highlight = false }: { reward: PublicRewardView; highlight?: boolean }) {
  const used = reward.state !== 'ISSUED';
  return (
    <section className={`rounded-2xl p-5 text-center shadow-sm ${highlight ? 'bg-emerald-600 text-white' : 'bg-white text-slate-900'}`} aria-label="Your reward" data-testid="reward-card">
      {highlight && <p className="m-0 text-sm font-semibold uppercase tracking-wide opacity-90">🎉 Congratulations!</p>}
      <p className="m-0 mt-1 text-xl font-extrabold">{reward.title}</p>
      <p className={`m-0 mt-1 text-sm ${highlight ? 'opacity-90' : 'text-slate-600'}`}>{reward.description}</p>
      {/* The code with a copy button (owner request 2026-12-06 "add copy icon to copy code"). */}
      <div className="mx-auto mt-3 flex w-fit items-center gap-2">
        <p className={`m-0 rounded-xl border-2 border-dashed px-4 py-2 font-mono text-2xl font-bold tracking-widest ${highlight ? 'border-white/70' : 'border-slate-300'}`} data-testid="reward-code">
          {reward.code}
        </p>
        <CopyCodeButton code={reward.code} highlight={highlight} />
      </div>
      <p className={`m-0 mt-2 text-sm ${highlight ? 'opacity-90' : 'text-slate-600'}`}>{used ? (reward.state === 'REDEEMED' ? 'Already used. Thank you!' : `Expired on ${formatDate(reward.expiresOn)}.`) : `Valid until ${formatDate(reward.expiresOn)}. Show this code at the hotel.`}</p>
      {reward.terms && <p className={`m-0 mt-2 text-xs ${highlight ? 'opacity-80' : 'text-slate-500'}`}>{reward.terms}</p>}
    </section>
  );
}

// Copies the reward code. The clipboard API needs a secure page (https); otherwise a hidden text box is copied instead.
function CopyCodeButton({ code, highlight }: { code: string; highlight: boolean }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(code);
        ok = true;
      }
    } catch {
      // Falls back below.
    }
    if (!ok) {
      const box = document.createElement('textarea');
      box.value = code;
      box.setAttribute('readonly', '');
      box.style.position = 'fixed';
      box.style.opacity = '0';
      document.body.appendChild(box);
      box.select();
      ok = document.execCommand('copy');
      box.remove();
    }
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }
  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={copied ? 'Code copied' : `Copy code ${code}`}
      className={`flex h-12 min-w-12 shrink-0 items-center justify-center gap-1 rounded-xl border-0 px-3 text-sm font-semibold ${highlight ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'}`}
      data-testid="copy-reward-code"
    >
      <Icon name={copied ? 'check' : 'copy'} className="h-5 w-5" />
      {copied && <span role="status">Copied</span>}
    </button>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-gradient-to-b from-emerald-50 to-slate-100 px-4 py-6">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4">{children}</div>
    </main>
  );
}
