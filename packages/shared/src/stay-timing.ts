// Flexible 24-hour check-in and hourly room booking (owner request 2026-12-10: "Flexible 24-hour check-in based on actual
// guest arrival time. Hourly room booking with a minimum 3-hour duration and configurable charges."). Pure rules shared
// by the server (which bills) and the browser (which shows the same estimate before saving).

// How a property counts a stay's days.
export const STAY_TIMING_POLICIES = ['FIXED_TIMES', 'TWENTY_FOUR_HOURS'] as const;
export type StayTimingPolicy = (typeof STAY_TIMING_POLICIES)[number];
export const STAY_TIMING_LABELS: Readonly<Record<StayTimingPolicy, string>> = {
  FIXED_TIMES: 'Common check-out (leave at the standard check-out time)',
  TWENTY_FOUR_HOURS: '24 hours (each day counted from the guest’s arrival time)',
};

// Hourly bookings: at least 3 hours (the price of the first 3 hours is the base price), at most 12.
export const HOURLY_MIN_HOURS = 3;
export const HOURLY_MAX_HOURS = 12;
export const HOURLY_HOUR_CHOICES: readonly number[] = Array.from({ length: HOURLY_MAX_HOURS - HOURLY_MIN_HOURS + 1 }, (_, index) => HOURLY_MIN_HOURS + index);

// Overstay settings of the 24-hour check-in.
export const OVERSTAY_LIMITS = { maxGraceMinutes: 720, minFullDayAfterHours: 1, maxFullDayAfterHours: 23 } as const;

const cents = (value: string | number) => Math.round(Number(value) * 100);
const money = (valueCents: number) => (valueCents / 100).toFixed(2);

// The price of an hourly booking: the first 3 hours at the base price, then each further hour at the extra-hour price.
export function hourlyPrice(baseRate: string, extraRate: string, hours: number): string {
  return money(cents(baseRate) + cents(extraRate) * Math.max(0, hours - HOURLY_MIN_HOURS));
}

// The hours an hourly guest pays at checkout: the booked hours (even when leaving earlier), plus each further hour, or
// part of one, once the grace minutes are used up.
export function hourlyChargedHours(bookedHours: number, elapsedMinutes: number, graceMinutes: number): { chargedHours: number; overstayHours: number } {
  const over = elapsedMinutes - bookedHours * 60;
  const overstayHours = over > graceMinutes ? Math.ceil(over / 60) : 0;
  return { chargedHours: bookedHours + overstayHours, overstayHours };
}

// Days charged under the 24-hour check-in: each 24 hours from the actual arrival is one day (at least one). Time past a
// full day is free within the grace minutes, then charged as extra hours, and as one more day once it is more than
// `fullDayAfterHours` hours.
export function twentyFourHourDays(elapsedMinutes: number, graceMinutes: number, fullDayAfterHours: number): { days: number; lateHours: number } {
  const fullDays = Math.floor(Math.max(0, elapsedMinutes) / 1440);
  if (fullDays === 0) return { days: 1, lateHours: 0 };
  const rest = elapsedMinutes - fullDays * 1440;
  if (rest <= graceMinutes) return { days: fullDays, lateHours: 0 };
  if (rest > fullDayAfterHours * 60) return { days: fullDays + 1, lateHours: 0 };
  return { days: fullDays, lateHours: Math.ceil(rest / 60) };
}

// "3 hours", "1 hour".
export const hoursLabel = (hours: number) => `${hours} hour${hours === 1 ? '' : 's'}`;
