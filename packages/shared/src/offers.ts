// Guest offers sent one by one on WhatsApp (owner request 2026-12-07: "for business users add offer image title
// description and send on guest whatsapp one by one without api show tracking list like count sent unsent"). Staff add an
// offer (image, title, description) and open WhatsApp's "click to chat" for each guest who agreed to receive offers;
// CloudMyHotel sends nothing itself and only records that WhatsApp was opened. The message links to the offer's public page,
// whose preview in WhatsApp shows the image (a click-to-chat message cannot carry a picture itself).

/** Largest offer image (JPG or PNG). */
export const OFFER_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const OFFER_TITLE_MAX = 120;
/**
 * Largest link-preview copy of an offer image (owner request 2026-12-07: the link preview carries the picture in
 * WhatsApp). The browser makes it (JPG, about 1000 px wide); WhatsApp skips previews of large pictures.
 */
export const OFFER_PREVIEW_MAX_BYTES = 600 * 1024;
export const OFFER_DESCRIPTION_MAX = 1000;

/** The address of an offer's public page on the web app. */
export function offerPath(token: string): string {
  return `/offer/${token}`;
}

/** An offer with its tracking numbers. */
export interface GuestOfferSummary {
  id: string;
  title: string;
  description: string | null;
  /** The public page's address (relative, for example /offer/<token>). */
  link: string;
  fileName: string;
  createdBy: { id: string; name: string };
  createdAt: string;
  counts: GuestOfferCounts;
}

/**
 * Guests who agreed to offers and have a usable WhatsApp number (one per number): how many were sent the offer and how
 * many not yet; guests who agreed but have no usable number are counted apart.
 */
export interface GuestOfferCounts {
  total: number;
  sent: number;
  unsent: number;
  noNumber: number;
}

export const OFFER_RECIPIENT_FILTERS = ['ALL', 'UNSENT', 'SENT'] as const;
export type OfferRecipientFilter = (typeof OFFER_RECIPIENT_FILTERS)[number];

/** One guest in an offer's tracking list. */
export interface OfferRecipientRow {
  guestId: string;
  fullName: string;
  /** International number as digits (with the country code). */
  phone: string;
  sent: boolean;
  firstSentAt: string | null;
  lastSentAt: string | null;
  sentCount: number;
  lastSentByName: string | null;
}

export interface OfferRecipientList {
  offer: GuestOfferSummary;
  items: OfferRecipientRow[];
  total: number;
  page: number;
  pageSize: number;
  /** The business has WhatsApp Business set up, so the offer (with its picture) is sent straight to the guest. */
  whatsappDirect: boolean;
}

/** The guests an offer can be sent to, before it is saved (the Add offer page's guest list, owner request 2026-12-07). */
export interface OfferAudienceList {
  items: { guestId: string; fullName: string; phone: string }[];
  total: number;
  page: number;
  pageSize: number;
  /** Guests who agreed but have no usable number (not listed). */
  noNumber: number;
  /** The business has WhatsApp Business set up, so the offer (with its picture) is sent straight to the guest. */
  whatsappDirect: boolean;
}

/** An offer as the guest sees it on its public page. */
export interface PublicOffer {
  title: string;
  description: string | null;
  hotelName: string;
  /** The image (relative address on the API). */
  imageUrl: string;
  /** The small copy for WhatsApp's link preview (the image itself when there is none). */
  previewUrl: string;
}

/**
 * The WhatsApp message for one guest: a greeting, the title in bold, the description, the public page's link (WhatsApp
 * shows its image as a preview), and the hotel's name.
 */
export function offerMessage(input: { guestName: string; title: string; description: string | null; url: string; hotelName: string }): string {
  const first = input.guestName.trim().split(/\s+/)[0] || input.guestName.trim();
  const lines = [`Hello ${first},`, '', `*${input.title}*`];
  if (input.description) lines.push(input.description);
  lines.push('', `View the offer: ${input.url}`, '', input.hotelName);
  return lines.join('\n');
}
