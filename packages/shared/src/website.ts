// Hotel website builder (owner request 2026-11-29 "Create Website"): the content a business Admin edits, the public site
// it becomes, and the rules shared by the API (validation, public rendering) and the web app (live preview).
// One website per business. The Admin edits a draft; "Publish" copies the draft to the published copy the public sees,
// so later edits stay private until they are published again.

// Largest image the builder accepts (logo, cover, about photo, gallery).
export const WEBSITE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
// Most gallery photos a website shows.
export const WEBSITE_GALLERY_MAX = 24;

// Website status: a draft is visible only to the business; a published website is public.
export const WEBSITE_STATUSES = ['DRAFT', 'PUBLISHED'] as const;
export type WebsiteStatus = (typeof WEBSITE_STATUSES)[number];

// Kinds of uploaded website images.
export const WEBSITE_FILE_KINDS = ['LOGO', 'HERO', 'ABOUT', 'GALLERY'] as const;
export type WebsiteFileKind = (typeof WEBSITE_FILE_KINDS)[number];

// Amenities the Admin can tick, with a simple emoji icon (the reference design uses emoji icons for choices).
export const WEBSITE_AMENITIES = [
  { key: 'WIFI', label: 'Free Wi-Fi', icon: '📶' },
  { key: 'PARKING', label: 'Free parking', icon: '🅿️' },
  { key: 'AC', label: 'Air conditioning', icon: '❄️' },
  { key: 'RESTAURANT', label: 'Restaurant', icon: '🍽️' },
  { key: 'ROOM_SERVICE', label: 'Room service', icon: '🛎️' },
  { key: 'FRONT_DESK_24H', label: '24-hour front desk', icon: '🕒' },
  { key: 'POOL', label: 'Swimming pool', icon: '🏊' },
  { key: 'GYM', label: 'Fitness centre', icon: '🏋️' },
  { key: 'SPA', label: 'Spa', icon: '💆' },
  { key: 'LAUNDRY', label: 'Laundry', icon: '🧺' },
  { key: 'AIRPORT_TRANSFER', label: 'Airport transfer', icon: '✈️' },
  { key: 'CONFERENCE_HALL', label: 'Conference hall', icon: '🎤' },
  { key: 'POWER_BACKUP', label: 'Power backup', icon: '🔋' },
  { key: 'CCTV', label: 'CCTV security', icon: '📹' },
  { key: 'TV', label: 'TV in rooms', icon: '📺' },
  { key: 'FAMILY', label: 'Family rooms', icon: '👨‍👩‍👧' },
] as const;
export type WebsiteAmenityKey = (typeof WEBSITE_AMENITIES)[number]['key'];
export const WEBSITE_AMENITY_KEYS = WEBSITE_AMENITIES.map((amenity) => amenity.key) as WebsiteAmenityKey[];

// Accent colours the Admin can choose (fixed presets, so no free CSS reaches the public page). "Blue" is the reference
// design's brand blue.
export const WEBSITE_ACCENTS = {
  // The default colour. Its key is stored with every website, so it kept its name when the default changed from the first
  // reference's brown to the teal of bloomaxresidency.com (owner request 2026-12-21). A picked theme colour wins over it.
  BROWN: { label: 'Default', color: '#2c9390' },
  BLUE: { label: 'Blue', color: '#2f5bea' },
  TEAL: { label: 'Teal', color: '#00998a' },
  RED: { label: 'Red', color: '#dc3b2f' },
  PURPLE: { label: 'Purple', color: '#6d3fd1' },
  GREEN: { label: 'Green', color: '#16883f' },
  GOLD: { label: 'Gold', color: '#b7791f' },
} as const;
export type WebsiteAccent = keyof typeof WEBSITE_ACCENTS;
export const WEBSITE_ACCENT_KEYS = Object.keys(WEBSITE_ACCENTS) as WebsiteAccent[];

