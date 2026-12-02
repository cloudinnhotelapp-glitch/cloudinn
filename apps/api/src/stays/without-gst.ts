// "With GST / Without GST" at check-in and checkout (owner request 2026-11-29). A room is billed with GST unless an Admin
// or Manager ("billing.taxExempt") chooses Without GST and gives a reason; the choice is kept on the booked room and the
// room's bill then has no tax line. Turning GST back on needs no permission (it is the normal bill).
import { BadRequestException } from '@nestjs/common';
import { requirePermission, type ReservationAccess } from '../reservations/reservations.service.js';

// The room fields to store for the choice sent with a check-in or checkout.
export function withoutGstChoice(access: ReservationAccess, dto: { withoutGst?: boolean; withoutGstReason?: string | null }): { taxExempt: boolean; taxExemptReason: string | null } {
  if (!dto.withoutGst) return { taxExempt: false, taxExemptReason: null };
  requirePermission(access, 'billing.taxExempt', 'You do not have permission to bill without GST.');
  const reason = dto.withoutGstReason?.trim() ?? '';
  if (reason.length < 3) throw new BadRequestException(['Enter a reason for billing without GST (at least 3 characters).']);
  return { taxExempt: true, taxExemptReason: reason };
}
