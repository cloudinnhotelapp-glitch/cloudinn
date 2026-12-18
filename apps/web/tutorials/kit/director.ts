// Drives the real CloudMyHotel app for a tutorial recording (owner request 2026-12-05): a visible cursor that glides to each
// control, a ripple on every click, a highlight box with an optional label for the control being explained, and typing
// at a readable speed. Each narration line is one step: the step's actions run while the line is spoken, and the next
// step starts after both have finished, so the picture never runs ahead of the voice.
import type { Locator, Page } from '@playwright/test';
import type { SpokenLine } from './narration';

// One timed narration line in the recording (seconds from the start of the screen recording).
export interface TimelineMark {
  start: number;
  seconds: number;
  text: string;
  file: string;
}

// Script run in every page of the recording: the cursor, click ripple, and highlight box (drawn above the app, ignored by it).
export const OVERLAY_SCRIPT = `(() => {
  if (window.__tutorialOverlay) return;
  window.__tutorialOverlay = true;
  const ready = () => {
    const style = document.createElement('style');
    style.textContent = \`
      #tut-cursor{position:fixed;left:0;top:0;width:28px;height:28px;margin:-4px 0 0 -4px;z-index:2147483647;pointer-events:none;transition:transform .05s linear;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}
      .tut-ripple{position:fixed;z-index:2147483646;pointer-events:none;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:9999px;border:3px solid #f59e0b;background:rgba(245,158,11,.25);animation:tut-ripple .6s ease-out forwards}
      @keyframes tut-ripple{to{transform:scale(3.4);opacity:0}}
      #tut-highlight{position:fixed;z-index:2147483645;pointer-events:none;border:3px solid #f59e0b;border-radius:12px;box-shadow:0 0 0 9999px rgba(15,23,42,.18);transition:all .25s ease}
      #tut-label{position:fixed;z-index:2147483646;pointer-events:none;background:#0f172a;color:#fff;font:600 15px/1.3 "Segoe UI","Nirmala UI",sans-serif;padding:7px 12px;border-radius:10px;max-width:420px;box-shadow:0 6px 16px rgba(0,0,0,.25)}
    \`;
    document.head.appendChild(style);
    const cursor = document.createElement('div');
    cursor.id = 'tut-cursor';
    cursor.innerHTML = '<svg viewBox="0 0 24 24" width="28" height="28"><path d="M4 2l16 9.5-7 1.6 4.2 7.4-3 1.6-4.1-7.5L4 19z" fill="#fff" stroke="#0f172a" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.body.appendChild(cursor);
    const saved = JSON.parse(sessionStorage.getItem('tut-cursor') || '[640,360]');
    const move = (x, y) => { cursor.style.transform = 'translate(' + x + 'px,' + y + 'px)'; sessionStorage.setItem('tut-cursor', JSON.stringify([x, y])); };
    move(saved[0], saved[1]);
    document.addEventListener('mousemove', (e) => move(e.clientX, e.clientY), true);
    document.addEventListener('mousedown', (e) => {
      const ripple = document.createElement('div');
      ripple.className = 'tut-ripple';
      ripple.style.left = e.clientX + 'px';
      ripple.style.top = e.clientY + 'px';
      document.body.appendChild(ripple);
      setTimeout(() => ripple.remove(), 700);
    }, true);
    window.__tutHighlight = (rect, label) => {
      document.getElementById('tut-highlight')?.remove();
      document.getElementById('tut-label')?.remove();
      if (!rect) return;
      const box = document.createElement('div');
      box.id = 'tut-highlight';
      Object.assign(box.style, { left: rect.x - 6 + 'px', top: rect.y - 6 + 'px', width: rect.width + 12 + 'px', height: rect.height + 12 + 'px' });
      document.body.appendChild(box);
      if (label) {
        const tag = document.createElement('div');
        tag.id = 'tut-label';
        tag.textContent = label;
        document.body.appendChild(tag);
        const below = rect.y + rect.height + 16;
        const top = below + 40 < window.innerHeight ? below : Math.max(8, rect.y - 52);
        tag.style.top = top + 'px';
        tag.style.left = Math.max(8, Math.min(rect.x, window.innerWidth - tag.offsetWidth - 8)) + 'px';
      }
    };
  };
  if (document.body) ready(); else document.addEventListener('DOMContentLoaded', ready);
})();`;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// The recording session for one tutorial in one language.
export class Director {
  readonly marks: TimelineMark[] = [];
  private cursor = { x: 640, y: 360 };
  thumbnail: Buffer | null = null;