// Website colours the Admin picks (owner request 2026-12-01, reference "Theme & Section Order"): each a "#rrggbb" colour,
// checked by the server, so only plain colour values reach the public page.
export const WEBSITE_COLOR_KEYS = ['theme', 'icon', 'iconBackground', 'title', 'text'] as const;
export type WebsiteColorKey = (typeof WEBSITE_COLOR_KEYS)[number];
export const WEBSITE_COLOR_LABELS: Record<WebsiteColorKey, string> = {
  theme: 'Theme colour',
  icon: 'Icon colour',
  iconBackground: 'Icon background colour',
  title: 'Title colour',
  text: 'Text colour',
};
export const WEBSITE_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

// The colours a website uses: the ones picked, else the defaults (the theme colour is the chosen accent; icons sit on the
// theme colour).
export function websiteColors(content: Pick<WebsiteContent, 'accent' | 'colors'>): Record<WebsiteColorKey, string> {
  const picked = content.colors ?? {};
  const ok = (value: string | undefined) => (value && WEBSITE_COLOR_PATTERN.test(value) ? value.toLowerCase() : undefined);
  const theme = ok(picked.theme) ?? WEBSITE_ACCENTS[content.accent]?.color ?? WEBSITE_ACCENTS.BLUE.color;
  return {
    theme,
    icon: ok(picked.icon) ?? '#ffffff',
    iconBackground: ok(picked.iconBackground) ?? theme,
    title: ok(picked.title) ?? '#f7941d',
    text: ok(picked.text) ?? '#333333',
  };
}

// The website's tabs, in their default order; the Admin can change the order (owner request 2026-12-01).
export const WEBSITE_TABS = ['rooms', 'contact', 'facilities', 'gallery', 'about', 'social'] as const;
export type WebsiteTab = (typeof WEBSITE_TABS)[number];
export const WEBSITE_TAB_LABELS: Record<WebsiteTab, string> = {
  rooms: 'Rooms',
  contact: 'Contact',
  facilities: 'Facilities',
  gallery: 'Gallery',
  about: 'About Us',
  social: 'Social Media',
};

// The tab order of a content: the chosen order (each tab once), then any tab it leaves out, in the default order.
export function websiteTabOrder(content: Pick<WebsiteContent, 'tabOrder'>): WebsiteTab[] {
  const chosen = [...new Set((content.tabOrder ?? []).filter((tab): tab is WebsiteTab => (WEBSITE_TABS as readonly string[]).includes(tab)))];
  return [...chosen, ...WEBSITE_TABS.filter((tab) => !chosen.includes(tab))];
}

// Sections that can be shown or hidden on the public website.
export const WEBSITE_SECTIONS = ['about', 'rooms', 'amenities', 'gallery', 'location', 'contact'] as const;
export type WebsiteSection = (typeof WEBSITE_SECTIONS)[number];
export const WEBSITE_SECTION_LABELS: Record<WebsiteSection, string> = {
  about: 'About',
  rooms: 'Rooms',
  amenities: 'Amenities',
  gallery: 'Gallery',
  location: 'Location',
  contact: 'Contact',
};

// Social links (each an https address, or empty).
export const WEBSITE_SOCIAL_KEYS = ['facebook', 'instagram', 'youtube', 'x', 'tripadvisor', 'googleReview'] as const;
export type WebsiteSocialKey = (typeof WEBSITE_SOCIAL_KEYS)[number];
export const WEBSITE_SOCIAL_LABELS: Record<WebsiteSocialKey, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  youtube: 'YouTube',
  x: 'X (Twitter)',
  tripadvisor: 'Tripadvisor',
  googleReview: 'Google review',
};

