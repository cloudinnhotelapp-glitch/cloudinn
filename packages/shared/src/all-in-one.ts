// All-in-One QR page (owner requests 2026-12-10: "all in one Qr (all.bloomaxresidency.com) like our website creation —
// Website: abc.cloudinn.com, All-in-One: abc.cloudinn.com/go", then "create this page like we did on create website
// adding links and preview after publishing link generate"). A business builds one phone-sized page with every way to
// reach it: call, WhatsApp, directions, Google review, website, email, social pages, its own extra links, UPI payment
// with a QR code, and "Save contact". Like Create Website it is edited as a draft with a live preview; publishing makes
// it public at <CloudMyHotel address>/<address>/go, and the builder then gives the link and its QR code to print.
import type { WebsiteStatus } from './website.js';

/** Most extra links one page can have. */
export const ALL_IN_ONE_CUSTOM_LINKS_MAX = 8;
/** The page colour until the business picks one. */
export const ALL_IN_ONE_DEFAULT_COLOR = '#2d7d62';
/** A UPI ID: name@bank (the forms banks and UPI apps use). */
export const UPI_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,255}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;

// The social pages, in the order the page shows them.
export const ALL_IN_ONE_SOCIAL_KEYS = ['instagram', 'facebook', 'youtube', 'x', 'tripadvisor'] as const;
export type AllInOneSocialKey = (typeof ALL_IN_ONE_SOCIAL_KEYS)[number];
export const ALL_IN_ONE_SOCIAL_LABELS: Record<AllInOneSocialKey, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  youtube: 'YouTube',
  x: 'X (Twitter)',
  tripadvisor: 'Tripadvisor',
};

/** An extra link of the business's own (a menu, an offer, a booking site…). */
export interface AllInOneCustomLink {
  label: string;
  /** A full https link. */
  url: string;
}

// Everything the business edits. Empty text is "" (the page leaves that button out).
export interface AllInOneContent {
  hotelName: string;
  tagline: string;
  address: string;
  city: string;
  /** An uploaded logo, or null for the name's initials. */
  logoFileId: string | null;
  /** "#rrggbb". */
  themeColor: string;
  phone: string;
  whatsapp: string;
  email: string;
  /** Google Maps link for Directions (without one, Directions searches the address). */
  mapsUrl: string;
  googleReview: string;
  websiteUrl: string;
  social: Record<AllInOneSocialKey, string>;
  customLinks: AllInOneCustomLink[];
  /** UPI ID for payments, or "". */
  upiId: string;
  /** Show "Save contact" (the business as a contact card). */
  saveContact: boolean;
}

// The quick buttons, in the order the page shows them.
export const ALL_IN_ONE_ACTION_KEYS = ['call', 'whatsapp', 'directions', 'review', 'website', 'email'] as const;
export type AllInOneActionKey = (typeof ALL_IN_ONE_ACTION_KEYS)[number];

// The page, ready to render (GET /public/all-in-one/:slug, and the builder's preview).
export interface PublicAllInOne {
  slug: string;
  url: string;
  hotelName: string;
  tagline: string;
  /** "City" or "Address, City" (empty when neither is set). */
  place: string;
  logoUrl: string | null;
  themeColor: string;
  actions: { key: AllInOneActionKey; label: string; href: string; external: boolean }[];
  social: { key: AllInOneSocialKey; label: string; url: string }[];
  customLinks: AllInOneCustomLink[];
  upi: { id: string; url: string } | null;
  /** The contact card to download, or null when "Save contact" is off. */
  contactCardUrl: string | null;
}

// The builder's view of the business's page (GET /all-in-one).
export interface AllInOneView {
  /** False until the first save: the content shown is then filled in from the business's CloudMyHotel details and website. */
  exists: boolean;
  slug: string;
  /** The page's public address (<CloudMyHotel address>/<slug>/go). */
  url: string;
  status: WebsiteStatus;
  publishedAt: string | null;
  updatedAt: string | null;
  /** True when the draft differs from the published page. */
  hasUnpublishedChanges: boolean;
  content: AllInOneContent;
  /** Uploaded images (the logo), for the builder. */
  files: { id: string; url: string; name: string | null }[];
}

