// Routes of business onboarding (owner request 2026-12-18): the public registration form (rate limited per IP like the
// Contact us form) and the Super Admin's review, setup, approval, rejection, and activation.
import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import type { BusinessActivationResult, BusinessApplicationCounts, BusinessApplicationDetail, BusinessApplicationRow, Paginated } from '@hms/shared';
import type { SuperAdminAuthContext } from '../auth/auth-context.js';
import { CurrentSuperAdmin } from '../auth/decorators/auth.decorators.js';
import { BusinessesModule } from '../businesses/businesses.module.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { LocationsModule } from '../locations/locations.module.js';
import { ReferralsModule } from '../referrals/referrals.module.js';
import { RoomTypesModule } from '../room-types/room-types.module.js';
import { SuperAdminSessionGuard } from '../super-admin/auth/super-admin-session.guard.js';
import { superAdminActor } from '../super-admin/super-admin-audit.js';
import { UsersModule } from '../users/users.module.js';
import { ApplicationListQueryDto, RejectApplicationDto, ReviewApplicationDto, SaveSetupDto, SubmitBusinessApplicationDto } from './business-onboarding.dto.js';
import { BusinessOnboardingService } from './business-onboarding.service.js';

@ApiTags('public business onboarding')
@UseGuards(ThrottlerGuard)
@Controller('public')
export class PublicBusinessOnboardingController {
  constructor(private readonly onboarding: BusinessOnboardingService) {}

  @Post('business-applications')
  @HttpCode(201)
  @ApiOperation({ summary: 'Register a business (saved for the Super Admin to review)' })
  submit(@Body() body: SubmitBusinessApplicationDto, @Req() req: Request): Promise<{ referenceNumber: string }> {
    return this.onboarding.submit(body, getClientMeta(req));
  }
}

@ApiTags('super admin business onboarding')
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin/business-applications')
export class SuperAdminBusinessOnboardingController {
  constructor(private readonly onboarding: BusinessOnboardingService) {}

  private actor(auth: SuperAdminAuthContext, req: Request) {
    return superAdminActor(auth, getClientMeta(req));
  }

  @Get()
  @ApiOperation({ summary: 'Business registrations (filter by status, search), with counts per status' })
  list(@Query() query: ApplicationListQueryDto): Promise<Paginated<BusinessApplicationRow> & { counts: BusinessApplicationCounts }> {
    return this.onboarding.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One business registration' })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<BusinessApplicationDetail> {
    return this.onboarding.get(id);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a registration that did not become a business' })
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<void> {
    return this.onboarding.remove(id, this.actor(auth, req));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Set In review / On hold / New, or the internal remarks' })
  review(@Param('id', ParseUUIDPipe) id: string, @Body() body: ReviewApplicationDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<BusinessApplicationDetail> {
    return this.onboarding.review(id, body, this.actor(auth, req));
  }

  @Put(':id/setup')
  @ApiOperation({ summary: 'Save the setup that activation will create' })
  setup(@Param('id', ParseUUIDPipe) id: string, @Body() body: SaveSetupDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<BusinessApplicationDetail> {
    return this.onboarding.saveSetup(id, body, this.actor(auth, req));
  }

  @Post(':id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve (needs a saved setup)' })
  approve(@Param('id', ParseUUIDPipe) id: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<BusinessApplicationDetail> {
    return this.onboarding.approve(id, this.actor(auth, req));
  }

  @Post(':id/unapprove')
  @HttpCode(200)
  @ApiOperation({ summary: 'Back to review (before activation)' })
  unapprove(@Param('id', ParseUUIDPipe) id: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<BusinessApplicationDetail> {
    return this.onboarding.unapprove(id, this.actor(auth, req));
  }

  @Post(':id/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reject with a reason' })
  reject(@Param('id', ParseUUIDPipe) id: string, @Body() body: RejectApplicationDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<BusinessApplicationDetail> {
    return this.onboarding.reject(id, body, this.actor(auth, req));
  }

  @Post(':id/reopen')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reopen a rejected registration' })
  reopen(@Param('id', ParseUUIDPipe) id: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<BusinessApplicationDetail> {
    return this.onboarding.reopen(id, this.actor(auth, req));
  }

  @Post(':id/activate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Create the business, location, room types, and Admin login (returns the one-time temporary password)' })
  activate(@Param('id', ParseUUIDPipe) id: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<BusinessActivationResult> {
    return this.onboarding.activate(id, this.actor(auth, req));
  }
}

@Module({
  imports: [ReferralsModule, BusinessesModule, LocationsModule, RoomTypesModule, UsersModule],
  controllers: [PublicBusinessOnboardingController, SuperAdminBusinessOnboardingController],
  providers: [BusinessOnboardingService],
})
export class BusinessOnboardingModule {}
