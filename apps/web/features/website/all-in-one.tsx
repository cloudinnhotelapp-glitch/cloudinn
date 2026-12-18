'use client';
// The All-in-One QR page (owner requests 2026-12-10: "all in one Qr (all.bloomaxresidency.com)", then "create this page
// like we did on create website adding links and preview after publishing link generate", then "this page same exactly
// style like https://all.bloomaxresidency.com/"). As the reference: the hotel's round logo in the middle of a light grey
// page, the ways to reach the hotel as white tiles in a ring around it (they burst out of the logo when the page opens;
// Google Review is the wide card on the right), a white Pay button under the ring that opens the UPI QR code, and at the
// bottom a Share button and the orange "Add to Contact". The hotel's own extra links sit under the ring as white buttons.
// Public at <CloudMyHotel address>/<address>/go while published; the same component is the builder's live preview.
/* eslint-disable @next/next/no-img-element -- the hotel's own uploaded logo, served by the API with its own checks */
import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { AllInOneActionKey, AllInOneSocialKey, PublicAllInOne } from '@hms/shared';
import { QrCode } from './qr-code';
import { linksFont } from './site-font';
import './all-in-one.css';

// Filled marks (24×24), so the page needs no icon font.
const MARK = {
  phone:
    'M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z',
  pin: 'M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z',
  mail: 'M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z',
  google:
    'M12.48 10.92v3.28h7.84c-.24 1.84-.85 3.19-1.79 4.13-1.15 1.15-2.93 2.4-6.05 2.4-4.83 0-8.6-3.89-8.6-8.72s3.77-8.72 8.6-8.72c2.6 0 4.51 1.03 5.91 2.35l2.31-2.31C18.75 1.44 16.13 0 12.48 0 5.87 0 .31 5.39.31 12s5.56 12 12.17 12c3.57 0 6.27-1.17 8.37-3.36 2.16-2.16 2.84-5.21 2.84-7.67 0-.76-.05-1.47-.17-2.05H12.48z',
  share:
    'M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z',
  whatsapp:
    'M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.06 2.88 1.21 3.08.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.19 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35zM12.05 21.5h-.01a9.4 9.4 0 0 1-4.79-1.31l-.34-.2-3.56.93.95-3.47-.22-.36a9.38 9.38 0 0 1-1.44-5.01c0-5.2 4.23-9.43 9.43-9.43a9.43 9.43 0 0 1 9.42 9.44c0 5.2-4.23 9.43-9.44 9.43zm8.02-17.45A11.3 11.3 0 0 0 12.05.72C5.8.72.71 5.8.71 12.05c0 2 .52 3.95 1.52 5.67L.62 23.6l6.02-1.58a11.3 11.3 0 0 0 5.4 1.38h.01c6.25 0 11.34-5.08 11.34-11.34 0-3.03-1.18-5.88-3.32-8.01z',
  instagram:
    'M12 2.16c3.2 0 3.58.01 4.85.07 1.17.05 1.8.25 2.23.41.56.22.96.48 1.38.9.42.42.68.82.9 1.38.16.42.36 1.06.41 2.23.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.05 1.17-.25 1.8-.41 2.23-.22.56-.48.96-.9 1.38-.42.42-.82.68-1.38.9-.42.16-1.06.36-2.23.41-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-1.17-.05-1.8-.25-2.23-.41a3.7 3.7 0 0 1-1.38-.9 3.7 3.7 0 0 1-.9-1.38c-.16-.42-.36-1.06-.41-2.23C2.17 15.58 2.16 15.2 2.16 12s.01-3.58.07-4.85c.05-1.17.25-1.8.41-2.23.22-.56.48-.96.9-1.38.42-.42.82-.68 1.38-.9.42-.16 1.06-.36 2.23-.41C8.42 2.17 8.8 2.16 12 2.16zM12 0C8.74 0 8.33.01 7.05.07 5.78.13 4.9.33 4.14.63a5.9 5.9 0 0 0-2.13 1.38A5.9 5.9 0 0 0 .63 4.14C.33 4.9.13 5.78.07 7.05.01 8.33 0 8.74 0 12s.01 3.67.07 4.95c.06 1.27.26 2.15.56 2.91.3.79.72 1.46 1.38 2.13a5.9 5.9 0 0 0 2.13 1.38c.76.3 1.64.5 2.91.56C8.33 23.99 8.74 24 12 24s3.67-.01 4.95-.07c1.27-.06 2.15-.26 2.91-.56a5.9 5.9 0 0 0 2.13-1.38 5.9 5.9 0 0 0 1.38-2.13c.3-.76.5-1.64.56-2.91.06-1.28.07-1.69.07-4.95s-.01-3.67-.07-4.95c-.06-1.27-.26-2.15-.56-2.91a5.9 5.9 0 0 0-1.38-2.13A5.9 5.9 0 0 0 19.86.63C19.1.33 18.22.13 16.95.07 15.67.01 15.26 0 12 0zm0 5.84a6.16 6.16 0 1 0 0 12.32 6.16 6.16 0 0 0 0-12.32zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.4-11.85a1.44 1.44 0 1 0 0 2.88 1.44 1.44 0 0 0 0-2.88z',
  facebook: 'M9.2 24V13.06H5.5V8.8h3.7V5.66C9.2 2 11.43 0 14.7 0c1.57 0 2.92.12 3.3.17v3.83h-2.27c-1.78 0-2.12.85-2.12 2.09V8.8h4.24l-.55 4.26h-3.69V24H9.2z',
  youtube: 'M23.5 6.19a3.02 3.02 0 0 0-2.12-2.14C19.5 3.55 12 3.55 12 3.55s-7.5 0-9.38.5A3.02 3.02 0 0 0 .5 6.19C0 8.07 0 12 0 12s0 3.93.5 5.81a3.02 3.02 0 0 0 2.12 2.14c1.88.5 9.38.5 9.38.5s7.5 0 9.38-.5a3.02 3.02 0 0 0 2.12-2.14C24 15.93 24 12 24 12s0-3.93-.5-5.81zM9.55 15.57V8.43L15.82 12l-6.27 3.57z',
  x: 'M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.65l-5.21-6.82-5.97 6.82H1.68l7.73-8.84L1.25 2.25h6.83l4.71 6.23 5.45-6.23zm-1.16 17.52h1.83L7.08 4.13H5.12l11.96 15.64z',
  tripadvisor: 'M12 4.5c-2.9 0-5.6.8-7.7 2.3H0l1.9 2.1A5.5 5.5 0 0 0 5.6 18.5a5.5 5.5 0 0 0 4.4-2.2L12 19l2-2.7a5.5 5.5 0 0 0 9.9-3.3c0-1.6-.7-3-1.8-4.1L24 6.8h-4.3A13.7 13.7 0 0 0 12 4.5zM5.6 9.6a3.4 3.4 0 1 1 0 6.8 3.4 3.4 0 0 1 0-6.8zm12.8 0a3.4 3.4 0 1 1 0 6.8 3.4 3.4 0 0 1 0-6.8zM5.6 11.3a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4zm12.8 0a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4z',
} as const;
// Line icons (24×24, stroked).
const LINE = {
  globe: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M2 12h20 M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z',
  link: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71 M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
  copy: 'M9 9h11v11H9z M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
  plus: 'M12 5v14 M5 12h14',
  close: 'M18 6 6 18 M6 6l12 12',
} as const;

