// Food & Services endpoints of a stay, always for the active location from the session (owner request 2026-11-20).
// Permissions (docs/permissions.md): seeing and adding charges need "billing.manage" (Admin, Manager, Receptionist), the
// same permission as additional charges at checkout; editing and voiding need "billing.editCharges" (Admin, Manager).
import { Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { SESSION_COOKIES, type StayServicesPanel } from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { businessUserActor } from '../common/tenancy/property-scope.js';
import { locationScope } from '../common/tenancy/tenant-scope.js';
import type { ReservationAccess } from '../reservations/reservations.service.js';
import { CreateStayServiceChargeDto, UpdateStayServiceChargeDto, VoidStayServiceChargeDto } from './dto/stay-service.dto.js';
import { StayServicesService } from './stay-services.service.js';

// Business, active location, and role from the session.
function access(auth: BusinessAuthContext): ReservationAccess {
  return { ...locationScope(auth), role: auth.role, permissions: auth.permissions };
}

// Restaurant bills, food orders, and services of a stay.
@ApiTags('check-out')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@Controller('check-out/stays/:stayId/services')
export class StayServicesController {
  constructor(private readonly services: StayServicesService) {}

  // The stay's charges.
  @Get()
  @RequirePermissions('billing.manage')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Food & Services charges of a stay' })
  panel(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('stayId', ParseUUIDPipe) stayId: string): Promise<StayServicesPanel> {
    return this.services.panel(access(auth), stayId);
  }

  // Adds a restaurant bill, food order, or service to a guest in house.
  @Post()
  @RequirePermissions('billing.manage')
  @ApiOperation({ summary: 'Add a Food & Services charge to a guest in house' })
  add(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('stayId', ParseUUIDPipe) stayId: string, @Body() body: CreateStayServiceChargeDto, @Req() req: Request): Promise<StayServicesPanel> {
    return this.services.add(access(auth), stayId, body, businessUserActor(auth, getClientMeta(req)));
  }

  // Edits an unpaid charge.
  @Patch(':chargeId')
  @RequirePermissions('billing.manage', 'billing.editCharges')
  @ApiOperation({ summary: 'Edit an unpaid Food & Services charge' })
  update(
    @CurrentBusinessUser() auth: BusinessAuthContext,
    @Param('stayId', ParseUUIDPipe) stayId: string,
    @Param('chargeId', ParseUUIDPipe) chargeId: string,
    @Body() body: UpdateStayServiceChargeDto,
    @Req() req: Request,
  ): Promise<StayServicesPanel> {
    return this.services.update(access(auth), stayId, chargeId, body, businessUserActor(auth, getClientMeta(req)));
  }

  // Voids an unpaid charge with a reason.
  @Post(':chargeId/void')
  @HttpCode(200)
  @RequirePermissions('billing.manage', 'billing.editCharges')
  @ApiOperation({ summary: 'Void an unpaid Food & Services charge' })
  void(
    @CurrentBusinessUser() auth: BusinessAuthContext,
    @Param('stayId', ParseUUIDPipe) stayId: string,
    @Param('chargeId', ParseUUIDPipe) chargeId: string,
    @Body() body: VoidStayServiceChargeDto,
    @Req() req: Request,
  ): Promise<StayServicesPanel> {
    return this.services.void(access(auth), stayId, chargeId, body, businessUserActor(auth, getClientMeta(req)));
  }
}
