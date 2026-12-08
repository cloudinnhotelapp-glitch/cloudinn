// Business login pages (/login and each role's page) are shown in the browser's last language (owner request
// 2026-12-08); the switch is in the role popup and on each role's page. Signing in then uses the account's own language.
import { LanguageScope } from '@/lib/i18n/language-scope';

export default function LoginLayout({ children }: LayoutProps<'/login'>) {
  return (
    <>
      <LanguageScope />
      {children}
    </>
  );
}
