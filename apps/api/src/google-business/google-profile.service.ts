// Business Profile, Google Maps, Opening Hours, and Hotel Information (Lodging) of the Google location mapped to the
// active CloudMyHotel location (owner request 2026-12-11). Reads go to Google live (Business Information v1, Lodging v1) and
// are kept as a snapshot; when Google cannot be reached the snapshot is shown with a note. Edits use `locations.patch`
// and `updateLodging` with an explicit updateMask, so only the fields the Admin changed are sent. Categories, attributes,
// and services are shown read-only (CloudMyHotel does not edit them).
import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  googlePeriodProblems,
  type GoogleHours,
  type GoogleLodgingView,
  type GoogleMapsView,
  type GoogleProfile,
  type SaveGoogleHoursBody,
  type SaveGoogleLodgingBody,
  type UpdateGoogleProfileBody,
} from '@hms/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import type { AuditActor } from '../common/tenancy/property-scope.js';
import type { Env } from '../config/env.validation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { GoogleApiError } from './google-api.client.js';
import { asHttp, GoogleBusinessCore, mappingView, type ConnectionRow, type MappingRow } from './google-business-core.service.js';
import { addressFromGoogle, addressText, dateText, hoursFromGoogle, lodgingGroups, regularHoursToGoogle, specialHoursToGoogle, timeText, toGDate, toGTime, type GLocation, type GTime } from './google-mappers.js';

export const PROFILE_READ_MASK = 'name,title,phoneNumbers,categories,storefrontAddress,websiteUri,regularHours,specialHours,openInfo,metadata,profile,latlng,serviceItems';

interface GAttributes {
  attributes?: { name?: string; values?: unknown[]; repeatedEnumValue?: { setValues?: string[] }; uriValues?: { uri?: string }[] }[];
}

