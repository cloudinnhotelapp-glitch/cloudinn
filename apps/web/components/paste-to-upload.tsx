// Paste to upload, site-wide (owner request 2026-12-24 "all this upload paste also work"): a picture or file copied to the
// clipboard (a screenshot, an image copied from a website, a file copied in the file manager) can be pasted with Ctrl+V /
// Cmd+V into any upload box. The pasted files are handed to the box's own file input, exactly as if they had been chosen
// in the file window, so each box keeps its own checks (types, size) and behaviour.
// Which box: the one under the mouse or holding the keyboard focus; otherwise the first empty box (then the first box) in
// the open popup, or on the page when no popup is open. Only boxes that accept the pasted file type are used, so a picture
// never goes to an Excel import. Pasting while typing in a text field is left alone.
'use client';

import { useEffect } from 'react';

// True when the file matches the input's accept list (".pdf", "image/png", "image/*").
function accepts(input: HTMLInputElement, file: File): boolean {
  const accept = input.accept.trim();
  if (!accept) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return accept.split(',').some((raw) => {
    const rule = raw.trim().toLowerCase();
    if (!rule) return false;
    if (rule.startsWith('.')) return name.endsWith(rule);
    if (rule.endsWith('/*')) return type.startsWith(rule.slice(0, -1));
    return type === rule;
  });
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'file', 'range', 'color'].includes(target.type)));

// The box around an input: the nearest marked upload zone, else the input's parent.
const zoneOf = (input: HTMLInputElement) => (input.closest('[data-upload-zone]') as HTMLElement | null) ?? input.parentElement;

export function PasteToUpload() {
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (event.defaultPrevented || isTyping(event.target)) return;
      const files = Array.from(event.clipboardData?.files ?? []);
      if (files.length === 0) return;
      // Inside the open popup only, when there is one.
      const modals = Array.from(document.querySelectorAll('dialog')).filter((dialog) => dialog.open && dialog.matches(':modal'));
      const scope: ParentNode = modals[modals.length - 1] ?? document;
      const inputs = Array.from(scope.querySelectorAll<HTMLInputElement>('input[type="file"]')).filter((input) => {
        // The input itself is often hidden behind its box; the box must be on screen.
        const zone = zoneOf(input);
        if (input.disabled || !zone || zone.getClientRects().length === 0) return false;
        if (scope === document && input.closest('dialog:not([open])')) return false;
        return files.some((file) => accepts(input, file));
      });
      if (inputs.length === 0) return;
      const active = document.activeElement;
      const target =
        inputs.find((input) => {
          const zone = zoneOf(input);
          return input === active || (zone !== null && (zone.matches(':hover') || (active !== null && zone.contains(active))));
        }) ??
        inputs.find((input) => !zoneOf(input)?.hasAttribute('data-upload-filled')) ??
        inputs[0]!;
      const chosen = files.filter((file) => accepts(target, file));
      const transfer = new DataTransfer();
      for (const file of target.multiple ? chosen : chosen.slice(0, 1)) transfer.items.add(file);
      event.preventDefault();
      target.files = transfer.files;
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.dispatchEvent(new Event('change', { bubbles: true }));
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);
  return null;
}
