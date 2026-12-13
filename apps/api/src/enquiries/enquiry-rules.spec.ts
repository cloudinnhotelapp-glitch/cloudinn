// Unit tests for the enquiry rules (owner request 2026-11-30): when a reminder is due, the date checks, and the
// WhatsApp follow-up message.
import { describe, expect, it } from 'vitest';
import { addEnquiryDays, enquiryFollowUpMessage, enquiryReminderDue, type EnquiryView } from '@hms/shared';
import { enquiryProblems } from './enquiries.service.js';

describe('enquiryReminderDue', () => {
  const today = '2026-12-03';
  it('is due on and after the reminder date while open or followed up', () => {
    expect(enquiryReminderDue('OPEN', '2026-12-03', today)).toBe(true);
    expect(enquiryReminderDue('OPEN', '2026-12-01', today)).toBe(true);
    expect(enquiryReminderDue('FOLLOWED_UP', '2026-12-02', today)).toBe(true);
  });
  it('is not due before the date, without a date, or once booked or closed', () => {
    expect(enquiryReminderDue('OPEN', '2026-12-04', today)).toBe(false);
    expect(enquiryReminderDue('OPEN', null, today)).toBe(false);
    expect(enquiryReminderDue('BOOKED', '2026-12-01', today)).toBe(false);
    expect(enquiryReminderDue('CLOSED', '2026-12-01', today)).toBe(false);
  });
  it('defaults to 3 days after the enquiry', () => {
    expect(addEnquiryDays('2026-11-30', 3)).toBe('2026-12-03');
  });
});

describe('enquiryProblems', () => {
  const base = { customerName: 'Anil Menon', phone: '+91 98450 11223', checkInDate: '2026-12-20', checkOutDate: '2026-12-22' };
  const today = '2026-11-30';
  it('accepts an enquiry with a name, number, and dates', () => {
    expect(enquiryProblems(base, today, undefined)).toEqual([]);
  });
  it('needs check-out after check-in', () => {
    expect(enquiryProblems({ ...base, checkInDate: '2026-12-20', checkOutDate: '2026-12-20' }, today, undefined)).toEqual(['The check-out date must be after the check-in date.']);
    expect(enquiryProblems({ ...base, checkInDate: null }, today, undefined)).toEqual(['Choose the check-in date.']);
  });
  // Both dates are required (owner request 2026-12-13).
  it('needs both dates', () => {
    expect(enquiryProblems({ customerName: 'Anil Menon', phone: '+91 98450 11223' }, today, undefined)).toEqual(['Choose the check-in date.', 'Choose the check-out date.']);
    expect(enquiryProblems({ ...base, checkOutDate: '' }, today, undefined)).toEqual(['Choose the check-out date.']);
  });
  it('refuses a new reminder date in the past but keeps an unchanged one', () => {
    expect(enquiryProblems({ ...base, remindOn: '2026-11-29' }, today, undefined)).toEqual(['Choose today or a later date for the reminder.']);
    expect(enquiryProblems({ ...base, remindOn: '2026-11-29' }, today, '2026-11-29')).toEqual([]);
  });
});

describe('enquiryFollowUpMessage', () => {
  const enquiry = {
    customerName: 'Anil Menon',
    checkInDate: '2026-12-20',
    checkOutDate: '2026-12-22',
    rooms: 2,
    roomType: { id: 'x', name: 'Deluxe' },
    roomLines: [],
    quotedAmount: null,
  } as unknown as EnquiryView;
  it('names the guest, the hotel, the dates, and the room, with the hotel phone', () => {
    const message = enquiryFollowUpMessage(enquiry, { name: 'City Central Bengaluru', phone: '+91 80 4000 1234' });
    expect(message).toContain('Dear Anil Menon,');
    expect(message).toContain('Thank you for your enquiry with City Central Bengaluru for 20 Dec 2026 to 22 Dec 2026 (2 × Deluxe).');
    expect(message).toContain('Call us: +91 80 4000 1234');
  });
  // The quoted amount, in the hotel's currency (owner request 2026-12-01).
  it('includes the quoted amount', () => {
    const message = enquiryFollowUpMessage({ ...enquiry, quotedAmount: '9000.00' }, { name: 'Hotel', phone: null, currencyCode: 'INR' });
    expect(message).toContain('The amount quoted for your stay is ₹9,000.00.');
    expect(enquiryFollowUpMessage({ ...enquiry, roomLines: [{ roomTypeId: 'a', roomTypeName: 'Deluxe', rooms: 1, rate: '3000.00' }, { roomTypeId: 'b', roomTypeName: 'Standard', rooms: 1, rate: '2000.00' }] }, { name: 'Hotel', phone: null })).toContain('(1 × Deluxe, 1 × Standard)');
    expect(enquiryFollowUpMessage(enquiry, { name: 'Hotel', phone: null })).not.toContain('amount quoted');
  });
  it('leaves out what is not known', () => {
    const message = enquiryFollowUpMessage({ ...enquiry, checkInDate: null, checkOutDate: null, rooms: null, roomType: null }, { name: 'Hotel', phone: null });
    expect(message).toContain('Thank you for your enquiry with Hotel.');
    expect(message).not.toContain('Call us');
  });
});
