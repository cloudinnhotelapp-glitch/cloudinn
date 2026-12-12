// Feature switches per business (owner request 2026-12-09: "Enable or disable individual features for each business
// through Super Admin"). Super Admin only. Older features are on until switched off (businesses.disabledFeatures); features
// added after 2026-12-12 are hidden until the Super Admin allows them (businesses.enabledFeatures; owner request
// 2026-12-12). The request still lists every feature to have off; the service stores each in the right list. Every
// business session drops the permissions of features that are off on its next request (BusinessAuthService), so the menus
// hide them and the API refuses them at once. Every change is audited with the features turned on and off.
import { Body, Controller, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Put, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsIn } from 'class-validator';
import type { Request } from 'express';
import { BUSINESS_FEATURES, BUSINESS_FEATURE_KEYS, businessFeatureOn, storedBusinessFeatures, type BusinessFeatureDefinition, type BusinessFeatureKey, type BusinessFeatures } from '@hms/shared';
import type { SuperAdminAuthContext } from '../auth/auth-context.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { CurrentSuperAdmin } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SuperAdminSessionGuard } from '../super-admin/auth/super-admin-session.guard.js';
import { superAdminActor, type SuperAdminActor } from '../super-admin/super-admin-audit.js';

// The features to have off (every other feature is on, new features included).
export class BusinessFeaturesDto {
  @ApiProperty({ enum: BUSINESS_FEATURE_KEYS, isArray: true, example: ['website', 'salary'] })
  @IsArray({ message: 'Send the list of features to switch off.' })
  @ArrayMaxSize(BUSINESS_FEATURE_KEYS.length)
  @IsIn(BUSINESS_FEATURE_KEYS, { each: true, message: 'Unknown feature.' })
  disabledFeatures!: BusinessFeatureKey[];
}

// The switches as the console shows them.
function toFeatures(businessId: string, disabled: readonly string[], enabled: readonly string[]): BusinessFeatures {
  return {
    businessId,
    features: BUSINESS_FEATURES.map((feature: BusinessFeatureDefinition & { key: BusinessFeatureKey }) => ({
      key: feature.key,
      label: feature.label,
      description: feature.description,
      enabled: businessFeatureOn(feature, disabled, enabled),
      shownByDefault: feature.shownByDefault === true,
    })),
  };
}

// The keys of the features that are off for a business.
function offKeys(disabled: readonly string[], enabled: readonly string[]): BusinessFeatureKey[] {
  return BUSINESS_FEATURES.filter((feature: BusinessFeatureDefinition) => !businessFeatureOn(feature, disabled, enabled)).map((feature) => feature.key);
}

@Injectable()
export class BusinessFeaturesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // The business's switches (archived businesses included, so their settings can be read).
  async get(businessId: string): Promise<BusinessFeatures> {
    const business = await this.prisma.business.findUnique({ where: { id: businessId }, select: { disabledFeatures: true, enabledFeatures: true } });
    if (!business) throw new NotFoundException('Business not found.');
    return toFeatures(businessId, business.disabledFeatures, business.enabledFeatures);
  }

  // Saves which features are off (older ones switched off, new ones not allowed); audited when something changed.
  async set(businessId: string, off: readonly BusinessFeatureKey[], actor: SuperAdminActor): Promise<BusinessFeatures> {
    const next = storedBusinessFeatures(off);
    const nextOff = offKeys(next.disabledFeatures, next.enabledFeatures);
    return this.prisma.$transaction(async (tx) => {
      const business = await tx.business.findUnique({ where: { id: businessId }, select: { disabledFeatures: true, enabledFeatures: true } });
      if (!business) throw new NotFoundException('Business not found.');
      const beforeOff = offKeys(business.disabledFeatures, business.enabledFeatures);
      const turnedOff = nextOff.filter((key) => !beforeOff.includes(key));
      const turnedOn = beforeOff.filter((key) => !nextOff.includes(key));
      if (turnedOff.length > 0 || turnedOn.length > 0) {
        await tx.business.update({ where: { id: businessId }, data: next });
        await this.audit.record({ ...actor, businessId, action: 'business.features_changed', entityType: 'Business', entityId: businessId, metadata: { turnedOff, turnedOn } }, tx);
      }
      return toFeatures(businessId, next.disabledFeatures, next.enabledFeatures);
    });
  }
}

@ApiTags('super admin business features')
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin/businesses/:businessId/features')
export class BusinessFeaturesController {
  constructor(private readonly features: BusinessFeaturesService) {}

  @Get()
  @ApiOperation({ summary: 'The business’s feature switches' })
  get(@Param('businessId', ParseUUIDPipe) businessId: string): Promise<BusinessFeatures> {
    return this.features.get(businessId);
  }

  @Put()
  @ApiOperation({ summary: 'Switch features on or off for the business (lists the ones to switch off)' })
  set(@Param('businessId', ParseUUIDPipe) businessId: string, @Body() body: BusinessFeaturesDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<BusinessFeatures> {
    return this.features.set(businessId, body.disabledFeatures, superAdminActor(auth, getClientMeta(req)));
  }
}

// Registers the feature switches.
@Module({ controllers: [BusinessFeaturesController], providers: [BusinessFeaturesService] })
export class BusinessFeaturesModule {}
