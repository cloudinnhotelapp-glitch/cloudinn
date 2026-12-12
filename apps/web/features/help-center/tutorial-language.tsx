// Help Center (owner request 2026-12-05): the viewer's chosen language (English by default, remembered in this browser)
// and the English / മലയാളം switch used on the list and in the player. A language a tutorial does not have is shown as
// unavailable and cannot be chosen there.
'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { TUTORIAL_LANGUAGES, TUTORIAL_LANGUAGE_LABELS, type TutorialLanguage } from '@hms/shared';

const STORAGE_KEY = 'cloudinn.tutorialLanguage';
const listeners = new Set<() => void>();

// Reads the remembered language (English when none or unknown).
function read(): TutorialLanguage {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return (TUTORIAL_LANGUAGES as readonly string[]).includes(value ?? '') ? (value as TutorialLanguage) : 'en';
  } catch {
    return 'en';
  }
}

// The remembered language and a setter shared by every component on the page.
export function useTutorialLanguage(): [TutorialLanguage, (language: TutorialLanguage) => void] {
  const language = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read,
    () => 'en' as TutorialLanguage,
  );
  const set = useCallback((next: TutorialLanguage) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Private browsing may refuse storage; the choice still applies to this page.
    }
    listeners.forEach((listener) => listener());
  }, []);
  return [language, set];
}

// Props of the switch.
export interface LanguageSwitchProps {
  value: TutorialLanguage;
  onChange: (language: TutorialLanguage) => void;
  /** The languages that can be chosen; all when left out. */
  available?: readonly TutorialLanguage[];
  /** Accessible name of the group. */
  label?: string;
  disabled?: boolean;
}

// English / മലയാളം as a two-option radio group; an unavailable language is shown with "Not available".
export function LanguageSwitch({ value, onChange, available, label = 'Language', disabled = false }: LanguageSwitchProps) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800">
      {TUTORIAL_LANGUAGES.map((language) => {
        const usable = !available || available.includes(language);
        const selected = value === language;
        return (
          <button
            key={language}
            type="button"
            role="radio"
            // Round in both themes, to match its round frame (the Classic theme squares other round buttons).
            data-keep-round
            aria-checked={selected}
            lang={language}
            disabled={disabled || !usable}
            title={usable ? undefined : `${TUTORIAL_LANGUAGE_LABELS[language]} is not available for this tutorial`}
            onClick={() => onChange(language)}
            className={`min-h-9 rounded-full px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed ${
              selected ? 'bg-brand-500 text-white shadow-sm' : usable ? 'text-slate-700 hover:bg-white dark:text-slate-200 dark:hover:bg-slate-700' : 'text-slate-400 line-through dark:text-slate-500'
            }`}
          >
            {TUTORIAL_LANGUAGE_LABELS[language]}
            {!usable && <span className="sr-only"> (not available)</span>}
          </button>
        );
      })}
    </div>
  );
}
