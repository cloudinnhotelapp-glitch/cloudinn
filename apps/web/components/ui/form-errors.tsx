// Form errors shown where they belong (owner request 2026-12-18, site wide: "Display each validation error directly below
// its corresponding input field. Highlight invalid fields with a red border. Remove red validation summary boxes."). Each
// message is placed below the field whose label it names (for example "Enter the guest's mobile number." goes below
// "Mobile number"; the longest matching label wins, so "Email address" beats "Address"), and that field gets a red
// border. A message that names no field on the form (a server message such as "A guest with this ID already exists",
// or "Could not reach the server") stays in a small box where the form shows its errors, since it has no field to sit under.
// Typing in a field, or changing it, removes its message and red border at once, without pressing the button again
// (owner request 2026-12-24 "when entered text on field remove validation without submit do this for site wide"); the
// form checks again when it is sent.
'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons';

// Lower-case text without the asterisk, "(optional)"-style notes in brackets, curly apostrophes, or extra spaces.
function normalise(text: string, dropBrackets: boolean): string {
  let value = text.replace(/[’‘]/g, "'").replace(/\*/g, ' ');
  if (dropBrackets) value = value.replace(/\([^)]*\)/g, ' ');
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

// True when the label appears in the message as whole words.
function names(message: string, label: string): boolean {
  if (!label) return false;
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(message);
}

// The ways a label can be named in a message: as written, and without a plural "s" ("ID files" -> "ID file").
function labelForms(label: string): string[] {
  return label.length > 3 && label.endsWith('s') ? [label, label.slice(0, -1)] : [label];
}

interface Placed {
  field: Element;
  slot: Element;
  messages: string[];
}

// Places each message below its field; the rest stay in the box.
export function FormErrors({ messages }: { messages: string[] }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [placed, setPlaced] = useState<Placed[]>([]);
  const [rest, setRest] = useState<string[]>(messages);
  // Compared by content, so a parent that builds a new list on every render does not cause a loop.
  const key = messages.join('\n');
  // Set when a message was removed by typing; sending the same messages again then shows them again.
  const cleared = useRef(false);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!cleared.current) return;
    cleared.current = false;
    setRound((value) => value + 1);
  }, [messages]);

  useLayoutEffect(() => {
    cleared.current = false;
    const list = key ? key.split('\n') : [];
    const here = anchor.current;
    const root = here?.closest('dialog') ?? here?.closest('form') ?? here?.closest('main') ?? document.body;
    // The visible fields of this form, with their label as text.
    const fields = [...root.querySelectorAll('[data-field]')]
      .filter((el) => (el as HTMLElement).getClientRects().length > 0)
      .map((el) => ({ el, label: normalise(el.querySelector(':scope > label')?.textContent ?? '', true) }));
    const byField = new Map<Element, string[]>();
    const left: string[] = [];
    for (const message of list) {
      const text = normalise(message, false);
      let best: { el: Element; length: number } | null = null;
      for (const field of fields) {
        for (const form of labelForms(field.label)) {
          if (names(text, form) && (!best || form.length > best.length)) best = { el: field.el, length: form.length };
        }
      }
      if (best) byField.set(best.el, [...(byField.get(best.el) ?? []), message]);
      else left.push(message);
    }
    for (const el of byField.keys()) el.setAttribute('data-invalid', 'true');
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the placement depends on the fields in the page
    setPlaced([...byField.entries()].map(([el, found]) => ({ field: el, slot: el.querySelector(':scope > [data-field-error-slot]') ?? el, messages: found })));
    // Typing in a field or changing it removes its message.
    const listeners = [...byField.keys()].map((el) => {
      const clear = () => {
        if (!el.hasAttribute('data-invalid')) return;
        el.removeAttribute('data-invalid');
        cleared.current = true;
        setPlaced((current) => current.filter((item) => item.field !== el));
      };
      el.addEventListener('input', clear);
      el.addEventListener('change', clear);
      return () => {
        el.removeEventListener('input', clear);
        el.removeEventListener('change', clear);
      };
    });
    setRest(left);
    // Brings the first field with a problem into view and puts the cursor in it.
    const first = [...byField.keys()][0] as HTMLElement | undefined;
    if (first) {
      first.scrollIntoView({ block: 'center', behavior: 'smooth' });
      first.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea')?.focus({ preventScroll: true });
    }
    return () => {
      for (const stop of listeners) stop();
      for (const el of byField.keys()) el.removeAttribute('data-invalid');
    };
  }, [key, round]);

  return (
    <>
      <span ref={anchor} hidden />
      {placed.map((item, index) =>
        createPortal(
          <p key={index} role="alert" data-testid="field-error" className="m-0 flex items-start gap-1 text-[12px] font-medium leading-snug text-red-600 dark:text-red-400">
            <Icon name="error" className="mt-px h-3.5 w-3.5 shrink-0" />
            <span>{item.messages.join(' ')}</span>
          </p>,
          item.slot,
        ),
      )}
      {rest.length > 0 && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-600 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
          <Icon name="error" className="mt-px h-[18px] w-[18px]" />
          <ul className="m-0 list-none space-y-0.5 p-0">
            {rest.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