// Everything the Admin edits. File fields hold the id of an image uploaded to this website; empty text is "".
export interface WebsiteContent {
  // Hotel information
  hotelName: string;
  tagline: string;
  description: string;
  phone: string;
  email: string;
  whatsapp: string;
  address: string;
  city: string;
  country: string;
  mapsUrl: string;
  // Branding
  logoFileId: string | null;
  accent: WebsiteAccent;
  /** Colours picked in "Theme & Section Order" (owner request 2026-12-01); a colour left out uses its default. */
  colors?: Partial<Record<WebsiteColorKey, string>>;
  /** The order of the website's tabs (owner request 2026-12-01); missing: the default order. */
  tabOrder?: WebsiteTab[];
  // Homepage (hero)
  /** The first active banner (kept for content saved before banners; owner request 2026-12-01). */
  heroFileId: string | null;
  /** Homepage banners, in order (owner request 2026-12-01: several banners). Missing in content saved before then, when
   *  the single cover photo (heroFileId) is the only banner. */
  bannerFileIds?: string[];
  /** Banners kept but not shown ("Active" unticked). */
  hiddenBannerFileIds?: string[];
  /** Text of the WhatsApp button; "" means "Book on WhatsApp". */
  ctaLabel: string;
  /** "Book from Website" on each room (owner request 2026-12-21); missing means shown. It also needs the business's
   *  "Book from Website" feature. */
  onlineBooking?: boolean;
  sections: Record<WebsiteSection, boolean>;
  // About
  aboutTitle: string;
  aboutText: string;
  aboutFileId: string | null;
  // Rooms: CloudMyHotel room types shown on the website, in this order, each with an optional photo.
  roomTypeIds: string[];
  roomPhotos: WebsiteRoomPhoto[];
  /** Per room type: its photos, and details changed for the website only (owner request 2026-12-01). Missing for websites
   *  saved before then (roomPhotos then gives one photo per room). */
  roomDetails?: WebsiteRoomDetails[];
  /** Room numbers on each room card (owner request 2026-12-21); missing means shown. */
  showRoomNumbers?: boolean;
  // Amenities
  amenities: WebsiteAmenityKey[];
  customAmenities: string[];
  // Gallery
  galleryFileIds: string[];
  /** Gallery photos kept but not shown on the website ("Active" unticked; owner request 2026-12-01). Missing in content
   *  saved before then, which means all are shown. */
  hiddenGalleryFileIds?: string[];
  // Social media
  social: Record<WebsiteSocialKey, string>;
  // SEO
  seoTitle: string;
  seoDescription: string;
}

// A photo for one room type on the website.
export interface WebsiteRoomPhoto {
  roomTypeId: string;
  fileId: string;
}

// A room type's photos and website-only details (owner request 2026-12-01 "multi image upload for rooms and room details
// edit option for only website"). Empty text or null keeps the CloudMyHotel value; CloudMyHotel's own room types never change.
export interface WebsiteRoomDetails {
  roomTypeId: string;
  /** Photos in order (the first is the room's main photo). */
  fileIds: string[];
  name: string;
  description: string;
  /** Rate shown per night, "3500.00", or "" for the room type's standard rate. */
  rate: string;
  /** Guests shown, or null for the room type's capacity. */
  capacity: number | null;
  /** The earlier price, shown crossed out beside the rate while it is higher (owner request 2026-12-21); missing for none. */
  oldRate?: string;
}

// Most photos one room can have.
export const WEBSITE_ROOM_PHOTOS_MAX = 10;

// A room type's website details: the saved ones, or for an older website its single photo.
export function websiteRoomDetails(content: Pick<WebsiteContent, 'roomDetails' | 'roomPhotos'>, roomTypeId: string): WebsiteRoomDetails {
  const saved = (content.roomDetails ?? []).find((details) => details.roomTypeId === roomTypeId);
  if (saved) return saved;
  const photo = (content.roomPhotos ?? []).find((p) => p.roomTypeId === roomTypeId);
  return { roomTypeId, fileIds: photo ? [photo.fileId] : [], name: '', description: '', rate: '', capacity: null };
}

// A CloudMyHotel room type the Admin can show, with what the website prints about it.
export interface WebsiteRoomOption {
  id: string;
  name: string;
  description: string | null;
  capacity: number;
  rate: string;
  currencyCode: string;
  locationName: string;
  /** The location adds tax to its rates, so the website says "+tax". */
  taxed: boolean;
  /** Numbers of the type's rooms in use, in order. */
  roomNumbers: string[];
  /** "AC · King bed" from the room type ('' when not set; owner request 2026-12-22). */
  features?: string;
  /** The location's standard check-in and check-out times ("HH:mm"). */
  checkInTime: string;
  checkOutTime: string;
}

