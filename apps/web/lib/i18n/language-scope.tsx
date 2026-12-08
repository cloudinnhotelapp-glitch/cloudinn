// Components of the language switch (owner request 2026-12-08), see lib/i18n/language.ts.
'use client';

import { useEffect } from 'react';
import { APP_LANGUAGES, type AppLanguage } from '@hms/shared';
import { Icon } from '@/components/ui/icons';
import { LANGUAGE_CODES, LANGUAGE_SWITCH_ENABLED, LANGUAGE_NAMES, readBrowserLanguage, saveBrowserLanguage, setActiveLanguage, useLanguage, useT } from './language';

/**
 * Turns the language on while it is on screen: the given one, or the browser's last choice. Leaving it (for example to
 * the Super Admin console) returns the page to English.
 */
export function LanguageScope({ language }: { language?: AppLanguage | null }) {
  useEffect(() => {
    setActiveLanguage(language ?? readBrowserLanguage());
  }, [language]);
  useEffect(() => () => setActiveLanguage('EN'), []);
  return null;
}

/** A text translated into the language on screen; usable inside server components. */
export function T({ children, values }: { children: string; values?: Record<string, string | number> }) {
  const t = useT();
  return <>{t(children, values)}</>;
}

/**
 * The switch itself: English, Malayalam, Arabic, each named in its own language. `onChange` saves the choice (the
 * signed-in user's account); without it the choice is kept in this browser only (login pages).
 */
export function LanguageSwitch({ onChange, className = '' }: { onChange?: (language: AppLanguage) => void; className?: string }) {
  const t = useT();
  const current = useLanguage();
  if (!LANGUAGE_SWITCH_ENABLED) return null;
  function choose(language: AppLanguage) {
    if (language === current) return;
    saveBrowserLanguage(language);
    setActiveLanguage(language);
    onChange?.(language);
  }
  return (
    <div role="group" aria-label={t('Language')} data-testid="language-switch" className={`flex items-center gap-1 rounded-full bg-shell-line/70 p-0.5 dark:bg-slate-800 ${className}`}>
      <Icon name="globe" className="mx-1.5 h-4 w-4 shrink-0 text-slate-500" />
      {APP_LANGUAGES.map((language) => (
        <button
          key={language}
          type="button"
          lang={LANGUAGE_CODES[language]}
          aria-pressed={language === current}
          onClick={() => choose(language)}
          className={`rounded-full border-0 px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 ${
            language === current ? 'bg-white text-brand-700 shadow-sm dark:bg-slate-950 dark:text-brand-300' : 'bg-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100'
          }`}
        >
          {LANGUAGE_NAMES[language]}
        </button>
      ))}
    </div>
  );
}
