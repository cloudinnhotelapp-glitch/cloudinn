// Arrival reminders for advance bookings (owner request 2026-12-09: "for advance booking popup notifications 2 days before
// check-in and click to send WhatsApp reminders to that guest whatsapp"). From 2 days before the check-in date until the
// day before it, a confirmed booking that has not had its reminder yet is listed in the business app's notification
// popup; staff open WhatsApp with the prepared message (they send it themselves; CloudMyHotel sends nothing) and the
// reminder is then marked as sent.

/** How many days before check-in the reminder appears. */
export const ARRIVAL_REMINDER_DAYS = 2;

/** One booking due for its arrival reminder. */
export interface ArrivalReminder {
  reservationId: string;
  reservationNumber: string;
  guestName: string;
  /** The guest's saved phone number (may lack the country code), or null. */
  phone: string | null;
  /** "YYYY-MM-DD" */
  checkInDate: string;
  checkOutDate: string;
  /** Expected arrival time "HH:MM", or null. */
  checkInTime: string | null;
  /** Days until check-in at the hotel: 1 or 2. */
  daysToCheckIn: number;
  /** Room numbers with their type, for example "101 (Deluxe)". */
  rooms: string[];
  adults: number;
  children: number;
}

/** The popup's list for the active location. */
export interface ArrivalReminders {
  items: ArrivalReminder[];
  total: number;
  hotelName: string;
  hotelPhone: string | null;
}

// "12 Dec 2026"
function day(value: string): string {
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

// "2:00 PM" from "14:00"
function clock(value: string): string {
  const [h, m] = value.split(':').map(Number) as [number, number];
  return new Date(Date.UTC(2000, 0, 1, h, m)).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC' });
}

/** The WhatsApp message prepared for the guest (staff can still edit the number before WhatsApp opens). */
export function arrivalReminderMessage(reminder: ArrivalReminder, hotel: { name: string; phone: string | null }): string {
  const when = reminder.daysToCheckIn === 1 ? 'tomorrow' : `on ${day(reminder.checkInDate)}`;
  const rooms = reminder.rooms.length > 0 ? `Room${reminder.rooms.length > 1 ? 's' : ''}: ${reminder.rooms.join(', ')}` : null;
  return [
    `Dear ${reminder.guestName},`,
    '',
    `This is a friendly reminder of your stay at ${hotel.name} ${when}.`,
    '',
    `Booking: ${reminder.reservationNumber}`,
    `Check-in: ${day(reminder.checkInDate)}${reminder.checkInTime ? `, ${clock(reminder.checkInTime)}` : ''}`,
    `Check-out: ${day(reminder.checkOutDate)}`,
    ...(rooms ? [rooms] : []),
    '',
    'Please carry a valid photo ID for each guest. Reply to this message if your plans change or you need anything before you arrive.',
    ...(hotel.phone ? ['', `Call us: ${hotel.phone}`] : []),
    '',
    'We look forward to welcoming you.',
    hotel.name,
  ].join('\n');
}
