// A password box with an eye button that shows or hides what was typed (owner request 2026-11-27 "add eye icon to view
// password"), in the app's normal input style. The text is hidden again whenever the box is emptied by the form.
'use client';

import { useState, type InputHTMLAttributes } from 'react';
import { inputClass } from './fields';
import { Icon } from './icons';

// Props: the normal input attributes (the type is always a password box).
export type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>;

// Renders the box with the show/hide button inside its right edge.
export function PasswordInput({ className = '', ...rest }: PasswordInputProps) {
  const [show, setShow] = useState(false);
  return (
    // data-capitalize="off": shown as text, a password must still keep its first letter as typed (components/form-capitalize.tsx).
    <div className="relative" data-capitalize="off">
      <input type={show ? 'text' : 'password'} className={`${inputClass} pr-11 ${className}`} {...rest} />
      <button
        type="button"
        onClick={() => setShow((value) => !value)}
        aria-label={show ? 'Hide password' : 'Show password'}
        aria-pressed={show}
        className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent p-0 text-slate-400 transition-colors hover:text-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
      >
        <Icon name={show ? 'eyeOff' : 'eye'} className="h-5 w-5" />
      </button>
    </div>
  );
}
