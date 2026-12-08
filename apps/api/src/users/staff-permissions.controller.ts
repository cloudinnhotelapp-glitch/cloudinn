// Staff Permissions (/api/v1/staff-permissions) for the business Admin (owner request 2026-12-05: "Business admin also set
// permissions for their each staffs"): lists the active location's Managers and Receptionists and sets one user's
// permissions, within the permissions the Admin holds. Changes apply at the user's next request and are audited.
import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { SESSION_COOKIES, type StaffPermissionsList, type StaffPermissionsUser } from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { BusinessUsersService } from './business-users.service.js';
import { SetUserPermissionsDto } from './dto/business-user.dto.js';

// Admin-only routes of the active location.
@ApiTags('staff permissions')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@RequirePermissions('staffPermissions.manage')
@Controller('staff-permissions')
export class StaffPermissionsController {
  constructor(private readonly users: BusinessUsersService) {}

  // Lists the Managers and Receptionists, and what the Admin may change.
  @Get()
  @ApiOperation({ summary: 'Managers and Receptionists of the active location, with their permissions' })
  list(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<StaffPermissionsList> {
    return this.users.listStaffPermissions(auth);
  }

  // Sets one user's permissions.
  @Put(':userId')
  @ApiOperation({ summary: 'Set the permissions of one Manager or Receptionist' })
  set(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('userId', ParseUUIDPipe) userId: string, @Body() body: SetUserPermissionsDto, @Req() req: Request): Promise<StaffPermissionsUser> {
    return this.users.setStaffPermissions(auth, userId, body, getClientMeta(req));
  }
}
