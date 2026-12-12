'use client';
// Turns on the soft entrance animation of the blocks marked with reveal() (see reveal.ts) inside the page it is placed
// in: it marks the page root (the closest [data-reveal-root]) so the blocks start hidden, then shows each block, once,
// when it scrolls into view. Blocks added later (such as loaded content) are watched too. Does nothing for a visitor
// who asks for reduced motion, or in a browser without IntersectionObserver: the blocks just show.
import { useEffect, useRef } from 'react';

export function ScrollReveal() {
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const root = marker.current?.closest<HTMLElement>('[data-reveal-root]');
    if (!root || !('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const seen = new WeakSet<Element>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute('data-revealed', '');
          io.unobserve(entry.target);
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -6% 0px' },
    );
    const watch = () => {
      root.querySelectorAll('[data-reveal]:not([data-revealed])').forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        io.observe(el);
      });
    };
    watch();
    root.setAttribute('data-reveal-on', '');
    const mo = new MutationObserver(watch);
    mo.observe(root, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
      root.removeAttribute('data-reveal-on');
    };
  }, []);

  return <span ref={marker} hidden />;
}
