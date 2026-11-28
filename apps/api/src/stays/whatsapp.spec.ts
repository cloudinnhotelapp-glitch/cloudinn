// Unit tests for the shared WhatsApp helpers used by the GRC and bill messages: international phone numbers only (never
// guessed) and a safely encoded "click to chat" link. (The feedback message helper was removed with the guest feedback
// link, owner request 2026-11-28.)
import { normalizeWhatsAppPhone, whatsAppLink } from '@hms/shared';

// Tests for the WhatsApp helpers.
describe('WhatsApp helpers', () => {
  // Proves international numbers are read with spaces and signs removed, and anything else is refused with a reason.
  it('reads only international phone numbers', () => {
    expect(normalizeWhatsAppPhone('+91 98450 12345')).toEqual({ ok: true, digits: '919845012345' });
    expect(normalizeWhatsAppPhone('0044 (20) 7946-0958')).toEqual({ ok: true, digits: '442079460958' });
    expect(normalizeWhatsAppPhone('+1.415.555.0100')).toEqual({ ok: true, digits: '14155550100' });
    expect(normalizeWhatsAppPhone(null)).toMatchObject({ ok: false, reason: expect.stringContaining('no phone number') });
    expect(normalizeWhatsAppPhone('  ')).toMatchObject({ ok: false });
    expect(normalizeWhatsAppPhone('98450 12345')).toMatchObject({ ok: false, reason: expect.stringContaining('country code') });
    expect(normalizeWhatsAppPhone('+91 98450 abc')).toMatchObject({ ok: false, reason: expect.stringContaining('not allowed') });
    expect(normalizeWhatsAppPhone('+123')).toMatchObject({ ok: false, reason: expect.stringContaining('not a valid') });
    expect(normalizeWhatsAppPhone('+1234567890123456')).toMatchObject({ ok: false });
  });

  // Proves the link encodes the whole message (spaces, &, ?, #, accents).
  it('builds an encoded click-to-chat link', () => {
    const message = 'Hello Anna & José, thank you for staying with Sea View Hotel. Please review us on Google: https://example.com/f?h=1#x';
    const link = whatsAppLink('919845012345', message);
    expect(link.startsWith('https://wa.me/919845012345?text=')).toBe(true);
    // The encoded text has no raw space, "#", "&", or "?" that could cut the link short or start a new parameter.
    expect(link.split('?text=')[1]).not.toMatch(/[ #&?]/);
    expect(decodeURIComponent(link.split('?text=')[1]!)).toBe(message);
  });
});
