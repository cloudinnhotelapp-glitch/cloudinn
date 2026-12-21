// Archived lists and "Delete permanently" (owner request 2026-11-27).
//   /api/v1/super-admin/archived                           Super Admin: businesses, locations, business users, floors,
//                                                          room types, rooms
//   /api/v1/archived                                       hotel: employees (staff.manage), advertisements (ads.delete),
//                                                          deleted reservations (reservations.delete) of the active location
//   GET    …/:kind/:id/purge-check                         what "Delete permanently" would remove, or why it cannot
//   DELETE …/:kind/:id                                     delete permanently; hotel users also need archive.purge (Admins)
// `kind` is the URL segment from ARCHIVED_KIND_PATHS (businesses, locations, business-users, floors, room-types, rooms,
// employees, advertisements, reservations).
import { Controller, Delete, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import {
  ARCHIVED_KINDS,
  archivedKindFromPath,
  BUSINESS_ARCHIVED_KINDS,
  SESSION_COOKIES,
  type ArchivedKind,
  type ArchivedList,
  type DeletionCheck,
  type DeletionResult,
  type Permission,
} from '@hms/shared';
import type { BusinessAuthContext, SuperAdminAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, CurrentSuperAdmin, RequireActiveLocation } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { businessPropertyScope, businessUserActor } from '../common/tenancy/property-scope.js';
import { SuperAdminSessionGuard } from '../super-admin/auth/super-admin-session.guard.js';
import { superAdminActor } from '../super-admin/super-admin-audit.js';
import { ArchivedListService } from './archived-list.service.js';
import { PurgeService, type PurgeScope } from './purge.service.js';

// Query of the Archived list.
export class ArchivedListQueryDto {
  @IsOptional()
  @IsIn([...ARCHIVED_KINDS], { message: 'Choose a valid kind of record.' })
  kind?: ArchivedKind;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value))
  search?: string;

  // Super Admin only (ignored in the hotel list, which is always the active location): one business or location.
  @IsOptional()
  @IsUUID('all', { message: 'Choose a valid business.' })
  businessId?: string;

  @IsOptional()
  @IsUUID('all', { message: 'Choose a valid location.' })
  locationId?: string;
}

// The kind named by a URL segment, or 404.
function kindOf(path: string): ArchivedKind {
  const kind = archivedKindFromPath(path);
  if (!kind) throw new NotFoundException('Not found.');
  return kind;
}

// What a hotel user must hold to see (and delete) each kind in their Archived list.
const BUSINESS_KIND_PERMISSIONS: Record<(typeof BUSINESS_ARCHIVED_KINDS)[number], Permission> = {
  EMPLOYEE: 'staff.manage',
  ADVERTISEMENT: 'ads.delete',
  RESERVATION: 'reservations.delete',
  PAYOUT: 'payouts.manage',
  GUEST: 'guests.delete',
};

// The kinds a hotel user may see.
function visibleKinds(auth: BusinessAuthContext): ArchivedKind[] {
  return BUSINESS_ARCHIVED_KINDS.filter((kind) => auth.permissions.includes(BUSINESS_KIND_PERMISSIONS[kind]));
}

// Refuses a kind the hotel user may not see (403), and permanent deletion without archive.purge.
function assertBusinessAccess(auth: BusinessAuthContext, kind: ArchivedKind, purge: boolean): void {
  if (!visibleKinds(auth).includes(kind)) throw new ForbiddenException('You do not have permission to do this.');
  if (purge && !auth.permissions.includes('archive.purge')) throw new ForbiddenException('Only Admins can delete archived records permanently.');
}

// The Super Admin's Archived list.
@ApiTags('super-admin archived')
@ApiCookieAuth(SESSION_COOKIES.superAdmin.session)
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin/archived')
export class SuperAdminArchiveController {
  constructor(
    private readonly lists: ArchivedListService,
    private readonly purges: PurgeService,
  ) {}

  // Lists archived records, newest first.
  @Get()
  @ApiOperation({ summary: 'List archived businesses, locations, users, floors, room types, and rooms' })
  list(@Query() query: ArchivedListQueryDto): Promise<ArchivedList> {
    return this.lists.platform(query);
  }

  // Says what "Delete permanently" would remove.
  @Get(':kind/:id/purge-check')
  @ApiOperation({ summary: 'Check what deleting an archived record permanently would remove' })
  check(@Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string): Promise<DeletionCheck> {
    return this.purges.check(PLATFORM, kindOf(kind), id);
  }

  // Deletes an archived record permanently.
  @Delete(':kind/:id')
  @ApiOperation({ summary: 'Delete an archived record permanently' })
  purge(@Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<DeletionResult> {
    return this.purges.purge(PLATFORM, kindOf(kind), id, superAdminActor(auth, getClientMeta(req)));
  }
}

// The Super Admin's purge scope.
const PLATFORM: PurgeScope = { kind: 'platform' };

// A hotel's Archived list (active location).
@ApiTags('archived')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@Controller('archived')
export class ArchiveController {
  constructor(
    private readonly lists: ArchivedListService,
    private readonly purges: PurgeService,
  ) {}

  // Lists the archived records the user may see, newest first.
  @Get()
  @ApiOperation({ summary: 'List archived employees, advertisements, and deleted reservations' })
  list(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: ArchivedListQueryDto): Promise<ArchivedList> {
    const kinds = visibleKinds(auth);
    if (kinds.length === 0) throw new ForbiddenException('You do not have permission to do this.');
    return this.lists.business({ ...businessPropertyScope(auth), kinds }, { kind: query.kind, search: query.search });
  }

  // Says what "Delete permanently" would remove.
  @Get(':kind/:id/purge-check')
  @ApiOperation({ summary: 'Check what deleting an archived record permanently would remove' })
  check(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string): Promise<DeletionCheck> {
    const found = kindOf(kind);
    assertBusinessAccess(auth, found, false);
    return this.purges.check(scopeOf(auth), found, id);
  }

  // Deletes an archived record permanently (Admins only).
  @Delete(':kind/:id')
  @ApiOperation({ summary: 'Delete an archived record permanently' })
  purge(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request): Promise<DeletionResult> {
    const found = kindOf(kind);
    assertBusinessAccess(auth, found, true);
    return this.purges.purge(scopeOf(auth), found, id, businessUserActor(auth, getClientMeta(req)));
  }
}

// The hotel's purge scope (business and active location).
function scopeOf(auth: BusinessAuthContext): PurgeScope {
  return { kind: 'business', ...businessPropertyScope(auth) };
}
