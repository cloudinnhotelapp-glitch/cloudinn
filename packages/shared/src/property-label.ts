// How a hotel is named to guests and staff outside the app (owner request 2026-12-24 "include business name and location
// in all bills, invoices, whatsapp messages"): the business name with the location, for example
// "Vision Middle East – City Central Bengaluru". When the two are the same (a business with one location named after it),
// the name appears once.

/** The business and location names as one label. */
export function propertyLabel(businessName: string | null | undefined, locationName: string | null | undefined): string {
  const business = (businessName ?? '').trim();
  const location = (locationName ?? '').trim();
  if (!location || location.toLowerCase() === business.toLowerCase()) return business || location;
  if (!business) return location;
  return `${business} – ${location}`;
}
