// The sign-in panel's headline: in English with its two highlighted phrases; in another language (owner request
// 2026-12-08) the whole translated sentence, since word order differs between languages.
'use client';

import { useLanguage, useT } from '@/lib/i18n/language';

export function BrandSlogan() {
  const language = useLanguage();
  const t = useT();
  if (language !== 'EN') return <>{t('Run every front desk with confidence.')}</>;
  return (
    <>
      Run every <span className="bg-gradient-to-r from-amber-400 to-yellow-300 bg-clip-text text-transparent">front desk</span> with <span className="bg-gradient-to-r from-amber-400 to-yellow-300 bg-clip-text text-transparent">confidence.</span>
    </>
  );
}
