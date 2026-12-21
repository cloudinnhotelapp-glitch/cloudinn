// Keeps the page from jumping sideways when a popup opens. While a popup is open the page behind it cannot scroll
// (globals.css, "The page behind an open popup"), so its scrollbar goes; this records how much of the window the
// scrollbar took, as a percentage (which holds at every zoom level), and the page keeps that much space on the right.
'use client';

import { useEffect } from 'react';

export function PageScrollbar() {
  useEffect(() => {
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      // Measured only while the page can scroll; with a popup open the last value stays.
      if (document.querySelector('dialog:modal, [data-scroll-lock]')) return;
      const share = Math.max(0, 1 - root.getBoundingClientRect().width / window.innerWidth);
      root.style.setProperty('--page-scrollbar', `${(share * 100).toFixed(3)}%`);
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, []);
  return null;
}