// An uploaded website image as the builder sees it.
export interface WebsiteFileView {
  id: string;
  kind: WebsiteFileKind;
  url: string;
  /** The uploaded file's own name, cleaned (owner request 2026-12-01); null for images uploaded before then. */
  name: string | null;
}

// The builder's view of the business's website (GET /website).
export interface WebsiteView {
  /** False until the first save: the content shown is then filled in from the business's CloudMyHotel details. */
  exists: boolean;
  slug: string;
  url: string;
  status: WebsiteStatus;
  publishedAt: string | null;
  updatedAt: string | null;
  /** True when the draft differs from the published website. */
  hasUnpublishedChanges: boolean;
  content: WebsiteContent;
  files: WebsiteFileView[];
  roomTypes: WebsiteRoomOption[];
  /** The business may take bookings on its website (the "Book from Website" feature). */
  bookingAllowed: boolean;
}

// One room on the public website.
export interface PublicWebsiteRoom {
  roomTypeId: string;
  name: string;
  imageUrl: string | null;
  /** All the room's photos in order (owner request 2026-12-01); the first is imageUrl. */
  images: string[];
  description: string | null;
  capacity: number;
  rate: string;
  currencyCode: string;
  /** The crossed-out earlier price, or null. */
  oldRate: string | null;
  /** Empty when the Admin hides them. */
  roomNumbers: string[];
  /** "AC · King bed" from the room type ('' when not set). */
  features: string;
  taxed: boolean;
  locationName: string;
  checkInTime: string;
  checkOutTime: string;
}

// The public website, ready to render (GET /public/websites/:slug, and the builder preview).
export interface PublicWebsite {
  slug: string;
  url: string;
  hotelName: string;
  tagline: string;
  description: string;
  accentColor: string;
  /** All the website's colours (the theme colour is accentColor). */
  colors: Record<WebsiteColorKey, string>;
  /** The tabs in the chosen order. */
  tabOrder: WebsiteTab[];
  logoUrl: string | null;
  heroUrl: string | null;
  /** The active homepage banners, in order (the website rotates through them); the first is heroUrl. */
  banners: string[];
  ctaLabel: string;
  /** Rooms have a "Book from Website" button that opens the booking form. */
  onlineBooking: boolean;
  sections: Record<WebsiteSection, boolean>;
  about: { title: string; text: string; imageUrl: string | null };
  rooms: PublicWebsiteRoom[];
  amenities: { label: string; icon: string }[];
  gallery: string[];
  contact: { phone: string; email: string; whatsapp: string; address: string; city: string; country: string; mapsUrl: string };
  social: { key: WebsiteSocialKey; label: string; url: string }[];
  seo: { title: string; description: string };
  /** Link of the main button: WhatsApp when a WhatsApp number is set, else a phone call, else the contact section. */
  bookUrl: string;
}

// Most rooms one website booking may hold, and most people per room the form offers.
export const WEBSITE_BOOKING_MAX_ROOMS = 5;

// The free rooms and price of a stay in one room type (GET /public/websites/:slug/booking).
export interface WebsiteBookingQuote {
  roomName: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  /** Rooms free on every night. */
  available: number;
  rooms: number;
  /** Guests (adults and children) allowed in the rooms asked for. */
  maxGuests: number;
  currencyCode: string;
  nightlyRate: string;
  roomCharges: string;
  taxRatePercent: string;
  tax: string;
  total: string;
}

// The website's room types with a free room on every night (GET /public/websites/:slug/availability).
export interface WebsiteAvailability {
  checkInDate: string;
  checkOutDate: string;
  roomTypeIds: string[];
}

// A booking made on the website (POST /public/websites/:slug/bookings).
export interface WebsiteBookingResult extends WebsiteBookingQuote {
  reservationNumber: string;
  hotelName: string;
  locationName: string;
  phone: string;
}