  constructor(
    readonly page: Page,
    private readonly startedAt: number,
  ) {}

  // Seconds since the screen recording started.
  private now(): number {
    return (Date.now() - this.startedAt) / 1000;
  }

  // Speaks one line while running its actions; waits for both, plus a short pause.
  async step(line: SpokenLine, run?: (director: Director) => Promise<void>): Promise<void> {
    const start = this.now();
    this.marks.push({ start, seconds: line.seconds, text: line.text, file: line.file });
    await Promise.all([run ? run(this) : Promise.resolve(), sleep(line.seconds * 1000)]);
    await sleep(450);
  }

  // Glides the cursor to the middle of a control (scrolling it into view first).
  async moveTo(target: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
    await target.waitFor({ state: 'visible', timeout: 15_000 });
    await target.scrollIntoViewIfNeeded({ timeout: 15_000 });
    let box = await target.boundingBox({ timeout: 15_000 });
    if (!box) throw new Error(`Not visible: ${target.toString()}`);
    // A control scrolled just under the sticky page header is hidden by it (a click would land on the header): when
    // something else is at the point, the control is scrolled to the middle of the screen first.
    const covered = (b: NonNullable<typeof box>) =>
      target.evaluate((el, [px, py]) => {
        const hit = document.elementFromPoint(px!, py!);
        return !hit || !(el === hit || el.contains(hit) || hit.contains(el));
      }, [b.x + Math.min(b.width / 2, 60), b.y + Math.min(b.height / 2, 20)]);
    if (await covered(box)) {
      await target.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await sleep(300);
      box = (await target.boundingBox({ timeout: 15_000 })) ?? box;
    }
    const x = box.x + Math.min(box.width / 2, 60);
    const y = box.y + box.height / 2;
    const distance = Math.hypot(x - this.cursor.x, y - this.cursor.y);
    await this.page.mouse.move(x, y, { steps: Math.max(12, Math.round(distance / 18)) });
    this.cursor = { x, y };
    await sleep(150);
    return box;
  }

  // Moves to a control and clicks it.
  async click(target: Locator): Promise<void> {
    await this.moveTo(target);
    await this.page.mouse.down();
    await sleep(90);
    await this.page.mouse.up();
    await sleep(350);
  }

  // Clicks a field and types into it at a readable speed (a password is filled at once; it shows as dots anyway).
  async type(target: Locator, text: string, options: { secret?: boolean; clear?: boolean } = {}): Promise<void> {
    await this.click(target);
    if (options.clear !== false) {
      await target.fill('');
      // A number box may put its minimum back when emptied (Adults → 1): select it so typing replaces it.
      await target.press('Control+A');
    }
    if (options.secret) await target.fill(text);
    else await this.page.keyboard.type(text, { delay: 55 });
    await sleep(250);
  }

  // Picks an option of a select box (by its visible label).
  async choose(target: Locator, label: string): Promise<void> {
    await this.moveTo(target);
    await target.selectOption({ label });
    await sleep(400);
  }

  // Points at a control with a highlight box and an optional label, for the given time.
  async point(target: Locator, label?: string, ms = 2200): Promise<void> {
    const box = await this.moveTo(target);
    await this.page.evaluate(([rect, text]) => (window as unknown as { __tutHighlight: (r: unknown, l?: string) => void }).__tutHighlight(rect, text), [box, label] as const);
    await sleep(ms);
    await this.page.evaluate(() => (window as unknown as { __tutHighlight: (r: null) => void }).__tutHighlight(null));
  }

  // Waits a moment (lets a page finish loading on screen).
  async wait(ms: number): Promise<void> {
    await sleep(ms);
  }

  // Keeps a still of the current screen for the thumbnail.
  async keepThumbnail(): Promise<void> {
    // Without the tutorial cursor and highlight.
    await this.page.evaluate(() => document.querySelectorAll<HTMLElement>('#tut-cursor,#tut-highlight,#tut-label').forEach((el) => (el.style.visibility = 'hidden')));
    this.thumbnail = await this.page.screenshot({ type: 'jpeg', quality: 90 });
    await this.page.evaluate(() => document.querySelectorAll<HTMLElement>('#tut-cursor,#tut-highlight,#tut-label').forEach((el) => (el.style.visibility = '')));
  }
}
