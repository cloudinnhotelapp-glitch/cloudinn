// Form text starts with a capital letter, site wide (owner request 2026-12-08: "form fields text starts capitalize site
// wide"). One listener for the whole app: while someone types or pastes into a text box or text area, a lowercase first
// letter becomes uppercase ("ravi kumar" → "Ravi kumar"). Only the first letter changes; the rest is kept as typed.
//
// Left alone, because a capital would be wrong there: email, password, web address, number, phone, and other non-text
// inputs; fields marked autoCapitalize="none"/"off" or autocomplete username/email/url/one-time-code; technical fields
// recognised by their id, name, or placeholder (search, email, links and web addresses, slugs, usernames and logins,
// passwords, tokens and keys, hosts and domains, codes, payment references, UPI and bank details, tax numbers); and any
// field (or part of a page) marked data-capitalize="off", and the shared search boxes (class ui-search).
'use client';

import { useEffect } from 'react';

// Text inputs only; every other input type is left alone.
const TEXT_TYPES = new Set(['', 'text']);
// Typing aids that say the value is not ordinary text.
const PLAIN_INPUT_MODES = new Set(['email', 'url', 'search', 'tel', 'numeric', 'decimal']);
const PLAIN_AUTOCOMPLETE = /\b(username|email|url|one-time-code|current-password|new-password|cc-number|postal-code)\b/i;
// Technical fields, by their id or name.
const TECHNICAL_ID = /search|e-?mail|url|uri\b|link|slug|social|maps|username|login|identifier|password|token|secret|api-?key|host|domain|code|reference|upi|payout|withdrawal-details|ifsc|account-number|gstin|tax-number|business-id|phone-number-id/i;
// Technical fields, by their placeholder (a search box, a web address, or an email).
const TECHNICAL_PLACEHOLDER = /^\s*search\b|https?:|www\.|@/i;

// Whether a field gets a capital first letter.
function capitalizes(field: HTMLInputElement | HTMLTextAreaElement): boolean {
  if (field.readOnly || field.disabled) return false;
  if (field instanceof HTMLInputElement && !TEXT_TYPES.has((field.getAttribute('type') ?? '').toLowerCase())) return false;
  if (field.closest('[data-capitalize="off"]')) return false;
  if (field.classList.contains('ui-search')) return false;
  const autoCapitalize = (field.getAttribute('autocapitalize') ?? '').toLowerCase();
  if (autoCapitalize === 'none' || autoCapitalize === 'off') return false;
  if (PLAIN_INPUT_MODES.has((field.getAttribute('inputmode') ?? '').toLowerCase())) return false;
  if (PLAIN_AUTOCOMPLETE.test(field.getAttribute('autocomplete') ?? '')) return false;
  if (TECHNICAL_ID.test(`${field.id} ${field.name}`)) return false;
  if (TECHNICAL_PLACEHOLDER.test(field.placeholder ?? '')) return false;
  return true;
}

// The browsers' own value setters. Setting through them (not field.value) lets React see the change and pass the
// capitalised text to the form's onChange.
function setValue(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(field, value);
}

// Capitalises the first letter as it is typed; runs before React reads the value.
function onInput(event: Event) {
  const field = event.target;
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
  if ((event as InputEvent).isComposing) return;
  const first = field.value.charAt(0);
  const upper = first.toLocaleUpperCase();
  if (!first || first === upper || first !== first.toLocaleLowerCase() || !capitalizes(field)) return;
  const { selectionStart, selectionEnd, selectionDirection } = field;
  setValue(field, upper + field.value.slice(1));
  // Same length, so the caret stays where it was.
  if (selectionStart !== null && selectionEnd !== null) field.setSelectionRange(selectionStart, selectionEnd, selectionDirection ?? undefined);
}

/** Turns the capital-first-letter rule on for the whole app (mounted once in the root layout). */
export function FormCapitalize() {
  useEffect(() => {
    window.addEventListener('input', onInput, true);
    return () => window.removeEventListener('input', onInput, true);
  }, []);
  return null;
}
