// Theme controls in the header on phones (owner requests 2026-11-28: "on mobile display classic and modern theme switcher
// and dark and light theme switcher on header", then "use classic and modern theme as icon on mobile view"): two round
// icon buttons, one switching between Modern and Classic and one between Dark and Light. Shown below the sm breakpoint
// only; wider screens keep the header's Theme drop-down and the sidebar's Dark/Light theme item.
'use client';

import type { UiStyle } from '@hms/shared';
import { Icon } from '@/components/ui/icons';

// Props: the id prefix of the controls, the chosen style and its setter, and the dark/light state and its toggle.
export interface MobileThemeControlsProps {
  idPrefix: string;
  uiStyle: UiStyle;
  onUiStyle: (style: UiStyle) => void;
  dark: boolean;
  onToggleDark: () => void;
}

const BUTTON =
  'grid h-9 w-9 shrink-0 place-items-center rounded-full border border-shell-line bg-white text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';

// Renders the two icon buttons side by side; each shows what a tap switches to.
export function MobileThemeControls({ idPrefix, uiStyle, onUiStyle, dark, onToggleDark }: MobileThemeControlsProps) {
  const classic = uiStyle === 'CLASSIC';
  const styleLabel = classic ? 'Modern theme' : 'Classic theme';
  const darkLabel = dark ? 'Light theme' : 'Dark theme';
  return (
    <div className="flex shrink-0 items-center gap-1.5 sm:hidden" data-testid="mobile-theme-controls">
      <button
        type="button"
        id={`${idPrefix}-mobile-ui-style`}
        onClick={() => onUiStyle(classic ? 'MODERN' : 'CLASSIC')}
        aria-label={styleLabel}
        title={styleLabel}
        className={BUTTON}
      >
        <Icon name={classic ? 'sparkles' : 'list'} className="h-[18px] w-[18px]" />
      </button>
      <button type="button" onClick={onToggleDark} aria-label={darkLabel} title={darkLabel} className={BUTTON}>
        <Icon name={dark ? 'lightMode' : 'darkMode'} className="h-[18px] w-[18px]" />
      </button>
    </div>
  );
}
