// The Super Admin console's early theme script (kept in a plain module so the server layout can import it).
import { SUPER_ADMIN_THEME_KEY, SUPER_ADMIN_UI_KEY, themeBootstrap, uiStyleBootstrap } from '@/features/business/theme';

// Applies the Super Admin's saved theme and interface style (Classic, owner request 2026-11-24) before the console is painted.
export const SUPER_ADMIN_THEME_BOOTSTRAP = `${themeBootstrap(SUPER_ADMIN_THEME_KEY)}${uiStyleBootstrap(SUPER_ADMIN_UI_KEY)}`;