// A website booking that no staff member has marked as seen yet (GET /website-bookings/new).
export interface NewWebsiteBooking {
  reservationId: string;
  reservationNumber: string;
  guestName: string;
  phone: string | null;
  /** "YYYY-MM-DD" */
  checkInDate: string;
  checkOutDate: string;
  /** Room numbers with their type, for example "101 (Deluxe)". */
  rooms: string[];
  bookedAt: string;
}

export interface NewWebsiteBookings {
  items: NewWebsiteBooking[];
  total: number;
}

// Turns a hotel name into a website address part: lower-case letters, digits and single hyphens, 3 to 50 characters.
export function slugifyHotelName(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/g, '');
  return slug.length >= 3 ? slug : `hotel${slug ? `-${slug}` : ''}`;
}

// Website addresses that can never be used. Hotel websites live at <CloudMyHotel address>/<website address>, so every
// top-level CloudMyHotel path is reserved (a test compares this list with the web app's pages), plus a few for later use.
export const RESERVED_WEBSITE_SLUGS = new Set([
  // CloudMyHotel pages and redirects
  'ads', 'ai-assistant', 'all-in-one', 'api', 'archived', 'attendance', 'availability', 'bills', 'calendar', 'change-password', 'channel-manager', 'check-in', 'check-out',
  'conference-hall', 'dashboard', 'favourites', 'floors', 'group-reservation', 'guests', 'housekeeping', 'inventory', 'login', 'maintenance', 'enquiries', 'my-subscription', 'subscription', 'video-tutorials', 'help-center', 'home',
  'feedback', 'guest-feedback', 'spin', 'spin-wheel', 'offer', 'offers', 'reseller', 'resellers', 'google-business',
  'payouts', 'property', 'refer-earn', 'register-business', 'registration-cards', 'reports', 'reservations', 'room-reservation', 'room-status', 'room-types',
  'rooms', 'salary', 'select-location', 'settings', 'site', 'staff', 'staff-management', 'super-admin', 'walk-ins', 'website', 'pages', 'room-service', 'food-orders', 'restaurant-menu',
  // Kept for the platform
  'www', 'app', 'admin', 'register', 'onboarding', 'cloudinn', 'cloudmyhotel', 'static', 'assets', 'help', 'support', 'status', 'blog', 'docs', 'demo', 'icon', 'favicon',
]);

// Rule for a website address chosen by the Admin.
export const WEBSITE_SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$/;

