// Side popups slide out to the right when they close, the way they slide in (owner request 2026-12-22 "when side popup
// close slideout like popup comes apply effect to when close popup all side popups"). Every side popup is a native
// <dialog class="ui-drawer">, closed from many places with dialog.close(); so close() is wrapped once, site wide: the
// popup really closes straight away (the page behind can be clicked and typed in at once, and focus goes back), and a
// still copy of it slides out on top (globals.css, .ui-drawer-ghost), then is removed. The copy cannot be clicked, typed
// in, or read by screen readers. Centred popups, people who prefer reduced motion, and the Escape key's own close are not
// changed; opening the popup again removes its copy at once.
'use client';

import { useEffect } from 'react';

// Longest wait for the slide-out, in case the animation-end event never comes.
const MAX_CLOSE_MS = 320;

type Patched = typeof HTMLDialogElement.prototype & { __drawerClosePatched?: boolean };
type FormField = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

export function DrawerCloseAnimation() {
  useEffect(() => {
    const proto = HTMLDialogElement.prototype as Patched;
    if (proto.__drawerClosePatched) return;
    proto.__drawerClosePatched = true;
    const realClose = proto.close;
    const realShowModal = proto.showModal;
    const ghosts = new WeakMap<HTMLDialogElement, () => void>();

    proto.close = function close(this: HTMLDialogElement, returnValue?: string) {
      const slide = this.open && this.classList.contains('ui-drawer') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!slide) return realClose.call(this, returnValue);
      ghosts.get(this)?.();
      const ghost = this.cloneNode(true) as HTMLDialogElement;
      // Typed values are properties, not attributes, so they are copied over to keep the picture unchanged.
      const from = this.querySelectorAll<FormField>('input, textarea, select');
      ghost.querySelectorAll<FormField>('input, textarea, select').forEach((field, index) => {
        const source = from[index];
        if (!source) return;
        if (field instanceof HTMLInputElement && source instanceof HTMLInputElement && (field.type === 'checkbox' || field.type === 'radio')) field.checked = source.checked;
        else field.value = source.value;
      });
      // No repeated ids, names or test ids, and nothing to reach with the keyboard or a screen reader.
      for (const node of [ghost, ...ghost.querySelectorAll('[id], [data-testid], [name]')]) {
        node.removeAttribute('id');
        node.removeAttribute('data-testid');
        node.removeAttribute('name');
      }
      ghost.classList.add('ui-drawer-ghost');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.inert = true;
      realClose.call(this, returnValue);
      // A popup opened from another popup slides out over that one, so its copy goes inside the popup still open on top.
      const host = [...document.querySelectorAll<HTMLDialogElement>('dialog:modal')].pop() ?? document.body;
      host.appendChild(ghost);
      const remove = () => {
        window.clearTimeout(timer);
        ghosts.delete(this);
        ghost.remove();
      };
      const timer = window.setTimeout(remove, MAX_CLOSE_MS);
      ghost.addEventListener('animationend', (event) => event.target === ghost && remove());
      ghosts.set(this, remove);
    };

    proto.showModal = function showModal(this: HTMLDialogElement) {
      ghosts.get(this)?.();
      return realShowModal.call(this);
    };
  }, []);
  return null;
}
