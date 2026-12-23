// Unit tests for the shared website rules: website addresses from hotel names, reserved addresses, and turning content
// into the public site.
import { readdirSync, readFileSync } from 'node:fs';
import { RESERVED_WEBSITE_SLUGS, WEBSITE_SLUG_PATTERN, resolveWebsite, slugifyHotelName, websiteFileIds, websiteUrl, type WebsiteContent } from '@hms/shared';

const content: WebsiteContent = {
  hotelName: 'Grand Palace Hotel',
  tagline: 'Luxury stay in Abu Dhabi',
  description: '',
  phone: '+971 2 555 0100',
  email: '',
  whatsapp: '',
  address: '',
  city: '',
  country: '',
  mapsUrl: '',
  logoFileId: 'logo-id',
  accent: 'TEAL',
  heroFileId: null,
  ctaLabel: '',
  sections: { about: true, rooms: true, amenities: true, gallery: true, location: true, contact: true },
  aboutTitle: '',
  aboutText: '',
  aboutFileId: null,
  roomTypeIds: ['suite', 'gone', 'deluxe'],
  roomPhotos: [{ roomTypeId: 'suite', fileId: 'suite-photo' }],
  amenities: ['POOL', 'WIFI'],
  customAmenities: ['Rooftop café', '  '],
  galleryFileIds: ['g1', 'g2'],
  social: { facebook: 'https://facebook.com/grand', instagram: '', youtube: '', x: '', tripadvisor: '', googleReview: '' },
  seoTitle: '',
  seoDescription: '',
};

describe('website addresses', () => {
  it('turns hotel names into addresses', () => {
    expect(slugifyHotelName('Grand Palace Hotel')).toBe('grand-palace-hotel');
    expect(slugifyHotelName('  Café Résidence & Spa!! ')).toBe('cafe-residence-and-spa');
    expect(slugifyHotelName('A')).toBe('hotel-a');
    expect(slugifyHotelName('***')).toBe('hotel');
    expect(slugifyHotelName('x'.repeat(80))).toHaveLength(50);
    for (const name of ['Grand Palace Hotel', 'Café Résidence & Spa', 'A', `${'long name '.repeat(10)}`]) expect(slugifyHotelName(name)).toMatch(WEBSITE_SLUG_PATTERN);
  });
});

