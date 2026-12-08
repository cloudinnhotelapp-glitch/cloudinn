// Tables as cards on phones, site wide (owner request 2026-12-08: "mobile view tables use as card not scrolls site
// wide"). On small screens globals.css shows each row of a shared data table (.ui-table) as a card, one cell per line
// with its column name beside it. The column names come from here: every cell gets data-label with the heading of its
// column (colspan counted), for every .ui-table on the page, including tables that appear or change later. It only adds
// that attribute; nothing else on the page changes, and wide screens keep the normal table.
'use client';

import { useEffect } from 'react';

// Writes each body cell's column heading into data-label.
function labelTable(table: HTMLTableElement) {
  const head = table.tHead?.rows[table.tHead.rows.length - 1];
  if (!head) return;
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
}

export function TableCardLabels() {
  useEffect(() => {
    let frame = 0;
    const run = () => {
      frame = 0;
      document.querySelectorAll<HTMLTableElement>('table.ui-table').forEach(labelTable);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(run);
    };
    run();
    // Rows and pages render after loading data; attributes are not watched, so writing data-label never loops.
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
