// Page body shared by /login/admin, /login/manager, and /login/receptionist, laid out like the reference login page:
// the shared sign-in card, a back link, the heading (the role chosen on the role-selection popup), the role's login form,
// and the help text. There is no role tab bar here: the role is chosen on /login, and "Back to role selection" returns
// there to pick another.
import { Suspense } from 'react';
import { AuthFootnote, AuthHeading, AuthLayout, AuthTopLink } from '@/components/auth/auth-layout';
import { LoadingState } from '@/components/ui/states';
import { LanguageSwitch } from '@/lib/i18n/language-scope';
import { BusinessLoginForm } from '../business-login-form';
import { roleOption, type RoleOption } from './business-roles';

// Renders the complete login page for one role.
export function RoleLoginPage({ slug }: { slug: RoleOption['slug'] }) {
  const option = roleOption(slug);
  return (
    <AuthLayout footnote={`Signing in as ${option.title.replace(' Login', '')}`}>
      {/* The language switch (owner request 2026-12-08). */}
      <LanguageSwitch className="mb-3 self-center" />
      <AuthTopLink href="/login" icon="arrowLeft">
        Back to role selection
      </AuthTopLink>
      <AuthHeading title={option.title} />
      <Suspense fallback={<LoadingState />}>
        <BusinessLoginForm option={option} />
      </Suspense>
      <AuthFootnote text="Forgot your password? Ask your platform administrator to reset it. Sessions end automatically after inactivity." />
    </AuthLayout>
  );
}
