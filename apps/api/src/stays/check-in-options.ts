// Check-in options (owner request 2026-12-18, "add these option while checkin"): common check-out or 24 hours,
// chargeable or complimentary, and who the guest came through (Direct, Travel agency, Agent, Company guest). Used by the
// walk-in and the reservation check-in.
import { BadRequestException } from '@nestjs/common';
import type { GuestType, StayTimingPolicy } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import type { ReservationAccess } from '../reservations/reservations.service.js';

// The location with the check-out rule chosen for this check-in (the location's own setting when none is sent).
export function withStayTiming<T extends { stayTimingPolicy: StayTimingPolicy }>(location: T, chosen: StayTimingPolicy | undefined): T {
  return chosen ? { ...location, stayTimingPolicy: chosen } : location;
}

// A complimentary check-in: allowed to everyone who may check a guest in (Admin, Manager, Receptionist; owner request
// 2026-12-22 "admin manager receptionist can acess this", was rate-changers only), with a reason, audited with the
// check-in. Null when chargeable.
export function complimentaryChoice(_access: ReservationAccess, dto: { complimentary?: boolean; complimentaryReason?: string | null }): { reason: string } | null {
  if (!dto.complimentary) return null;
  if (!dto.complimentaryReason) throw new BadRequestException(['Enter a reason for the complimentary stay (at least 3 characters).']);
  return { reason: dto.complimentaryReason };
}

const ZERO = new Prisma.Decimal(0);

// The room fields stored for a complimentary room: every rate 0 (hourly prices too, so extra hours are free as well),
// marked as a changed rate with the reason, so bills and reports show why the room was not charged.
export function complimentaryRoomFields(choice: { reason: string }, hourly: boolean) {
  return {
    complimentary: true,
    complimentaryReason: choice.reason,
    nightlyRate: ZERO,
    extraBedRate: ZERO,
    rateOverridden: true,
    rateOverrideReason: `Complimentary: ${choice.reason}`.slice(0, 500),
    ...(hourly ? { hourlyBaseRate: ZERO, hourlyExtraRate: ZERO } : {}),
  };
}

// The guest type fields to store: the name is kept only for a type other than Direct. Empty when none was sent.
export function guestTypeFields(dto: { guestType?: GuestType; guestTypeName?: string | null }, fallback?: GuestType): { guestType: GuestType; guestTypeName: string | null } | Record<string, never> {
  const guestType = dto.guestType ?? fallback;
  if (!guestType) return {};
  return { guestType, guestTypeName: guestType === 'DIRECT' ? null : (dto.guestTypeName ?? null) };
}