// The page's public address.
export function allInOneUrl(slug: string, baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/${slug}/go`;
}

// The UPI payment link a UPI app opens (and the payment QR code holds): pay this UPI ID, shown to the guest as the business.
export function upiPayUrl(upiId: string, payeeName: string): string {
  const params = new URLSearchParams({ pa: upiId, pn: payeeName.slice(0, 50) || upiId, cu: 'INR' });
  return `upi://pay?${params.toString().replace(/\+/g, '%20')}`;
}

const digits = (value: string) => value.replace(/[^\d]/g, '');

// Turns the content into the page: only the buttons with something behind them, in a fixed order.
export function resolveAllInOne(content: AllInOneContent, context: { slug: string; url: string; fileUrl: (fileId: string) => string; contactCardUrl: string }): PublicAllInOne {
  const phone = digits(content.phone);
  const whatsapp = digits(content.whatsapp);
  const place = [content.address, content.city].map((part) => part.trim()).filter(Boolean).join(', ');
  const directions = content.mapsUrl || (place ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${content.hotelName}, ${place}`)}` : '');
  const greeting = encodeURIComponent(`Hello ${content.hotelName}, `);
  const actions: PublicAllInOne['actions'] = [
    ...(phone ? [{ key: 'call' as const, label: 'Call', href: `tel:+${phone}`, external: false }] : []),
    ...(whatsapp ? [{ key: 'whatsapp' as const, label: 'WhatsApp', href: `https://wa.me/${whatsapp}?text=${greeting}`, external: true }] : []),
    ...(directions ? [{ key: 'directions' as const, label: 'Directions', href: directions, external: true }] : []),
    ...(content.googleReview ? [{ key: 'review' as const, label: 'Google Review', href: content.googleReview, external: true }] : []),
    ...(content.websiteUrl ? [{ key: 'website' as const, label: 'Website', href: content.websiteUrl, external: true }] : []),
    ...(content.email ? [{ key: 'email' as const, label: 'Email', href: `mailto:${content.email}`, external: false }] : []),
  ];
  return {
    slug: context.slug,
    url: context.url,
    hotelName: content.hotelName,
    tagline: content.tagline,
    place: content.city.trim() || place,
    logoUrl: content.logoFileId ? context.fileUrl(content.logoFileId) : null,
    themeColor: content.themeColor || ALL_IN_ONE_DEFAULT_COLOR,
    actions,
    social: ALL_IN_ONE_SOCIAL_KEYS.filter((key) => content.social[key]).map((key) => ({ key, label: ALL_IN_ONE_SOCIAL_LABELS[key], url: content.social[key] })),
    customLinks: content.customLinks.filter((link) => link.label && link.url),
    upi: content.upiId ? { id: content.upiId, url: upiPayUrl(content.upiId, content.hotelName) } : null,
    contactCardUrl: content.saveContact ? context.contactCardUrl : null,
  };
}

// The business as a contact card (vCard 3.0) for "Save contact": name, phones, email, address, and its link.
// The hotel website's "Add to Contact" uses it too.
export function allInOneVCard(content: Pick<AllInOneContent, 'hotelName' | 'phone' | 'whatsapp' | 'email' | 'address' | 'city'> & { websiteUrl?: string }, pageUrl: string): string {
  const escape = (value: string) => value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const phone = (value: string) => (digits(value) ? `+${digits(value)}` : '');
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${escape(content.hotelName)}`, `ORG:${escape(content.hotelName)}`];
  if (phone(content.phone)) lines.push(`TEL;TYPE=WORK,VOICE:${phone(content.phone)}`);
  if (phone(content.whatsapp) && phone(content.whatsapp) !== phone(content.phone)) lines.push(`TEL;TYPE=CELL:${phone(content.whatsapp)}`);
  if (content.email) lines.push(`EMAIL;TYPE=WORK:${escape(content.email)}`);
  if (content.address || content.city) lines.push(`ADR;TYPE=WORK:;;${escape(content.address)};${escape(content.city)};;;`);
  lines.push(`URL:${content.websiteUrl || pageUrl}`, 'END:VCARD');
  return `${lines.join('\r\n')}\r\n`;
}
