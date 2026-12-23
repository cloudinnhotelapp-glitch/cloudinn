// The upgrade message of a locked Pro feature (owner request 2026-12-22: "when i hide these features from super admin shows
// business users with these menus shows pro text and lock icon when click that pro locked menus to show upgrade"). A locked
// menu entry or the AI Assistant button sends PRO_LOCKED_EVENT; this dialog, mounted once in the business layout, opens in
// the middle of the screen with that feature's name. Users who see the subscription go to it; others are asked to contact
// their Admin. It is the native <dialog>, so Escape and the backdrop close it and focus returns to the menu.
'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icons';
import { PRO_LOCKED_EVENT } from '@/components/layout/sidebar-shell';
import { useBusinessSession } from './business-session';

export function ProUpgradeDialog() {
  const { can } = useBusinessSession();
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [feature, setFeature] = useState<string | null>(null);

  useEffect(() => {
    const open = (event: Event) => setFeature((event as CustomEvent<{ feature: string }>).detail?.feature ?? 'This feature');
    window.addEventListener(PRO_LOCKED_EVENT, open);
    return () => window.removeEventListener(PRO_LOCKED_EVENT, open);
  }, []);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (feature !== null && !dialog.open) dialog.showModal();
    if (feature === null && dialog.open) dialog.close();
  }, [feature]);

  const canUpgrade = can('subscription.view');
  const close = () => setFeature(null);
  return (
    <dialog
      ref={ref}
      aria-labelledby="pro-upgrade-title"
      aria-describedby="pro-upgrade-text"
      onClose={close}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-sm overflow-hidden rounded-2xl border-0 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/60 backdrop:backdrop-blur-sm dark:bg-slate-900 dark:text-slate-100"
    >
      {feature !== null && (
        <div className="flex flex-col items-center gap-3 px-6 pb-6 pt-7 text-center" data-testid="pro-upgrade-message">
          <span className="grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-lg shadow-amber-500/30">
            <Icon name="lock" className="h-7 w-7" />
          </span>
          <span className="rounded-md bg-gradient-to-r from-amber-400 to-orange-500 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">Pro feature</span>
          <h2 id="pro-upgrade-title" className="m-0 text-lg font-bold">
            Upgrade to Pro
          </h2>
          <p id="pro-upgrade-text" className="m-0 text-sm text-slate-600 dark:text-slate-300">
            <strong className="text-slate-900 dark:text-white">{feature}</strong> is a Pro feature and is not included in your current plan.{' '}
            {canUpgrade ? 'Upgrade your plan to unlock it, or contact CloudMyHotel support.' : 'Please ask your Admin to upgrade the plan to unlock it.'}
          </p>
          <div className="mt-2 flex w-full gap-3">
            <Button variant="secondary" className="min-h-11 flex-1" onClick={close}>
              {canUpgrade ? 'Not now' : 'OK'}
            </Button>
            {canUpgrade && (
              <Button
                className="min-h-11 flex-1"
                onClick={() => {
                  close();
                  router.push('/my-subscription');
                }}
              >
                View subscription
              </Button>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
