// Pure conversions between Google's Business Profile resources and CloudMyHotel's shared types (owner request 2026-12-11).
// Field names follow Google's official reference (Business Information v1 Location, v4 Review / MediaItem / LocalPost,
// Lodging v1, Performance v1). Unknown or missing values become null; nothing is invented.
import {
  GOOGLE_DAILY_METRICS,
  GOOGLE_WEEK_DAYS,
  type GoogleAddress,
  type GoogleDailyMetric,
  type GoogleDayHours,
  type GoogleHours,
  type GoogleOpenStatus,
  type GooglePostAction,
  type GooglePostType,
  type GoogleSpecialDay,
  type GoogleTimeRange,
  type GoogleWeekDay,
  type SaveGooglePostBody,
} from '@hms/shared';

// ───────────── Google resource shapes (only the fields CloudMyHotel reads) ─────────────

export interface GDate {
  year?: number;
  month?: number;
  day?: number;
}
export interface GTime {
  hours?: number;
  minutes?: number;
}
export interface GPeriod {
  openDay?: string;
  openTime?: GTime;
  closeDay?: string;
  closeTime?: GTime;
}
export interface GSpecialPeriod {
  startDate?: GDate;
  openTime?: GTime;
  endDate?: GDate;
  closeTime?: GTime;
  closed?: boolean;
}
export interface GLocation {
  name?: string;
  title?: string;
  phoneNumbers?: { primaryPhone?: string; additionalPhones?: string[] };
  categories?: { primaryCategory?: { name?: string; displayName?: string }; additionalCategories?: { name?: string; displayName?: string }[] };
  storefrontAddress?: { regionCode?: string; postalCode?: string; administrativeArea?: string; locality?: string; addressLines?: string[] };
  websiteUri?: string;
  regularHours?: { periods?: GPeriod[] };
  specialHours?: { specialHourPeriods?: GSpecialPeriod[] };
  openInfo?: { status?: string; openingDate?: GDate };
  metadata?: { mapsUri?: string; newReviewUri?: string; placeId?: string };
  profile?: { description?: string };
  latlng?: { latitude?: number; longitude?: number };
  serviceItems?: { structuredServiceItem?: { serviceTypeId?: string; description?: string }; freeFormServiceItem?: { label?: { displayName?: string } } }[];
}
export interface GReview {
  name?: string;
  reviewer?: { displayName?: string; isAnonymous?: boolean };
  starRating?: string;
  comment?: string;
  createTime?: string;
  updateTime?: string;
  reviewReply?: { comment?: string; updateTime?: string; reviewReplyState?: string };
}
export interface GMedia {
  name?: string;
  mediaFormat?: string;
  locationAssociation?: { category?: string };
  googleUrl?: string;
  thumbnailUrl?: string;
  createTime?: string;
  dimensions?: { widthPixels?: number; heightPixels?: number };
  description?: string;
}
export interface GLocalPost {
  name?: string;
  summary?: string;
  topicType?: string;
  callToAction?: { actionType?: string; url?: string };
  event?: { title?: string; schedule?: { startDate?: GDate; startTime?: GTime; endDate?: GDate; endTime?: GTime } };
  offer?: { couponCode?: string; redeemOnlineUrl?: string; termsConditions?: string };
  media?: { mediaFormat?: string; sourceUrl?: string; googleUrl?: string }[];
  state?: string;
  searchUrl?: string;
  createTime?: string;
}

// ───────────── Dates and times ─────────────

const pad = (n: number) => String(n).padStart(2, '0');

export function dateText(d: GDate | undefined): string | null {
  if (!d?.year || !d.month || !d.day) return null;
  return `${d.year}-${pad(d.month)}-${pad(d.day)}`;
}

export function toGDate(text: string): GDate {
  const [year, month, day] = text.split('-').map(Number);
  return { year, month, day };
}

export function timeText(t: GTime | undefined): string {
  return `${pad(t?.hours ?? 0)}:${pad(t?.minutes ?? 0)}`;
}

export function toGTime(text: string): GTime {
  const [hours, minutes] = text.split(':').map(Number);
  return minutes ? { hours, minutes } : { hours };
}

// ───────────── Hours ─────────────

