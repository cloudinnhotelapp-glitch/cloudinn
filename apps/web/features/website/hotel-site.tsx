// A hotel's public website (owner requests 2026-11-29 "Create Website" and "website look like this", reference
// dreams-residency.in), rendered from a PublicWebsite. The same component shows the live site (<CloudMyHotel address>/<slug>)
// and the builder's preview, so the preview matches what visitors see.
// Layout: cover photo → round logo, name, "Rooms: <places>" → round icons (call, WhatsApp, map) and "Write a review" →
// sticky tabs: one per location (its rooms), Contact, Facilities, Gallery, About Us, Social Media.
/* eslint-disable @next/next/no-img-element -- the hotel's own uploaded photos, served by the API with their own checks */
'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { PublicWebsite, PublicWebsiteRoom } from '@hms/shared';
import { hotelFont } from './site-font';
import './hotel-site.css';

// Small line icons so the public site needs no icon font.
const PATHS = {
  phone: 'M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z',
  chat: 'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z',
  pin: 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z M12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  star: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
  mail: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M22 6l-10 7L2 6',
  globe: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M2 12h20 M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M12 6v6l4 2',
  link: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71 M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
  left: 'M15 18l-6-6 6-6',
  right: 'M9 18l6-6-6-6',
  close: 'M18 6L6 18 M6 6l12 12',
} as const;
type IconName = keyof typeof PATHS;

function Svg({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

// A price as "₹3,000" in the room's currency.
function price(amount: string, currency: string): string {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 0 }).format(Number(amount));
  } catch {
    return `${currency} ${Number(amount).toFixed(0)}`;
  }
}

// "14:00" as "2:00 PM".
function clock(time: string): string {
  const [h, m] = time.split(':').map(Number);
  if (h === undefined || m === undefined || Number.isNaN(h) || Number.isNaN(m)) return time;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

// The first letter of each of the first two words (shown when there is no logo).
function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]!.toUpperCase()).join('') || 'H';
}

// Digits of a phone number for links.
const digits = (value: string) => value.replace(/[^\d]/g, '');

// Props: the website, and whether it is shown inside the builder (no coloured page around it).
export interface HotelSiteProps {
  site: PublicWebsite;
  embedded?: boolean;
}

