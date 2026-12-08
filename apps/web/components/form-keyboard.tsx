// Keyboard-friendly forms, site wide (owner request 2026-12-08: "form fields are user friendly of keyboard keys, ex: if
// one field fill next arrow or enter"). One listener for the whole app:
//   Enter        → the next field of the same form or popup; on the last field Enter does what it always did (submits).
//                  Fields outside a form or popup are left alone.
//   Shift+Enter  → the previous field.
//   ↓ / ↑        → the next / previous field, in text boxes only (where the arrows have no other use).
// Left alone, so nothing that already works changes: text areas (Enter is a new line), keys a field handles itself (its
// own onKeyDown calls preventDefault: coupon, reward code, amenity, the phone country list), Ctrl/Alt/Cmd+Enter,
// typing in progress (IME), search boxes and pick-lists (Enter searches or picks), buttons and links, the arrows in
// number, date, and drop-down fields (they change the value), and anything inside data-enter-next="off".
'use client';

import { useEffect } from 'react';

type FormField = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

// Inputs that are not fields to type or choose in. Tick boxes and radio buttons are toggled with Space and reached with Tab;
// skipping them keeps Enter on the last box (e.g. the password before "Remember me") submitting the form.
const NOT_FIELDS = new Set(['hidden', 'submit', 'button', 'reset', 'image', 'file', 'range', 'color', 'checkbox', 'radio']);
// Inputs where the up and down arrows only move the caret, so they can move between fields instead.
const ARROW_TYPES = new Set(['', 'text', 'email', 'tel', 'url', 'password']);
const SEARCH_ID = /search/i;

function isField(element: Element): element is FormField {
  return element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement;
}

function inputType(field: FormField): string {
  return field instanceof HTMLInputElement ? (field.getAttribute('type') ?? '').toLowerCase() : field.tagName.toLowerCase();
}

// A search box or a pick-list, where Enter and the arrows already mean something.
function isSearchOrPicker(field: FormField): boolean {
  if (inputType(field) === 'search' || field.classList.contains('ui-search')) return true;
  if (SEARCH_ID.test(`${field.id} ${field.name}`) || /^\s*search\b/i.test(field.getAttribute('placeholder') ?? '')) return true;
  return field.getAttribute('role') === 'combobox' || field.hasAttribute('aria-autocomplete') || field.getAttribute('aria-expanded') === 'true' || !!field.getAttribute('list');
}

// The form or popup a field belongs to; fields outside both (the header's location list, filter bars) are left alone.
function scopeOf(field: FormField): Element | null {
  return field.form ?? field.closest('dialog, [role="dialog"]');
}

// The fields to move between: those of the same form or popup, visible and usable, in page order.
function fieldsAround(field: FormField, scope: Element): FormField[] {
  return Array.from(scope.querySelectorAll('input, select, textarea')).filter(
    (element): element is FormField => isField(element) && !NOT_FIELDS.has(inputType(element)) && !element.disabled && !(element instanceof HTMLInputElement && element.readOnly) && element.tabIndex >= 0 && element.getClientRects().length > 0,
  );
}

// Moves to the field `step` away in the same form or popup; false when there is none (the key then keeps its usual meaning).
function move(field: FormField, step: 1 | -1): boolean {
  const scope = scopeOf(field);
  if (!scope) return false;
  const fields = fieldsAround(field, scope);
  const next = fields[fields.indexOf(field) + step];
  if (!next) return false;
  next.focus();
  // Like Tab: the text of a box is selected, ready to be typed over.
  if (next instanceof HTMLInputElement && ARROW_TYPES.has(inputType(next))) next.select();
  return true;
}

function onKeyDown(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
  const field = event.target;
  if (!(field instanceof Element) || !isField(field) || field instanceof HTMLTextAreaElement) return;
  if (field.closest('[data-enter-next="off"]') || isSearchOrPicker(field)) return;
  const type = inputType(field);
  if (event.key === 'Enter') {
    if (NOT_FIELDS.has(type)) return;
    if (move(field, event.shiftKey ? -1 : 1)) event.preventDefault();
    return;
  }
  if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && !event.shiftKey && field instanceof HTMLInputElement && ARROW_TYPES.has(type)) {
    if (move(field, event.key === 'ArrowDown' ? 1 : -1)) event.preventDefault();
  }
}

/** Turns Enter and the arrow keys into "next field" for the whole app (mounted once in the root layout). */
export function FormKeyboard() {
  useEffect(() => {
    // Bubbling, so a field's own key handling runs first and can opt out with preventDefault.
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  return null;
}
