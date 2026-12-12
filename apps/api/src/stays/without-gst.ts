// "With GST / Without GST" at check-in and checkout (owner request 2026-11-29) was removed site-wide (owner request
// 2026-12-10 "remove without gst option from site wide"): every room is billed with GST. A request asking for Without GST
// is refused. Rooms already checked in without GST before the removal keep it until checkout (check-out.service.ts keeps
// the stored choice when none is sent), so a guest's agreed bill does not change mid-stay; going back to With GST is
// still allowed.
import { BadRequestException } from '@nestjs/common';

export const WITHOUT_GST_REMOVED = 'Billing without GST is no longer available. Every room is billed with GST.';

// The room fields to store for the choice sent with a check-in or checkout: always With GST.
export function withoutGstChoice(dto: { withoutGst?: boolean; withoutGstReason?: string | null }): { taxExempt: boolean; taxExemptReason: string | null } {
  if (dto.withoutGst) throw new BadRequestException([WITHOUT_GST_REMOVED]);
  return { taxExempt: false, taxExemptReason: null };
}
