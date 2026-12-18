// Business-user profile menu: in the top header, or as the Account entry of the phone bottom bar (variant "tab", owner
// request 2026-11-16). Shared menu component with business details and actions.
'use client';

import { ProfileMenu, type ProfileMenuProps } from '@/components/layout/profile-menu';
import { openAppFeedback } from '@/features/app-feedback/app-feedback-dialog';
import { initials, titleCase } from '@/lib/format';
import { LANGUAGE_SWITCH_ENABLED, useT } from '@/lib/i18n/language';
import { useBusinessSession } from '../business-session';

// Renders the menu for the signed-in business user: email, role and business, then the Light/Dark and Modern/Classic
// switches (owner request 2026-12-04), Settings, change password, Rate CloudMyHotel, and log out.
export function UserMenu({ onLogout, variant = 'header' }: { onLogout: () => void; variant?: ProfileMenuProps['variant'] }) {
  const { info, darkTheme, toggleTheme, uiStyle, setUiStyle, setLanguage } = useBusinessSession();
  const t = useT();
  // Until the session loads, the menu offers only logout.
  if (!info) {
    return <ProfileMenu initials="…" name={t('Signing in…')} subtitle={t('Checking your session')} detailLines={[]} items={[{ label: 'Log out', icon: 'logOut', onSelect: onLogout, danger: true }]} variant={variant} />;
  }
  return (
    <ProfileMenu
      variant={variant}
      initials={initials(info.user.name)}
      name={info.user.name}
      subtitle={t(titleCase(info.user.role))}
      detailLines={[info.user.email, `${t(titleCase(info.user.role))} · ${info.business.name}`]}
      appearance={{ dark: darkTheme, onToggleDark: toggleTheme, uiStyle, onUiStyle: setUiStyle, onLanguage: LANGUAGE_SWITCH_ENABLED ? setLanguage : undefined }}
      items={[
        { label: 'Settings', icon: 'settings', href: '/settings' },
        { label: 'Change password', icon: 'key', href: '/change-password' },
        // Rate the app at any time (owner request 2026-12-11; the same form as the monthly popup).
        { label: 'Rate CloudMyHotel', icon: 'star', onSelect: openAppFeedback },
        { label: 'Log out', icon: 'logOut', onSelect: onLogout, danger: true },
      ]}
    />
  );
}