function Mark({ name }: { name: keyof typeof MARK }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d={MARK[name]} />
    </svg>
  );
}
function Line({ name }: { name: keyof typeof LINE }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={LINE[name]} />
    </svg>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join('') || 'H';

type TileKey = AllInOneActionKey | AllInOneSocialKey;
// Each tile's mark and colour, as the reference (brand colours on white tiles).
const TILES: Record<TileKey, { icon: ReactNode; color: string }> = {
  call: { icon: <Mark name="phone" />, color: '#4285f4' },
  whatsapp: { icon: <Mark name="whatsapp" />, color: '#25d366' },
  directions: { icon: <Mark name="pin" />, color: '#ea4335' },
  review: { icon: <Mark name="google" />, color: '#dc3c2a' },
  website: { icon: <Line name="globe" />, color: '#1a2b4c' },
  email: { icon: <Mark name="mail" />, color: '#d93025' },
  instagram: { icon: <Mark name="instagram" />, color: '#e1306c' },
  facebook: { icon: <Mark name="facebook" />, color: '#3b5998' },
  youtube: { icon: <Mark name="youtube" />, color: '#ff0000' },
  x: { icon: <Mark name="x" />, color: '#111111' },
  tripadvisor: { icon: <Mark name="tripadvisor" />, color: '#00af87' },
};
// Order round the ring, clockwise from the left, as the reference: Instagram, Facebook, WhatsApp (top), Call, Google
// Review (right), Website, YouTube (bottom), Directions; the others after.
const RING_ORDER: TileKey[] = ['instagram', 'facebook', 'whatsapp', 'call', 'review', 'website', 'youtube', 'directions', 'email', 'x', 'tripadvisor'];

interface Tile {
  key: TileKey;
  label: string;
  href: string;
  external: boolean;
}

/** Where each tile sits: evenly round a circle, Google Review at 3 o'clock (or the first tile at 9 o'clock). */
function ring(tiles: Tile[]) {
  const count = tiles.length;
  const review = tiles.findIndex((tile) => tile.key === 'review');
  const placed = tiles.map((tile, index) => {
    const turn = review >= 0 ? (index - review) / count : 0.5 + index / count;
    const angle = turn * 2 * Math.PI;
    // Direction only (−1…1): the ring's radius is set in all-in-one.css, larger on wider screens.
    return { tile, x: Math.cos(angle).toFixed(4), y: Math.sin(angle).toFixed(4), index };
  });
  return { placed, count };
}

export function AllInOnePage({ page, embedded = false }: { page: PublicAllInOne; embedded?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [shared, setShared] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const payDialog = useRef<HTMLDialogElement>(null);
  const external = { target: '_blank', rel: 'noopener noreferrer' };

  const byKey = new Map<TileKey, Tile>([...page.actions.map((action) => [action.key, { key: action.key, label: action.label, href: action.href, external: action.external }] as const), ...page.social.map((link) => [link.key, { key: link.key, label: link.label, href: link.url, external: true }] as const)]);
  const tiles = RING_ORDER.flatMap((key) => byKey.get(key) ?? []);
  const { placed, count } = ring(tiles);

  async function copyUpi() {
    if (!page.upi) return;
    try {
      await navigator.clipboard.writeText(page.upi.id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // The UPI ID stays on screen to copy by hand.
    }
  }

  async function share() {
    const url = embedded ? page.url : window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: page.hotelName, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setShared(true);
      window.setTimeout(() => setShared(false), 2000);
    } catch {
      // Cancelled by the guest, or the browser refused: nothing to do.
    }
  }

  function openPay() {
    setPayOpen(true);
    payDialog.current?.showModal();
  }
  function closePay() {
    payDialog.current?.close();
  }

  return (
    <div className={`aio-page ${linksFont.className} ${embedded ? 'aio-embedded' : ''}`} style={{ '--aio-accent': page.themeColor } as CSSProperties} data-testid="all-in-one">
      <main className="aio-main">
        {/* The name and tagline are for screen readers and search engines; the page itself shows only the logo, as the reference. */}
        <header className="aio-sr">
          <h1>{page.hotelName}</h1>
          {page.tagline && <p>{page.tagline}</p>}
          {page.place && <p>{page.place}</p>}
        </header>

        <nav className="aio-ring" style={{ '--n': count } as CSSProperties} aria-label={`Contact ${page.hotelName}`}>
          <div className="aio-logo">{page.logoUrl ? <img src={page.logoUrl} alt={`${page.hotelName} logo`} /> : <span aria-hidden="true">{initials(page.hotelName)}</span>}</div>
          <ul>
            {placed.map(({ tile, x, y, index }) => (
              <li key={tile.key} className="aio-spot" style={{ '--x': x, '--y': y, '--i': index } as CSSProperties}>
                <a href={tile.href} className={`aio-tile aio-tile-${tile.key}`} style={{ color: TILES[tile.key].color }} aria-label={tile.label} title={tile.label} {...(tile.external ? external : {})}>
                  {TILES[tile.key].icon}
                  {tile.key === 'review' && (
                    <span aria-hidden="true">
                      Google
                      <br />
                      Review
                    </span>
                  )}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        {page.customLinks.length > 0 && (
          <ul className="aio-links" aria-label="More links">
            {page.customLinks.map((link) => (
              <li key={`${link.label}-${link.url}`}>
                <a href={link.url} className="aio-link" {...external}>
                  <Line name="link" />
                  <span>{link.label}</span>
                </a>
              </li>
            ))}
          </ul>
        )}

        {page.upi && (
          <>
            <button type="button" className="aio-pay-btn" onClick={openPay} aria-label="Pay by UPI" aria-haspopup="dialog">
              <span className="aio-pay-upi">UPI</span>
              <span className="aio-pay-word">Pay</span>
            </button>
            <dialog ref={payDialog} className="aio-pay-dialog" aria-labelledby="aio-pay-title" onClose={() => setPayOpen(false)} onClick={(event) => event.target === event.currentTarget && closePay()}>
              <div className="aio-pay-head">
                <h2 id="aio-pay-title">Scan to pay</h2>
                <button type="button" className="aio-pay-x" onClick={closePay} aria-label="Close pay window">
                  <Line name="close" />
                </button>
              </div>
              <div className="aio-pay-body">
                {payOpen && <QrCode text={page.upi.url} label={`UPI QR code to pay ${page.hotelName}`} size={220} downloadName={`${page.slug}-upi-qr.png`} testId="aio-upi-qr" />}
                <p className="aio-pay-note">Scan with Google Pay, PhonePe, Paytm, or any UPI app.</p>
                <p className="aio-upi">
                  <span data-testid="aio-upi-id">{page.upi.id}</span>
                  <button type="button" className="aio-copy" onClick={() => void copyUpi()} aria-label="Copy UPI ID">
                    <Line name="copy" />
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </p>
              </div>
              <div className="aio-pay-foot">
                <button type="button" className="aio-pay-close" onClick={closePay}>
                  Close
                </button>
                <a href={page.upi.url} className="aio-pay-app">
                  Pay with a UPI app
                </a>
              </div>
            </dialog>
          </>
        )}
      </main>

      <footer className="aio-foot">
        <div className="aio-foot-in">
          <button type="button" className="aio-share" onClick={() => void share()} aria-label="Share">
            <Mark name="share" />
          </button>
          {shared && (
            <span className="aio-toast" role="status">
              Link copied
            </span>
          )}
          {page.contactCardUrl && (
            <a href={page.contactCardUrl} className="aio-contact" download={`${page.slug}.vcf`} aria-label="Add to Contact">
              <span aria-hidden="true">
                Add to
                <br />
                Contact
              </span>
              <span className="aio-contact-plus" aria-hidden="true">
                <Line name="plus" />
              </span>
            </a>
          )}
        </div>
      </footer>
    </div>
  );
}
