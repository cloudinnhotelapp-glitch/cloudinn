// Soft entrance animation for the reseller landing page (owner request 2026-12-10: "use soft animation like this
// website", storifyacademy.com): a block marked with reveal() fades in from 16px lower and out of a light blur when it
// scrolls into view, once. Blocks in a row can be staggered with a delay, and a block can also come in from the side.
// The styles are in app/globals.css ([data-reveal]); <ScrollReveal /> turns them on, so without JavaScript, or for a
// visitor who asks for reduced motion, everything simply shows. A plain module (no 'use client') so server components
// can use it.
import type { CSSProperties } from 'react';

export function reveal(delayMs = 0, fromX = 0): { 'data-reveal': ''; style?: CSSProperties } {
  const style: Record<string, string> = {};
  if (delayMs) style['--reveal-delay'] = `${delayMs}ms`;
  if (fromX) style['--reveal-x'] = `${fromX}px`;
  return Object.keys(style).length > 0 ? { 'data-reveal': '', style: style as CSSProperties } : { 'data-reveal': '' };
}