// Renders the whole website.
export function HotelSite({ site, embedded = false }: HotelSiteProps) {
  const { contact } = site;
  const whatsappDigits = digits(contact.whatsapp);
  const whatsappUrl = whatsappDigits ? `https://wa.me/${whatsappDigits}` : null;
  const phoneUrl = contact.phone ? `tel:+${digits(contact.phone)}` : null;
  const mapsUrl = site.sections.location && contact.mapsUrl ? contact.mapsUrl : null;
  const review = site.social.find((link) => link.key === 'googleReview');
  const otherSocial = site.social.filter((link) => link.key !== 'googleReview');
  const address = [contact.address, [contact.city, contact.country].filter(Boolean).join(', ')].filter(Boolean).join('\n');
  const external = { target: '_blank', rel: 'noopener noreferrer' };

  // The locations with rooms on the website, in the order the rooms were chosen. They are one drop-down at the start of
  // the tab bar, not one tab each (owner request 2026-11-29); choosing one shows its rooms.
  const places = site.sections.rooms ? [...new Set(site.rooms.map((room) => room.locationName))] : [];
  const [placeChoice, setPlaceChoice] = useState<string | null>(null);
  const place = placeChoice !== null && places.includes(placeChoice) ? placeChoice : (places[0] ?? null);
  const tabs: { key: string; label: string }[] = [
    ...(places.length > 0 ? [{ key: 'rooms', label: 'Rooms' }] : []),
    ...(site.sections.contact && (contact.phone || contact.email || contact.whatsapp || (site.sections.location && address)) ? [{ key: 'contact', label: 'Contact' }] : []),
    ...(site.sections.amenities && site.amenities.length > 0 ? [{ key: 'facilities', label: 'Facilities' }] : []),
    ...(site.sections.gallery && site.gallery.length > 0 ? [{ key: 'gallery', label: 'Gallery' }] : []),
    ...(site.sections.about && (site.about.text || site.about.imageUrl) ? [{ key: 'about', label: 'About Us' }] : []),
    ...(otherSocial.length > 0 ? [{ key: 'social', label: 'Social Media' }] : []),
  ];
  // The tabs in the order chosen in the builder (owner request 2026-12-01).
  const order = site.tabOrder ?? [];
  const rank = (key: string) => {
    const index = order.indexOf(key as never);
    return index === -1 ? order.length : index;
  };
  tabs.sort((a, b) => rank(a.key) - rank(b.key));
  const [chosen, setChosen] = useState<string | null>(null);
  const tab = chosen && tabs.some((t) => t.key === chosen) ? chosen : (tabs[0]?.key ?? null);
  const [photo, setPhoto] = useState<number | null>(null);
  const id = (name: string) => `${embedded ? 'preview-' : ''}hs-${name.replace(/[^a-z0-9]+/gi, '-')}`;
  // The active banners in order (owner request 2026-12-01: several banners), or the first gallery photo when there is none.
  const banners = site.banners?.length ? site.banners : site.heroUrl ? [site.heroUrl] : site.gallery.slice(0, 1);
  // Inside the builder the preview sits in CloudMyHotel's own page, which already has the main region.
  const Main = embedded ? 'div' : 'main';

  return (
    <div className={`hs-page ${hotelFont.className} ${embedded ? 'hs-embedded' : ''}`} style={
        {
          '--hs-accent': site.accentColor,
          // Colours picked in the builder (owner request 2026-12-01).
          '--hs-icon': site.colors?.icon,
          '--hs-icon-bg': site.colors?.iconBackground,
          '--hs-title': site.colors?.title,
          '--hs-text': site.colors?.text,
        } as CSSProperties
      } data-testid="hotel-site">
      <Main className="hs-main">
        <Banners images={banners} name={site.hotelName} />
        <section className="hs-profile">
          <div className="hs-profile-inner">
            <div className="hs-logo">{site.logoUrl ? <img src={site.logoUrl} alt={`${site.hotelName} logo`} /> : initials(site.hotelName)}</div>
            <h1 className="hs-name">{site.hotelName}</h1>
            {(places.length > 0 || contact.city) && (
              <h6 className="hs-subtitle">
                Rooms:<span>{places.filter(Boolean).join(', ') || contact.city}</span>
              </h6>
            )}
            {site.tagline && <p className="hs-tagline">{site.tagline}</p>}
            <ul className="hs-icons">
              {phoneUrl && (
                <li>
                  <a href={phoneUrl} className="hs-icon-btn" aria-label="Call" title="Call">
                    <Svg name="phone" />
                  </a>
                </li>
              )}
              {whatsappUrl && (
                <li>
                  <a href={whatsappUrl} className="hs-icon-btn" aria-label="WhatsApp" title="WhatsApp" {...external}>
                    <Svg name="chat" />
                  </a>
                </li>
              )}
              {mapsUrl && (
                <li>
                  <a href={mapsUrl} className="hs-icon-btn" aria-label="Location" title="Location" {...external}>
                    <Svg name="pin" />
                  </a>
                </li>
              )}
              {contact.email && (
                <li>
                  <a href={`mailto:${contact.email}`} className="hs-icon-btn" aria-label="Email" title="Email">
                    <Svg name="mail" />
                  </a>
                </li>
              )}
              {review && (
                <li>
                  <a href={review.url} className="hs-icon-btn hs-review" {...external}>
                    <Svg name="star" />
                    <span>Write a review</span>
                  </a>
                </li>
              )}
            </ul>
          </div>
        </section>

        {tabs.length > 0 && (
          <div className="hs-tabbar">
            <div className="hs-tabs">
              {place !== null && (
                <label className="hs-place" data-active={tab === 'rooms'}>
                  <Svg name="pin" />
                  <select
                    id={id('tab-rooms')}
                    aria-label="Location"
                    value={place}
                    onClick={() => setChosen('rooms')}
                    onChange={(e) => {
                      setPlaceChoice(e.target.value);
                      setChosen('rooms');
                    }}
                  >
                    {places.map((name) => (
                      <option key={name} value={name}>
                        {name || 'Rooms'}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="hs-tablist" role="tablist" aria-label="Sections">
                {tabs
                  .filter((t) => t.key !== 'rooms')
                  .map((t) => (
                    <button key={t.key} type="button" role="tab" id={id(`tab-${t.key}`)} aria-selected={tab === t.key} aria-controls={id(`panel-${t.key}`)} className="hs-tab" onClick={() => setChosen(t.key)}>
                      {t.label}
                    </button>
                  ))}
              </div>
            </div>
          </div>
        )}

        <div className="hs-content">
          {tab === 'rooms' && place !== null && (
            <Panel id={id('panel-rooms')} labelledBy={id('tab-rooms')} title={place ? `Rooms : ${place}` : 'Rooms'}>
              {site.rooms
                .filter((room) => room.locationName === place)
                .map((room, index) => (
                  <RoomCard key={`${room.name}-${index}`} room={room} site={site} phoneUrl={phoneUrl} mapsUrl={mapsUrl} />
                ))}
            </Panel>
          )}

          {tab === 'contact' && (
            <Panel id={id('panel-contact')} labelledBy={id('tab-contact')} title="Contact Details">
              <ul className="hs-rows">
                {contact.phone && <Row icon="phone" label="Mobile" value={contact.phone} href={phoneUrl!} />}
                {contact.email && <Row icon="mail" label="Email" value={contact.email} href={`mailto:${contact.email}`} />}
                <Row icon="globe" label="Website" value={site.url.replace(/^https?:\/\//, '')} href={site.url} />
                {contact.whatsapp && <Row icon="chat" label="WhatsApp" value={contact.whatsapp} href={whatsappUrl ?? undefined} external />}
                {site.sections.location && address && <Row icon="pin" label="Address" value={`${site.hotelName}\n${address}`} href={mapsUrl ?? undefined} external />}
                {site.rooms[0] && <Row icon="clock" label="Hours" value={`Check-in ${clock(site.rooms[0].checkInTime)} · Check-out ${clock(site.rooms[0].checkOutTime)}`} />}
              </ul>
            </Panel>
          )}

          {tab === 'facilities' && (
            <Panel id={id('panel-facilities')} labelledBy={id('tab-facilities')} title="Our Facilities" plain>
              <ul className="hs-facilities">
                {site.amenities.map((amenity) => (
                  <li key={amenity.label} className="hs-facility">
                    <span aria-hidden="true">{amenity.icon}</span>
                    <span>{amenity.label}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {tab === 'gallery' && (
            <Panel id={id('panel-gallery')} labelledBy={id('tab-gallery')} title="Gallery" plain>
              <div className="hs-gallery">
                {site.gallery.map((url, index) => (
                  <button key={url} type="button" className="hs-gallery-tile" onClick={() => setPhoto(index)} aria-label={`Open photo ${index + 1} of ${site.gallery.length}`}>
                    <img src={url} alt={`${site.hotelName} photo ${index + 1}`} loading="lazy" />
                  </button>
                ))}
              </div>
            </Panel>
          )}

          {tab === 'about' && (
            <Panel id={id('panel-about')} labelledBy={id('tab-about')} title={site.about.title === 'About Our Hotel' ? 'About Us' : site.about.title}>
              {site.about.imageUrl && <img src={site.about.imageUrl} alt="" className="hs-about-image" />}
              {site.about.text && <p className="hs-text">{site.about.text}</p>}
              {site.description && site.description !== site.about.text && <p className="hs-text" style={{ marginTop: 12 }}>{site.description}</p>}
            </Panel>
          )}

          {tab === 'social' && (
            <Panel id={id('panel-social')} labelledBy={id('tab-social')} title="Social Media">
              <ul className="hs-rows">
                {otherSocial.map((link) => (
                  <Row key={link.key} icon="link" label={link.label} value={link.url.replace(/^https:\/\/(www\.)?/, '')} href={link.url} external />
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </Main>
      {photo !== null && <Lightbox photos={site.gallery} index={photo} onIndex={setPhoto} name={site.hotelName} />}
    </div>
  );
}

// A room's photos (owner request 2026-12-01: several per room): one at a time, with previous / next and a dot for each.
function RoomPhotos({ name, images }: { name: string; images: string[] }) {
  const [index, setIndex] = useState(0);
  if (images.length === 0) return null;
  const shown = Math.min(index, images.length - 1);
  const go = (by: number) => setIndex((shown + by + images.length) % images.length);
  return (
    <div className="hs-room-photos" role={images.length > 1 ? 'group' : undefined} aria-label={images.length > 1 ? `Photos of ${name}` : undefined}>
      <img src={images[shown]} alt={images.length > 1 ? `${name}, photo ${shown + 1} of ${images.length}` : name} className="hs-room-image" />
      {images.length > 1 && (
        <>
          <button type="button" className="hs-room-nav hs-room-prev" aria-label={`Previous photo of ${name}`} onClick={() => go(-1)}>
            ‹
          </button>
          <button type="button" className="hs-room-nav hs-room-next" aria-label={`Next photo of ${name}`} onClick={() => go(1)}>
            ›
          </button>
          <div className="hs-room-dots">
            {images.map((image, i) => (
              <button key={image} type="button" className="hs-banner-dot" aria-label={`Show photo ${i + 1} of ${images.length}`} aria-current={i === shown ? 'true' : undefined} onClick={() => setIndex(i)} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// One room: its photo, name, place, facts with dashed lines between them, the price per night, and a bar with a green
// WhatsApp "Book Now" (naming the room), a call icon, and a map icon.
function RoomCard({ room, site, phoneUrl, mapsUrl }: { room: PublicWebsiteRoom; site: PublicWebsite; phoneUrl: string | null; mapsUrl: string | null }) {
  const whatsapp = digits(site.contact.whatsapp);
  const text = encodeURIComponent(`Hello ${site.hotelName}, I would like to book the ${room.name}.`);
  const bookUrl = whatsapp ? `https://wa.me/${whatsapp}?text=${text}` : site.bookUrl;
  const facilities = site.amenities.slice(0, 4).map((amenity) => amenity.label);
  return (
    <article className="hs-room" aria-label={room.name}>
      <RoomPhotos name={room.name} images={room.images?.length ? room.images : room.imageUrl ? [room.imageUrl] : []} />
      <div className="hs-room-details">
        <div className="hs-room-left">
          <h3>{room.name}</h3>
          {room.description && <h6>{room.description}</h6>}
          <h5>
            {room.capacity} {room.capacity === 1 ? 'Person' : 'Persons'} Allowed
          </h5>
          {facilities.length > 0 && (
            <h5>
              {facilities.map((label, i) => (
                <span key={label}>
                  {i > 0 && <span className="hs-divider">|</span>}
                  {label}
                </span>
              ))}
            </h5>
          )}
          <h5>
            Check-in: {clock(room.checkInTime)} <span className="hs-divider">|</span> Check-out: {clock(room.checkOutTime)}
          </h5>
        </div>
        <div className="hs-room-right">
          <span className="hs-price">{price(room.rate, room.currencyCode)}</span>
          <span className="hs-per-night">/night</span>
        </div>
      </div>
      <ul className="hs-room-bar">
        <li>
          <a href={bookUrl} className="hs-book" {...(bookUrl.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
            <Svg name="chat" />
            {site.ctaLabel}
          </a>
        </li>
        {phoneUrl && (
          <li>
            <a href={phoneUrl} className="hs-bar-icon" aria-label={`Call about ${room.name}`}>
              <Svg name="phone" />
            </a>
          </li>
        )}
        {mapsUrl && (
          <li>
            <a href={mapsUrl} className="hs-bar-icon" aria-label="Location on the map" target="_blank" rel="noopener noreferrer">
              <Svg name="pin" />
            </a>
          </li>
        )}
      </ul>
    </article>
  );
}

// The content of the chosen tab: a card with a soft glow (or plain, as the reference shows facilities and the gallery).
function Panel({ id, labelledBy, title, plain = false, children }: { id: string; labelledBy: string; title: string; plain?: boolean; children: ReactNode }) {
  return (
    <section id={id} role="tabpanel" aria-labelledby={labelledBy} className={plain ? 'hs-plain' : 'hs-card'}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

// One contact row: a small grey label and the value on the left, a round icon on the right.
function Row({ icon, label, value, href, external = false }: { icon: IconName; label: string; value: string; href?: string; external?: boolean }) {
  const inner = (
    <>
      <span>
        <span className="hs-row-label">{label}</span>
        <span className="hs-row-value">{value}</span>
      </span>
      <span className="hs-row-icon">
        <Svg name={icon} />
      </span>
    </>
  );
  return (
    <li>
      {href ? (
        <a href={href} className="hs-row" {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
          {inner}
        </a>
      ) : (
        <div className="hs-row">{inner}</div>
      )}
    </li>
  );
}

// Full-screen photo viewer with previous/next, the arrow keys, and Escape to close.
function Lightbox({ photos, index, onIndex, name }: { photos: string[]; index: number; onIndex: (index: number | null) => void; name: string }) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onIndex(null);
      if (event.key === 'ArrowRight') onIndex((index + 1) % photos.length);
      if (event.key === 'ArrowLeft') onIndex((index - 1 + photos.length) % photos.length);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, onIndex, photos.length]);
  return (
    <div className="hs-lightbox" role="dialog" aria-modal="true" aria-label="Photo viewer">
      <div className="hs-lightbox-bar">
        <span>
          {index + 1} / {photos.length}
        </span>
        <button type="button" onClick={() => onIndex(null)} aria-label="Close photo">
          <span className="hs-svg">
            <Svg name="close" />
          </span>
        </button>
      </div>
      <img src={photos[index]} alt={`${name} photo ${index + 1}`} />
      {photos.length > 1 && (
        <>
          <button type="button" className="hs-lightbox-nav hs-lightbox-prev" onClick={() => onIndex((index - 1 + photos.length) % photos.length)} aria-label="Previous photo">
            <span className="hs-svg">
              <Svg name="left" />
            </span>
          </button>
          <button type="button" className="hs-lightbox-nav hs-lightbox-next" onClick={() => onIndex((index + 1) % photos.length)} aria-label="Next photo">
            <span className="hs-svg">
              <Svg name="right" />
            </span>
          </button>
        </>
      )}
    </div>
  );
}

// The homepage banners (owner requests 2026-12-01): one photo, or several that slide in from the right one after another
// every 3 seconds and loop round to the first (like the reference builder's auto slider), with a dot for each, swipe on
// phones, and a pause while the pointer is over them. Visitors who ask for reduced motion get no automatic sliding.
function Banners({ images, name }: { images: string[]; name: string }) {
  const count = images.length;
  // Position on the track: 0…count-1 are the banners; count is a copy of the first, so the last slides on to the first.
  const [position, setPosition] = useState(0);
  const [animate, setAnimate] = useState(true);
  const [paused, setPaused] = useState(false);
  const swipeStart = useRef<number | null>(null);
  const current = count > 0 ? position % count : 0;

  useEffect(() => {
    if (count < 2 || paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      setAnimate(true);
      setPosition((value) => value + 1);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [count, paused]);

  // After sliding onto the copy of the first banner, jump back to the real first one without animation.
  function onSlid() {
    if (position >= count) {
      setAnimate(false);
      setPosition(0);
    }
  }
  // Turns animation back on once the jump has been drawn.
  useEffect(() => {
    if (animate) return;
    const frame = window.requestAnimationFrame(() => setAnimate(true));
    return () => window.cancelAnimationFrame(frame);
  }, [animate]);

  function go(index: number) {
    setAnimate(true);
    setPosition(((index % count) + count) % count);
  }

  if (count === 0) return <div className="hs-banner-blank" />;
  if (count === 1) return <img src={images[0]} alt={name} className="hs-banner" />;
  return (
    <div
      className="hs-banners"
      role="region"
      aria-roledescription="carousel"
      aria-label="Banners"
      onPointerEnter={(e) => e.pointerType === 'mouse' && setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onTouchStart={(e) => {
        swipeStart.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        const from = swipeStart.current;
        const to = e.changedTouches[0]?.clientX;
        swipeStart.current = null;
        if (from === null || to === undefined || Math.abs(to - from) < 40) return;
        go(current + (to < from ? 1 : -1));
      }}
    >
      <div className="hs-banner-track" style={{ transform: `translateX(-${position * 100}%)`, transition: animate ? undefined : 'none' }} onTransitionEnd={onSlid}>
        {[...images, images[0]!].map((src, i) => (
          <img key={`${src}-${i}`} src={src} alt={i === current && i < count ? name : ''} aria-hidden={i !== current || i >= count} className="hs-banner hs-banner-slide" draggable={false} />
        ))}
      </div>
      <div className="hs-banner-dots">
        {images.map((src, i) => (
          <button key={src} type="button" className="hs-banner-dot" aria-label={`Show banner ${i + 1} of ${count}`} aria-current={i === current} onClick={() => go(i)} />
        ))}
      </div>
    </div>
  );
}