// Hotel websites live at <CloudMyHotel address>/<website address> (owner request 2026-11-29), so no hotel may take the name
// of a CloudMyHotel page: every top-level page folder of the web app and every redirect must be reserved.
describe('reserved website addresses', () => {
  const app = new URL('../../../web/app/', import.meta.url);
  const folders = (dir: URL) =>
    readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  // Route groups such as "(business)" add no path of their own, so their folders count as top level.
  const topLevel = folders(app).flatMap((name) => (name.startsWith('(') ? folders(new URL(`${name}/`, app)) : [name])).filter((name) => !name.startsWith('[') && !name.startsWith('_'));
  const redirects = [...readFileSync(new URL('../../../web/next.config.ts', import.meta.url), 'utf8').matchAll(/source: '\/([a-z0-9-]+)/g)].map((match) => match[1]!);

  it('reserves every CloudMyHotel page and redirect', () => {
    expect(topLevel.length).toBeGreaterThan(20);
    expect([...topLevel, ...redirects].filter((name) => !RESERVED_WEBSITE_SLUGS.has(name))).toEqual([]);
  });

  it('builds addresses under the CloudMyHotel address', () => {
    expect(websiteUrl('grand-palace-hotel', 'https://cloudinn-frontend.vercel.app')).toBe('https://cloudinn-frontend.vercel.app/grand-palace-hotel');
    expect(websiteUrl('grand-palace-hotel', 'https://cloudinn-frontend.vercel.app/')).toBe('https://cloudinn-frontend.vercel.app/grand-palace-hotel');
  });
});

describe('resolveWebsite', () => {
  const rooms = [
    { id: 'deluxe', name: 'Deluxe', description: null, capacity: 2, rate: '3000.00', currencyCode: 'AED', taxed: false, roomNumbers: ['101', '102'], locationName: 'Main', checkInTime: '14:00', checkOutTime: '11:00' },
    { id: 'suite', name: 'Suite', description: 'Sea view', capacity: 4, rate: '9000.00', currencyCode: 'AED', taxed: false, roomNumbers: ['101', '102'], locationName: 'Main', checkInTime: '14:00', checkOutTime: '11:00' },
  ];
  const site = resolveWebsite(content, { slug: 'grand-palace-hotel', url: 'https://cloudinn-frontend.vercel.app/grand-palace-hotel', rooms, fileUrl: (id) => `/files/${id}` });

  it('shows room numbers unless hidden, and an old price only while it is higher', () => {
    const rules = (over: Partial<WebsiteContent>) => resolveWebsite({ ...content, ...over }, { slug: 's', url: 'u', rooms, fileUrl: (id) => id }).rooms.find((room) => room.roomTypeId === 'deluxe')!;
    const old = (oldRate?: string) => rules({ roomDetails: [{ roomTypeId: 'deluxe', fileIds: [], name: '', description: '', rate: '', capacity: null, oldRate }] }).oldRate;
    expect(rules({}).roomNumbers).toEqual(['101', '102']);
    expect(rules({ showRoomNumbers: false }).roomNumbers).toEqual([]);
    expect([old('3500.00'), old('3000.00'), old('2000.00'), old()]).toEqual(['3500.00', null, null, null]);
  });

  it('shows the chosen rooms that still exist, in the chosen order', () => {
    expect(site.rooms.map((room) => room.name)).toEqual(['Suite', 'Deluxe']);
    expect(site.rooms.map((room) => room.imageUrl)).toEqual(['/files/suite-photo', null]);
  });

  it('resolves images, amenities, social links, and defaults', () => {
    expect(site.logoUrl).toBe('/files/logo-id');
    expect(site.heroUrl).toBeNull();
    expect(site.banners).toEqual([]);
    // Banners in order, hidden ones left out; content from before banners shows its single cover photo (owner request
    // 2026-12-01).
    const withBanners = resolveWebsite({ ...content, bannerFileIds: ['b1', 'b2', 'b3'], hiddenBannerFileIds: ['b1'] }, { slug: 's', url: 'u', rooms, fileUrl: (id) => `/files/${id}` });
    expect([withBanners.banners, withBanners.heroUrl]).toEqual([['/files/b2', '/files/b3'], '/files/b2']);
    expect(resolveWebsite({ ...content, heroFileId: 'old-cover' }, { slug: 's', url: 'u', rooms, fileUrl: (id) => `/files/${id}` }).banners).toEqual(['/files/old-cover']);
    expect(site.gallery).toEqual(['/files/g1', '/files/g2']);
    // A gallery photo with Active unticked is left out (owner request 2026-12-01).
    expect(resolveWebsite({ ...content, hiddenGalleryFileIds: ['g1'] }, { slug: 's', url: 'u', rooms, fileUrl: (id) => `/files/${id}` }).gallery).toEqual(['/files/g2']);
    expect(site.amenities.map((a) => a.label)).toEqual(['Free Wi-Fi', 'Swimming pool', 'Rooftop café']);
    expect(site.social).toEqual([{ key: 'facebook', label: 'Facebook', url: 'https://facebook.com/grand' }]);
    expect(site.ctaLabel).toBe('Book Now');
    expect(site.about.title).toBe('About Our Hotel');
    expect(site.accentColor).toBe('#00998a');
    expect(site.seo).toEqual({ title: 'Grand Palace Hotel', description: 'Luxury stay in Abu Dhabi' });
  });

  it('books by WhatsApp, else by phone, else the contact section', () => {
    expect(resolveWebsite({ ...content, whatsapp: '+971 50 123 4567' }, { slug: 's', url: 'u', rooms, fileUrl: String }).bookUrl).toMatch(/^https:\/\/wa\.me\/971501234567\?text=Hello%20Grand%20Palace%20Hotel/);
    expect(site.bookUrl).toBe('tel:+97125550100');
    expect(resolveWebsite({ ...content, phone: '' }, { slug: 's', url: 'u', rooms, fileUrl: String }).bookUrl).toBe('#contact');
  });

  it('lists every image the content uses', () => {
    expect(websiteFileIds(content)).toEqual(['logo-id', 'g1', 'g2', 'suite-photo']);
    expect(websiteFileIds(null)).toEqual([]);
  });
});
