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
import { Mark } from './site-marks';
import './all-in-one.css';

// Line icons (24×24, stroked).
const LINE = {
  globe: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M2 12h20 M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z',
  link: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71 M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
  copy: 'M9 9h11v11H9z M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
  plus: 'M12 5v14 M5 12h14',
  close: 'M18 6 6 18 M6 6l12 12',
} as const;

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
