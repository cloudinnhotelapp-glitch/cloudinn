// Login Page settings of the Super Admin console (/super-admin/login-page, owner request 2026-12-23): the background of
// the /login role page (default, a colour, or a picture) and the title colour.
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { LoginAppearanceView } from '@/features/super-admin/login-appearance/login-appearance-view';

// The page body sits inside Suspense, because it reads request-time data.
export default function LoginAppearancePage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <LoginAppearanceView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
