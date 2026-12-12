// Typefaces of the website feature, self-hosted by next/font at build time.
// Plus Jakarta Sans: the Create Website page (owner request 2026-11-29, builder reference online-shopy.com).
// Poppins: the public hotel websites (owner request 2026-11-29, hotel-website reference dreams-residency.in).
import { Plus_Jakarta_Sans, Poppins, Roboto } from 'next/font/google';

export const siteFont = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'], display: 'swap' });
export const hotelFont = Poppins({ subsets: ['latin'], weight: ['400', '500', '600', '700'], display: 'swap' });
// Roboto: the All-in-One QR page (owner request 2026-12-10, reference all.bloomaxresidency.com).
export const linksFont = Roboto({ subsets: ['latin'], weight: ['400', '500'], display: 'swap' });
