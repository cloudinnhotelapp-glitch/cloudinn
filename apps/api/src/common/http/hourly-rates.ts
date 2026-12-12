// Hourly prices of a room type or room (owner request 2026-12-10: hourly booking, at least 3 hours, configurable charges):
// the price of the first 3 hours and of each further hour, set together or both cleared.
import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';

// Refuses one hourly price without the other (after applying the change to the stored values).
export function assertHourlyPair(base: string | Prisma.Decimal | null, extra: string | Prisma.Decimal | null): void {
  if ((base === null) !== (extra === null)) {
    throw new BadRequestException(['Enter both hourly prices (first 3 hours and each extra hour), or leave both empty.']);
  }
}

// True when a nullable price changes.
export function priceChanged(before: Prisma.Decimal | null, after: string | null): boolean {
  if (before === null || after === null) return before !== after;
  return !before.equals(after);
}