// The public address of a website: <CloudMyHotel address>/<website address> (owner request 2026-11-29), for example
// https://cloudinn-frontend.vercel.app/grand-palace-hotel.
export function websiteUrl(slug: string, baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/${slug}`;
}

// Digits of a phone number for wa.me and tel: links (keeps a leading +).
function phoneDigits(value: string): string {
  return value.replace(/[^\d]/g, '');
}

// Turns website content into the public website: resolves images, chosen rooms, amenities, links and the main button.
// `rooms` is the business's current room types (only the chosen ones that still exist are shown, in the chosen order).
export function resolveWebsite(
  content: WebsiteContent,
  context: { slug: string; url: string; rooms: WebsiteRoomOption[]; fileUrl: (fileId: string) => string; bookingAllowed?: boolean },
): PublicWebsite {
  const file = (id: string | null) => (id ? context.fileUrl(id) : null);
  const roomsById = new Map(context.rooms.map((room) => [room.id, room]));
  const whatsapp = phoneDigits(content.whatsapp);
  const phone = phoneDigits(content.phone);
  const bookText = encodeURIComponent(`Hello ${content.hotelName}, I would like to book a room.`);
  const bookUrl = whatsapp ? `https://wa.me/${whatsapp}?text=${bookText}` : phone ? `tel:+${phone}` : '#contact';
  const amenities = [
    ...WEBSITE_AMENITIES.filter((amenity) => content.amenities.includes(amenity.key)).map(({ label, icon }) => ({ label, icon: icon as string })),
    ...content.customAmenities.filter((label) => label.trim()).map((label) => ({ label: label.trim(), icon: '✓' })),
  ];
  return {
    slug: context.slug,
    url: context.url,
    hotelName: content.hotelName,
    tagline: content.tagline,
    description: content.description,
    accentColor: websiteColors(content).theme,
    colors: websiteColors(content),
    tabOrder: websiteTabOrder(content),
    logoUrl: file(content.logoFileId),
    heroUrl: activeBanners(content).map((id) => context.fileUrl(id))[0] ?? null,
    banners: activeBanners(content).map((id) => context.fileUrl(id)),
    // "Book Now" was the earlier default text, so it counts as not chosen (owner request 2026-12-21, two buttons).
    ctaLabel: whatsapp && (!content.ctaLabel || content.ctaLabel === 'Book Now') ? 'Book on WhatsApp' : content.ctaLabel || 'Book Now',
    onlineBooking: context.bookingAllowed === true && content.onlineBooking !== false,
    sections: content.sections,
    about: { title: content.aboutTitle || 'About Our Hotel', text: content.aboutText, imageUrl: file(content.aboutFileId) },
    rooms: content.roomTypeIds.flatMap((id) => {
      const room = roomsById.get(id);
      if (!room) return [];
      // Website-only details win over CloudMyHotel's (owner request 2026-12-01).
      const details = websiteRoomDetails(content, id);
      const images = details.fileIds.map((fileId) => context.fileUrl(fileId));
      const rate = details.rate || room.rate;
      return [
        {
          roomTypeId: id,
          name: details.name.trim() || room.name,
          imageUrl: images[0] ?? null,
          images,
          description: details.description.trim() || room.description,
          capacity: details.capacity ?? room.capacity,
          rate,
          oldRate: details.oldRate && Number(details.oldRate) > Number(rate) ? details.oldRate : null,
          roomNumbers: content.showRoomNumbers === false ? [] : room.roomNumbers,
          features: room.features ?? '',
          currencyCode: room.currencyCode,
          taxed: room.taxed,
          locationName: room.locationName,
          checkInTime: room.checkInTime,
          checkOutTime: room.checkOutTime,
        },
      ];
    }),
    amenities,
    // Only the active gallery photos (owner request 2026-12-01).
    gallery: content.galleryFileIds.filter((id) => !(content.hiddenGalleryFileIds ?? []).includes(id)).map((id) => context.fileUrl(id)),
    contact: { phone: content.phone, email: content.email, whatsapp: content.whatsapp, address: content.address, city: content.city, country: content.country, mapsUrl: content.mapsUrl },
    social: WEBSITE_SOCIAL_KEYS.filter((key) => content.social[key]).map((key) => ({ key, label: WEBSITE_SOCIAL_LABELS[key], url: content.social[key] })),
    seo: { title: content.seoTitle || content.hotelName, description: content.seoDescription || content.tagline || content.description.slice(0, 160) },
    bookUrl,
  };
}

// Most homepage banners a website can have.
export const WEBSITE_BANNER_MAX = 10;

// The homepage banners of a content, in order: the banner list, or for content saved before banners the single cover photo.
export function websiteBanners(content: Pick<WebsiteContent, 'heroFileId' | 'bannerFileIds'>): string[] {
  return content.bannerFileIds ?? (content.heroFileId ? [content.heroFileId] : []);
}

// The banners shown on the website (Active ticked), in order.
function activeBanners(content: WebsiteContent): string[] {
  const hidden = content.hiddenBannerFileIds ?? [];
  return websiteBanners(content).filter((id) => !hidden.includes(id));
}

// Ids of every image a website content uses.
export function websiteFileIds(content: WebsiteContent | null | undefined): string[] {
  if (!content) return [];
  return [content.logoFileId, content.heroFileId, ...websiteBanners(content), content.aboutFileId, ...content.galleryFileIds, ...(content.roomPhotos ?? []).map((photo) => photo.fileId), ...(content.roomDetails ?? []).flatMap((details) => details.fileIds)].filter((id): id is string => Boolean(id));
}
