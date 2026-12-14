// Tables as cards on phones, site wide (owner request 2026-12-08: "mobile view tables use as card not scrolls site
// wide"). On small screens globals.css shows each row of a shared data table (.ui-table) as a card, one cell per line
// with its column name beside it. The column names come from here: every cell gets data-label with the heading of its
// column (colspan counted), for every .ui-table on the page, including tables that appear or change later. It only adds
// that attribute; nothing else on the page changes, and wide screens keep the normal table.
'use client';

import { useEffect } from 'react';

// Whether React has taken over this element. A table in the server HTML can be hydrated a moment after this component's
// effect runs (a later Suspense boundary); writing data-label before that makes React report a hydration mismatch (owner
// report 2026-12-14). React marks every element it owns with a "__reactFiber" key.
function hydrated(element: Element): boolean {
  return Object.keys(element).some((key) => key.startsWith('__reactFiber'));
}

// Writes each body cell's column heading into data-label. Returns false when the table is not hydrated yet (try later).
function labelTable(table: HTMLTableElement): boolean {
  if (!hydrated(table)) return false;
  const head = table.tHead?.rows[table.tHead.rows.length - 1];
  if (!head) return true;
  const names: string[] = [];
  for (const th of Array.from(head.cells)) {
    const name = (th.getAttribute('aria-label') ?? th.textContent ?? '').replace(/\s+/g, ' ').trim();
    for (let i = 0; i < Math.max(1, th.colSpan); i++) names.push(name);
  }
  for (const body of Array.from(table.tBodies)) {
    for (const row of Array.from(body.rows)) {
      let column = 0;
      for (const cell of Array.from(row.cells)) {
        const name = names[column] ?? '';
        if (cell.getAttribute('data-label') !== name) cell.setAttribute('data-label', name);
        column += Math.max(1, cell.colSpan);
      }
    }
  }
  return true;
}

export function TableCardLabels() {
  useEffect(() => {
    let frame = 0;
    let retry = 0;
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(run);
    };
    function run() {
      frame = 0;
      let waiting = false;
      document.querySelectorAll<HTMLTableElement>('table.ui-table').forEach((table) => {
        if (!labelTable(table)) waiting = true;
      });
      // Hydration changes nothing in the DOM, so the observer does not see it: check again shortly.
      if (waiting && !retry) {
        retry = window.setTimeout(() => {
          retry = 0;
          schedule();
        }, 150);
      }
    }
    run();
    // Rows and pages render after loading data; attributes are not watched, so writing data-label never loops.
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
      if (retry) window.clearTimeout(retry);
    };
  }, []);
  return null;
}