/** Google's periods → one entry per weekday (a period past midnight keeps its opening day and shows close as given). */
export function hoursFromGoogle(location: GLocation): GoogleHours {
  const periods = location.regularHours?.periods;
  const regular: GoogleDayHours[] | null = periods
    ? GOOGLE_WEEK_DAYS.map((day) => {
        const own = periods.filter((p) => p.openDay === day).map((p): GoogleTimeRange => ({ open: timeText(p.openTime), close: p.closeTime?.hours === 24 ? '24:00' : timeText(p.closeTime) }));
        return { day, closed: own.length === 0, periods: own.sort((a, b) => a.open.localeCompare(b.open)) };
      })
    : null;
  const byDate = new Map<string, GoogleSpecialDay>();
  for (const sp of location.specialHours?.specialHourPeriods ?? []) {
    const date = dateText(sp.startDate);
    if (!date) continue;
    const entry = byDate.get(date) ?? { date, closed: false, periods: [] };
    if (sp.closed) entry.closed = true;
    else entry.periods.push({ open: timeText(sp.openTime), close: sp.closeTime?.hours === 24 ? '24:00' : timeText(sp.closeTime) });
    byDate.set(date, entry);
  }
  const status = location.openInfo?.status;
  return {
    regular,
    special: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)),
    openStatus: status === 'OPEN' || status === 'CLOSED_TEMPORARILY' || status === 'CLOSED_PERMANENTLY' ? (status as GoogleOpenStatus) : null,
  };
}

export function regularHoursToGoogle(days: GoogleDayHours[]): { periods: GPeriod[] } {
  const periods: GPeriod[] = [];
  for (const day of days) {
    if (day.closed) continue;
    for (const p of day.periods) periods.push({ openDay: day.day, openTime: toGTime(p.open), closeDay: day.day, closeTime: p.close === '24:00' ? { hours: 24 } : toGTime(p.close) });
  }
  return { periods };
}

export function specialHoursToGoogle(days: GoogleSpecialDay[]): { specialHourPeriods: GSpecialPeriod[] } {
  const out: GSpecialPeriod[] = [];
  for (const day of days) {
    const startDate = toGDate(day.date);
    if (day.closed) out.push({ startDate, closed: true });
    else for (const p of day.periods) out.push({ startDate, endDate: startDate, openTime: toGTime(p.open), closeTime: p.close === '24:00' ? { hours: 24 } : toGTime(p.close) });
  }
  return { specialHourPeriods: out };
}

export function isWeekDay(value: string): value is GoogleWeekDay {
  return (GOOGLE_WEEK_DAYS as readonly string[]).includes(value);
}

// ───────────── Location ─────────────

export function addressFromGoogle(location: GLocation): GoogleAddress | null {
  const a = location.storefrontAddress;
  if (!a) return null;
  return { regionCode: a.regionCode ?? '', postalCode: a.postalCode ?? '', administrativeArea: a.administrativeArea ?? '', locality: a.locality ?? '', addressLines: a.addressLines ?? [] };
}

