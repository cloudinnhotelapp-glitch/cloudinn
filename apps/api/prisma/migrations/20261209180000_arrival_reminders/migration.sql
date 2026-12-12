-- Arrival reminders for advance bookings (owner request 2026-12-09): when staff opened WhatsApp with the reminder.
-- Additive only: one nullable column, no data changed.
ALTER TABLE "reservations" ADD COLUMN "arrivalReminderSentAt" TIMESTAMPTZ(3);