function attributeLabel(name: string): string {
  return name
    .replace(/^attributes\//, '')
    .replace(/_/g, ' ')
    .replace(/^./, (c) => c.toUpperCase());
}

@Injectable()
export class GoogleProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly core: GoogleBusinessCore,
    private readonly audit: AuditLogService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Reads the location from Google and stores the snapshot and listing links on the mapping. */
  async refreshSnapshot(connection: ConnectionRow, token: string, mapping: MappingRow): Promise<{ location: GLocation; attributes: GAttributes }> {
    const location = await this.core.client.call<GLocation>(token, 'GET', 'businessInformation', `/v1/${mapping.googleLocationName}`, { query: { readMask: PROFILE_READ_MASK } });
    // Attributes are optional extra information; a failure there never hides the profile.
    const attributes = await this.core.client.call<GAttributes>(token, 'GET', 'businessInformation', `/v1/${mapping.googleLocationName}/attributes`).catch(() => ({}) as GAttributes);
    await this.prisma.googleBusinessLocation.update({
      where: { id: mapping.id },
      data: {
        title: (location.title ?? mapping.title).slice(0, 200),
        placeId: location.metadata?.placeId ?? mapping.placeId,
        mapsUri: location.metadata?.mapsUri ?? mapping.mapsUri,
        newReviewUri: location.metadata?.newReviewUri ?? mapping.newReviewUri,
        latitude: location.latlng?.latitude ?? null,
        longitude: location.latlng?.longitude ?? null,
        profileSnapshot: { location, attributes } as unknown as Prisma.InputJsonValue,
        profileSyncedAt: new Date(),
      },
    });
    void connection;
    return { location, attributes };
  }

  private profileView(mapping: Parameters<typeof mappingView>[0], location: GLocation, attributes: GAttributes, syncedAt: Date, stale: string | null): GoogleProfile & { stale: string | null } {
    return {
      mapping: mappingView(mapping),
      title: location.title ?? mapping.title,
      primaryCategory: location.categories?.primaryCategory?.displayName ?? location.categories?.primaryCategory?.name ?? null,
      additionalCategories: (location.categories?.additionalCategories ?? []).map((c) => c.displayName ?? c.name ?? '').filter(Boolean),
      description: location.profile?.description ?? null,
      address: addressFromGoogle(location),
      primaryPhone: location.phoneNumbers?.primaryPhone ?? null,
      additionalPhones: location.phoneNumbers?.additionalPhones ?? [],
      websiteUri: location.websiteUri ?? null,
      hours: hoursFromGoogle(location),
      openingDate: dateText(location.openInfo?.openingDate),
      attributes: (attributes.attributes ?? []).map((a) => ({
        name: attributeLabel(a.name ?? ''),
        values: [...(a.values ?? []).map((v) => (typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v))), ...(a.repeatedEnumValue?.setValues ?? []), ...(a.uriValues ?? []).map((u) => u.uri ?? '')].filter(Boolean),
      })),
      services: (location.serviceItems ?? []).map((s) => s.freeFormServiceItem?.label?.displayName ?? s.structuredServiceItem?.description ?? s.structuredServiceItem?.serviceTypeId ?? '').filter(Boolean),
      mapsUri: location.metadata?.mapsUri ?? mapping.mapsUri,
      placeId: location.metadata?.placeId ?? mapping.placeId,
      syncedAt: syncedAt.toISOString(),
      stale,
    };
  }

  async profile(auth: BusinessAuthContext): Promise<GoogleProfile & { stale: string | null }> {
    const mapping = await this.core.mappingFor(auth.businessId, auth.activeLocationId);
    try {
      const { location, attributes } = await this.core.withGoogle(auth.businessId, ({ connection, token }) => this.refreshSnapshot(connection, token, mapping));
      return this.profileView(mapping, location, attributes, new Date(), null);
    } catch (error) {
      // Google unreachable or refusing: show the last copy, saying so (never for "not connected / reconnect").
      const snapshot = mapping.profileSnapshot as { location?: GLocation; attributes?: GAttributes } | null;
      if (error instanceof GoogleApiError && snapshot?.location && mapping.profileSyncedAt && error.code !== 'GOOGLE_RECONNECT_REQUIRED') {
        return this.profileView(mapping, snapshot.location, snapshot.attributes ?? {}, mapping.profileSyncedAt, `Google could not be reached just now (${error.message}). Showing the copy from the last synchronization.`);
      }
      asHttp(error);
    }
  }

  async updateProfile(auth: BusinessAuthContext, body: UpdateGoogleProfileBody, actor: AuditActor): Promise<GoogleProfile & { stale: string | null; validated?: boolean }> {
    const mapping = await this.core.mappingFor(auth.businessId, auth.activeLocationId);
    const patch: GLocation = {};
    const mask: string[] = [];
    if (body.title !== undefined) {
      patch.title = body.title;
      mask.push('title');
    }
    if (body.description !== undefined) {
      patch.profile = { description: body.description ?? '' };
      mask.push('profile.description');
    }
    if (body.primaryPhone !== undefined) {
      patch.phoneNumbers = { primaryPhone: body.primaryPhone ?? '' };
      mask.push('phoneNumbers.primaryPhone');
    }
    if (body.websiteUri !== undefined) {
      patch.websiteUri = body.websiteUri ?? '';
      mask.push('websiteUri');
    }
    if (body.address !== undefined) {
      patch.storefrontAddress = { ...body.address, addressLines: body.address.addressLines.map((l) => l.trim()).filter(Boolean) };
      mask.push('storefrontAddress');
    }
    if (body.openingDate !== undefined) {
      patch.openInfo = body.openingDate ? { openingDate: toGDate(body.openingDate) } : {};
      mask.push('openInfo.openingDate');
    }
    if (mask.length === 0) throw new BadRequestException('Change at least one field.');
    await this.core
      .withGoogle(auth.businessId, ({ token }) =>
        this.core.client.call(token, 'PATCH', 'businessInformation', `/v1/${mapping.googleLocationName}`, { query: { updateMask: mask.join(','), ...(body.validateOnly ? { validateOnly: true } : {}) }, body: patch }),
      )
      .catch(asHttp);
    if (body.validateOnly) return { ...(await this.profile(auth)), validated: true };
    await this.audit.record({ ...actor, action: 'google_business.profile_updated', businessId: auth.businessId, locationId: mapping.locationId, entityType: 'GoogleBusinessLocation', entityId: mapping.id, metadata: { fields: mask } });
    return this.profile(auth);
  }

  async maps(auth: BusinessAuthContext): Promise<GoogleMapsView> {
    const mapping = await this.core.mappingFor(auth.businessId, auth.activeLocationId);
    const snapshot = (mapping.profileSnapshot as { location?: GLocation } | null)?.location ?? null;
    const key = this.config.get('GOOGLE_MAPS_API_KEY', { infer: true });
    // Maps Embed API "place" mode with the place id (a browser key restricted to CloudMyHotel's domain, by design public).
    const embedUrl = key && mapping.placeId ? `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(key)}&q=place_id:${encodeURIComponent(mapping.placeId)}` : null;
    return {
      mapping: mappingView(mapping),
      address: snapshot ? addressText(addressFromGoogle(snapshot)) : null,
      primaryPhone: snapshot?.phoneNumbers?.primaryPhone ?? null,
      websiteUri: snapshot?.websiteUri ?? null,
      mapsUri: mapping.mapsUri,
      placeId: mapping.placeId,
      latitude: mapping.latitude === null ? null : Number(mapping.latitude),
      longitude: mapping.longitude === null ? null : Number(mapping.longitude),
      embedUrl,
      syncedAt: mapping.profileSyncedAt?.toISOString() ?? null,
    };
  }

  async refreshMaps(auth: BusinessAuthContext): Promise<GoogleMapsView> {
    const mapping = await this.core.mappingFor(auth.businessId, auth.activeLocationId);
    await this.core.withGoogle(auth.businessId, ({ connection, token }) => this.refreshSnapshot(connection, token, mapping)).catch(asHttp);
    return this.maps(auth);
  }

  // ───────────── Hours ─────────────

  async hours(auth: BusinessAuthContext): Promise<GoogleHours & { syncedAt: string }> {
    const profile = await this.profile(auth);
    return { ...profile.hours, syncedAt: profile.syncedAt };
  }

  async saveHours(auth: BusinessAuthContext, body: SaveGoogleHoursBody, actor: AuditActor): Promise<GoogleHours & { syncedAt: string }> {
    const problems: string[] = [];
    if (body.regular) {
      const days = new Set(body.regular.map((d) => d.day));
      if (days.size !== body.regular.length) problems.push('Each weekday may appear once.');
      for (const day of body.regular) if (!day.closed) problems.push(...googlePeriodProblems(day.periods).map((p) => `${day.day}: ${p}`));
      for (const day of body.regular) if (!day.closed && day.periods.length === 0) problems.push(`${day.day}: add opening hours or mark it closed.`);
    }
    const dates = new Set(body.special.map((d) => d.date));
    if (dates.size !== body.special.length) problems.push('Each special date may appear once.');
    for (const day of body.special) {
      if (!day.closed && day.periods.length === 0) problems.push(`${day.date}: add hours or mark it closed.`);
      if (!day.closed) problems.push(...googlePeriodProblems(day.periods).map((p) => `${day.date}: ${p}`));
    }
    if (problems.length) throw new BadRequestException(problems.slice(0, 10));
    const mapping = await this.core.mappingFor(auth.businessId, auth.activeLocationId);
    const patch: GLocation = { regularHours: body.regular ? regularHoursToGoogle(body.regular) : undefined, specialHours: specialHoursToGoogle(body.special), openInfo: { status: body.openStatus } };
    await this.core
      .withGoogle(auth.businessId, ({ token }) => this.core.client.call(token, 'PATCH', 'businessInformation', `/v1/${mapping.googleLocationName}`, { query: { updateMask: 'regularHours,specialHours,openInfo.status' }, body: patch }))
      .catch(asHttp);
    await this.audit.record({ ...actor, action: 'google_business.hours_updated', businessId: auth.businessId, locationId: mapping.locationId, entityType: 'GoogleBusinessLocation', entityId: mapping.id, metadata: { openStatus: body.openStatus, specialDays: body.special.length } });
    return this.hours(auth);
  }

  // ───────────── Lodging ─────────────

  private lodgingView(lodging: Record<string, unknown>): GoogleLodgingView {
    const policies = (lodging.policies ?? {}) as { checkinTime?: GTime; checkoutTime?: GTime };
    return {
      checkinTime: policies.checkinTime ? timeText(policies.checkinTime) : null,
      checkoutTime: policies.checkoutTime ? timeText(policies.checkoutTime) : null,
      groups: lodgingGroups(lodging),
      updateTime: ((lodging.metadata ?? {}) as { updateTime?: string }).updateTime ?? null,
    };
  }

  async lodging(auth: BusinessAuthContext): Promise<GoogleLodgingView> {
    const mapping = await this.core.mappingFor(auth.businessId, auth.activeLocationId);
    const lodging = await this.core
      .withGoogle(auth.businessId, ({ token }) => this.core.client.call<Record<string, unknown>>(token, 'GET', 'lodging', `/v1/${mapping.googleLocationName}/lodging`, { query: { readMask: '*' } }))
      .catch(asHttp);
    return this.lodgingView(lodging);
  }

  async saveLodging(auth: BusinessAuthContext, body: SaveGoogleLodgingBody, actor: AuditActor): Promise<GoogleLodgingView> {
    const mapping = await this.core.mappingFor(auth.businessId, auth.activeLocationId);
    const policies: { checkinTime?: GTime; checkoutTime?: GTime } = {};
    if (body.checkinTime) policies.checkinTime = toGTime(body.checkinTime);
    if (body.checkoutTime) policies.checkoutTime = toGTime(body.checkoutTime);
    const name = `${mapping.googleLocationName}/lodging`;
    const lodging = await this.core
      .withGoogle(auth.businessId, ({ token }) =>
        this.core.client.call<Record<string, unknown>>(token, 'PATCH', 'lodging', `/v1/${name}`, { query: { updateMask: 'policies.checkinTime,policies.checkoutTime' }, body: { name, policies } }),
      )
      .catch(asHttp);
    await this.audit.record({ ...actor, action: 'google_business.lodging_updated', businessId: auth.businessId, locationId: mapping.locationId, entityType: 'GoogleBusinessLocation', entityId: mapping.id, metadata: { ...body } });
    return this.lodgingView(lodging);
  }
}
