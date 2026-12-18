// Staff login page (/login/staff, next to /login/admin, /login/manager, and /login/receptionist; owner request 2026-11-12):
// the separate sign-in for employees who record attendance. It has no "Forgot password?" or business-login line; the
// logo and "Back to role selection" (like the other role logins, owner request 2026-12-13) return to the sign-in choice
// on /login. The old address /staff/login redirects here.
import type { Metadata } from 'next';
import { AuthHeading, AuthLayout, AuthTopLink } from '@/components/auth/auth-layout';
import { StaffLoginForm } from '@/features/staff-portal/staff-login-form';

// Browser tab title.
export const metadata: Metadata = { title: 'Staff attendance login · CloudMyHotel' };

// Renders the Staff sign-in page.
export default function StaffLoginPage() {
  return (
    <AuthLayout footnote="Staff attendance sign-in" homeHref="/login">
      <AuthTopLink href="/login" icon="arrowLeft">
        Back to role selection
      </AuthTopLink>
      <AuthHeading title="Staff login" />
      <StaffLoginForm />
    </AuthLayout>
  );
}