export function addressText(address: GoogleAddress | null): string | null {
  if (!address) return null;
  const parts = [...address.addressLines, address.locality, address.administrativeArea, address.postalCode, address.regionCode].map((p) => p.trim()).filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

/** "locations/123" from "locations/123" or "accounts/9/locations/123". */
export function locationResourceName(value: string): string | null {
  const match = /(?:^|\/)(locations\/[^/]+)/.exec(value);
  return match ? match[1]! : null;
}

/** "accounts/9" from "accounts/9/locations/123" (null when not present). */
export function accountResourceName(value: string): string | null {
  const match = /^(accounts\/[^/]+)/.exec(value);
  return match ? match[1]! : null;
}

// ───────────── Reviews ─────────────

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

export function starRating(value: string | undefined): number | null {
  return value ? (STARS[value] ?? null) : null;
}

// ───────────── Posts ─────────────

export function postFromGoogle(post: GLocalPost) {
  const schedule = post.event?.schedule;
  const topic = post.topicType === 'OFFER' || post.topicType === 'EVENT' || post.topicType === 'ALERT' ? post.topicType : 'STANDARD';
  return {
    topicType: topic,
    title: post.event?.title ?? null,
    summary: post.summary ?? '',
    startDate: dateText(schedule?.startDate),
    endDate: dateText(schedule?.endDate),
    startTime: schedule?.startTime ? timeText(schedule.startTime) : null,
    endTime: schedule?.endTime ? timeText(schedule.endTime) : null,
    actionType: post.callToAction?.actionType ?? null,
    actionUrl: post.callToAction?.url ?? null,
    imageUrl: post.media?.[0]?.googleUrl ?? post.media?.[0]?.sourceUrl ?? null,
    couponCode: post.offer?.couponCode ?? null,
    redeemOnlineUrl: post.offer?.redeemOnlineUrl ?? null,
    termsConditions: post.offer?.termsConditions ?? null,
    state: post.state ?? null,
    searchUrl: post.searchUrl ?? null,
    createTime: post.createTime ? new Date(post.createTime) : null,
  };
}

/** The LocalPost to send, and the updateMask paths it sets (for patch). */
export function postToGoogle(body: SaveGooglePostBody): { post: GLocalPost; mask: string[] } {
  const post: GLocalPost = { summary: body.summary.trim() };
  const mask = ['summary'];
  const topic: GooglePostType = body.topicType;
  post.topicType = topic;
  if (body.actionType) {
    post.callToAction = body.actionType === 'CALL' ? { actionType: 'CALL' } : { actionType: body.actionType as GooglePostAction, url: body.actionUrl ?? undefined };
  }
  mask.push('callToAction');
  if (topic === 'EVENT' || topic === 'OFFER') {
    post.event = {
      title: body.title?.trim() ?? '',
      schedule: {
        startDate: body.startDate ? toGDate(body.startDate) : undefined,
        endDate: body.endDate ? toGDate(body.endDate) : undefined,
        ...(body.startTime ? { startTime: toGTime(body.startTime) } : {}),
        ...(body.endTime ? { endTime: toGTime(body.endTime) } : {}),
      },
    };
    mask.push('event');
  }
  if (topic === 'OFFER') {
    post.offer = { couponCode: body.couponCode?.trim() || undefined, redeemOnlineUrl: body.redeemOnlineUrl?.trim() || undefined, termsConditions: body.termsConditions?.trim() || undefined };
    mask.push('offer');
  }
  if (body.imageUrl) post.media = [{ mediaFormat: 'PHOTO', sourceUrl: body.imageUrl }];
  return { post, mask };
}

// ───────────── Lodging ─────────────

const LODGING_GROUP_LABELS: Record<string, string> = {
  property: 'Property',
  services: 'Services',
  policies: 'Policies',
  foodAndDrink: 'Food & drink',
  pools: 'Pools',
  wellness: 'Wellness',
  activities: 'Activities',
  transportation: 'Transportation',
  families: 'Families',
  connectivity: 'Connectivity',
  business: 'Business',
  accessibility: 'Accessibility',
  pets: 'Pets',
  parking: 'Parking',
  housekeeping: 'Housekeeping',
  healthAndSafety: 'Health & safety',
  sustainability: 'Sustainability',
  commonLivingArea: 'Common living area',
  allUnits: 'All guest units',
  someUnits: 'Some guest units',
};

function humanize(key: string): string {
  return key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
}

function display(value: unknown): string | null {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return /^[A-Z_]+$/.test(value) ? humanize(value) : value;
  if (value && typeof value === 'object' && 'hours' in value) return timeText(value as GTime);
  return null;
}

/** Every value Google returned in a Lodging resource, flattened per group (read-only display). */
export function lodgingGroups(lodging: Record<string, unknown>): { key: string; label: string; values: { field: string; value: string }[] }[] {
  const groups: { key: string; label: string; values: { field: string; value: string }[] }[] = [];
  for (const [key, label] of Object.entries(LODGING_GROUP_LABELS)) {
    const group = lodging[key];
    if (!group || typeof group !== 'object') continue;
    const values: { field: string; value: string }[] = [];
    const walk = (obj: Record<string, unknown>, prefix: string) => {
      for (const [field, value] of Object.entries(obj)) {
        if (field.endsWith('Exception') && value === 'EXCEPTION_UNSPECIFIED') continue;
        if (key === 'policies' && (field === 'checkinTime' || field === 'checkoutTime')) continue;
        const shown = display(value);
        if (shown !== null) values.push({ field: humanize(prefix ? `${prefix} ${field}` : field), value: shown });
        else if (value && typeof value === 'object' && !Array.isArray(value) && values.length < 300) walk(value as Record<string, unknown>, prefix ? `${prefix} ${field}` : field);
      }
    };
    walk(group as Record<string, unknown>, '');
    if (values.length) groups.push({ key, label, values });
  }
  return groups;
}

// ───────────── Performance ─────────────

interface GMetricSeries {
  dailyMetric?: string;
  timeSeries?: { datedValues?: { date?: GDate; value?: string }[] };
}

/** fetchMultiDailyMetricsTimeSeries → one row per metric and day (Google omits zero values; they stay absent). */
export function metricRows(body: { multiDailyMetricTimeSeries?: { dailyMetricTimeSeries?: GMetricSeries[] }[] }): { metric: GoogleDailyMetric; date: string; value: number }[] {
  const rows: { metric: GoogleDailyMetric; date: string; value: number }[] = [];
  for (const group of body.multiDailyMetricTimeSeries ?? []) {
    for (const series of group.dailyMetricTimeSeries ?? []) {
      const metric = series.dailyMetric as GoogleDailyMetric;
      if (!(GOOGLE_DAILY_METRICS as readonly string[]).includes(metric)) continue;
      for (const dv of series.timeSeries?.datedValues ?? []) {
        const date = dateText(dv.date);
        if (!date) continue;
        rows.push({ metric, date, value: Number(dv.value ?? 0) || 0 });
      }
    }
  }
  return rows;
}

/** Query parameters for a date range (Google's DailyRange as dotted parameters). */
export function dailyRangeQuery(from: string, to: string): Record<string, number> {
  const a = toGDate(from);
  const b = toGDate(to);
  return {
    'dailyRange.start_date.year': a.year!,
    'dailyRange.start_date.month': a.month!,
    'dailyRange.start_date.day': a.day!,
    'dailyRange.end_date.year': b.year!,
    'dailyRange.end_date.month': b.month!,
    'dailyRange.end_date.day': b.day!,
  };
}

// ───────────── Images ─────────────

/** Width and height of a JPEG or PNG from its header, or null when it cannot be read. */
export function imageSize(content: Buffer): { width: number; height: number; type: 'image/jpeg' | 'image/png' } | null {
  if (content.length > 24 && content.readUInt32BE(0) === 0x89504e47) {
    return { width: content.readUInt32BE(16), height: content.readUInt32BE(20), type: 'image/png' };
  }
  if (content.length > 4 && content[0] === 0xff && content[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < content.length) {
      if (content[offset] !== 0xff) return null;
      const marker = content[offset + 1]!;
      const length = content.readUInt16BE(offset + 2);
      // SOF0–SOF15 except DHT (C4), JPG (C8), DAC (CC).
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: content.readUInt16BE(offset + 5), width: content.readUInt16BE(offset + 7), type: 'image/jpeg' };
      }
      offset += 2 + length;
    }
  }
  return null;
}

// ───────────── Pub/Sub ─────────────

export interface ParsedNotification {
  type: string;
  locationName: string | null;
  reviewName: string | null;
  data: Record<string, unknown>;
}

/** Reads a Business Profile notification from a Pub/Sub push message (the data is base64 JSON with resource names). */
export function parseNotification(message: { data?: string; attributes?: Record<string, string> }): ParsedNotification | null {
  let data: Record<string, unknown> = {};
  if (message.data) {
    try {
      data = JSON.parse(Buffer.from(message.data, 'base64').toString('utf8')) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
  const pick = (...keys: string[]) => {
    for (const key of keys) {
      const value = data[key] ?? message.attributes?.[key];
      if (typeof value === 'string' && value) return value;
    }
    return null;
  };
  const type = pick('type', 'notificationType', 'notification_type');
  if (!type) return null;
  const location = pick('location', 'locationName', 'location_name');
  const review = pick('review', 'reviewName', 'review_name');
  return { type, locationName: location ? locationResourceName(location) : review ? locationResourceName(review) : null, reviewName: review, data };
}
