// Button component with consistent styles, variants, and a built-in loading state (the only button style in the app).
// Values follow the reference app's own buttons: 14px text, px-4/5 py-2.5, 12px radius; primary emerald-500 → 600.
import type { ButtonHTMLAttributes } from 'react';
import { Icon } from './icons';

// Visual style of a button.
// primary: solid emerald (Add/Create/Save); secondary: dark navy #0f172a with white text (Cancel, Import, Exchange);
// soft: emerald-tinted (the reference's Excel button); danger: solid red (confirming a delete);
// softDanger: red-tinted (the reference's PDF button; row-level Delete); ghost: text-only (red "Delete" link style);
// whatsapp: WhatsApp's green with white text, for every button that opens WhatsApp (owner request 2026-12-07).
export type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'danger' | 'softDanger' | 'ghost' | 'whatsapp';

// Tailwind classes for each variant; all colours come from the theme tokens.
const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'border border-transparent bg-brand-500 text-white hover:bg-brand-600 focus-visible:ring-brand-500/40',
  secondary: 'border border-[#0f172a] bg-[#0f172a] text-white hover:bg-slate-800 dark:border-slate-600 dark:bg-slate-700 dark:text-white dark:hover:bg-slate-600 focus-visible:ring-slate-400',
  soft: 'border border-brand-200 bg-brand-50 text-brand-600 hover:bg-brand-100 focus-visible:ring-brand-500/40',
  danger: 'border border-transparent bg-red-500 text-white hover:bg-red-600 focus-visible:ring-red-500/40',
  softDanger: 'border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 focus-visible:ring-red-500/40',
  ghost: 'border border-transparent bg-transparent text-red-500 hover:bg-red-50 focus-visible:ring-red-500/40',
  whatsapp: 'border border-transparent bg-[#25D366] text-white hover:bg-[#1DA851] focus-visible:ring-[#25D366]/40',
};

// Props: normal button attributes plus a variant and a busy flag.
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  /** md: page and dialog actions; sm: row actions inside tables (reference: px-3 py-1.5 text-[11.5px] bold, 8px radius);
   *  toolbar: as tall as the search and filter boxes and the Excel / PDF / Import buttons beside it (owner request 2026-12-01). */
  size?: 'md' | 'sm' | 'toolbar';
  busy?: boolean;
}

// Size classes.
const SIZES = { md: 'gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold', sm: 'gap-1 rounded-lg px-3 py-1.5 text-[11.5px] font-bold', toolbar: 'ui-transfer-btn shrink-0 gap-2 rounded-xl px-4 py-2 text-sm leading-5 font-semibold' } as const;

// Renders a button; while busy it is disabled and shows a small spinner with "Working…".
export function Button({ variant = 'primary', size = 'md', busy = false, disabled, className = '', children, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`ui-btn ui-btn-${variant} inline-flex items-center justify-center whitespace-nowrap transition-colors ${SIZES[size]} focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {busy ? (
        <>
          <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
          Working…
        </>
      ) : (
        children
      )}
    </button>
  );
}

// Re-exported so pages can put an icon before a button label without importing two modules.
export { Icon as ButtonIcon };
