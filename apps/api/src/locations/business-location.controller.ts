// The active location's details for business Admins, shown and edited in Settings (owner request 2026-11-24).
// Permission "location.manage" (Admins only, docs/permissions.md). The location always comes from the server-side
// session, never from the request, so an Admin can only edit the location they are working in.
import { Body, Controller, Get, Header, Patch, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { SESSION_COOKIES, type BusinessLocationSettings } from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { businessPropertyScope, businessUserActor } from '../common/tenancy/property-scope.js';
import { UpdateBusinessLocationDto } from './dto/business-location.dto.js';
import { LocationsService } from './locations.service.js';

// Read and edit the active location's details.
@ApiTags('location')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@RequirePermissions('location.manage')
@Controller('location')
export class BusinessLocationController {
  constructor(private readonly locations: LocationsService) {}

  // The active location's details.
  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: "The active location's details" })
  get(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<BusinessLocationSettings> {
    return this.locations.getForBusiness(businessPropertyScope(auth));
  }

  // Edits the active location's details (name, address, phone, tax rate, check-in/out times, ID rule, feedback link).
  @Patch()
  @ApiOperation({ summary: "Edit the active location's details" })
  update(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: UpdateBusinessLocationDto, @Req() req: Request): Promise<BusinessLocationSettings> {
    return this.locations.updateForBusiness(businessPropertyScope(auth), body, businessUserActor(auth, getClientMeta(req)));
  }
}
