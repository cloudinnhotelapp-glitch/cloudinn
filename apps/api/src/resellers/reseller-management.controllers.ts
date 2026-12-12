// HTTP endpoints of the Reseller Management System (owner request 2026-12-11):
// - /api/v1/super-admin/subscription-pricing, /super-admin/subscriptions/:businessId/locations, /super-admin/resellers/
//   packages|location-requests|commissions/:id/paid: Super Admin session only (only the Super Admin sets prices, GST,
//   packages and commissions, and records payments).
// - /api/v1/public/subscription-pricing: the prices in force, for the public referral form.
// - /api/v1/reseller/*: the signed-in reseller's own summary, businesses, Add Location requests, and packages; every query
//   is limited to that reseller.
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import {
  RESELLER_APPLICATION_STATUSES,
  SESSION_COOKIES,
  type AllocatableLocation,
  type BusinessLocationSubscriptions,
  type CurrentSubscriptionPricing,
  type RecordLocationPaymentResult,
  type ResellerLocationRequestRow,
  type ResellerOwnSummary,
  type ResellerPackagePurchaseView,
  type ResellerPackageView,
  type ResellerReferredBusiness,
  type SubscriptionBillingSettings,
  type SubscriptionPriceRow,
} from '@hms/shared';
import type { ResellerAuthContext, SuperAdminAuthContext } from '../auth/auth-context.js';
import { CurrentSuperAdmin } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { SuperAdminSessionGuard } from '../super-admin/auth/super-admin-session.guard.js';
import { superAdminActor } from '../super-admin/super-admin-audit.js';
import { CurrentReseller, ResellerSessionGuard } from './auth/reseller-session.guard.js';
import { LocationSubscriptionsService } from './location-subscriptions.service.js';
import { ResellerLocationRequestsService } from './reseller-location-requests.service.js';
import {
  AllocatePackageUnitDto,
  ApproveReferralDto,
  AssignResellerPackageDto,
  CancelPackagePurchaseDto,
  CreateLocationSubscriptionDto,
  CreateSubscriptionPriceDto,
  RecordLocationPaymentDto,
  RejectLocationRequestDto,
  SaveResellerPackageDto,
  SaveSubscriptionBillingDto,
  SubmitLocationRequestDto,
} from './reseller-management.dto.js';
import { ResellerMoneyService } from './reseller-money.service.js';
import { ResellerPackagesService } from './reseller-packages.service.js';
import { ResellerPortfolioService } from './reseller-portfolio.service.js';
import { MarkCommissionPaidDto } from './resellers.dto.js';
import { SubscriptionPricingService } from './subscription-pricing.service.js';

const actor = (auth: SuperAdminAuthContext, req: Request) => superAdminActor(auth, getClientMeta(req));
const status = (value: unknown) => (typeof value === 'string' && (RESELLER_APPLICATION_STATUSES as readonly string[]).includes(value) ? value : undefined);

// ───────────── Super Admin ─────────────

@ApiTags('super-admin reseller management')
@ApiCookieAuth(SESSION_COOKIES.superAdmin.session)
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin')
export class SuperAdminResellerManagementController {
  constructor(
    private readonly pricing: SubscriptionPricingService,
    private readonly locations: LocationSubscriptionsService,
    private readonly requests: ResellerLocationRequestsService,
    private readonly packages: ResellerPackagesService,
    private readonly money: ResellerMoneyService,
  ) {}

  @Get('subscription-pricing')
  @ApiOperation({ summary: 'Price per location history and the billing (GST) settings' })
  async pricingPage(): Promise<{ settings: SubscriptionBillingSettings; prices: SubscriptionPriceRow[] }> {
    return { settings: await this.pricing.settings(), prices: await this.pricing.history() };
  }

  @Post('subscription-pricing/prices')
  @ApiOperation({ summary: 'Add a price per location (takes over from its effective date; earlier prices are kept)' })
  addPrice(@Body() body: CreateSubscriptionPriceDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<SubscriptionPriceRow[]> {
    return this.pricing.create(body, actor(auth, req));
  }

  @Put('subscription-pricing/settings')
  @ApiOperation({ summary: 'Save the billing currency, default duration, and GST of location subscriptions' })
  saveSettings(@Body() body: SaveSubscriptionBillingDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<SubscriptionBillingSettings> {
    return this.pricing.saveSettings(body, actor(auth, req));
  }

  @Get('subscriptions/:businessId/locations')
  @ApiOperation({ summary: "Each location of a business with its location subscriptions" })
  locationSubscriptions(@Param('businessId', ParseUUIDPipe) businessId: string): Promise<BusinessLocationSubscriptions> {
    return this.locations.forBusiness(businessId);
  }

  @Post('subscriptions/:businessId/locations')
  @ApiOperation({ summary: "Create a location's next subscription (Pending until paid), priced from Subscription Pricing" })
  createLocationSubscription(@Param('businessId', ParseUUIDPipe) businessId: string, @Body() body: CreateLocationSubscriptionDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<BusinessLocationSubscriptions> {
    return this.locations.createForLocation(businessId, body, actor(auth, req));
  }

  @Post('subscriptions/:businessId/locations/payments')
  @ApiOperation({ summary: 'Record the payment of Pending location subscriptions (one payment per location, amounts from the server); activates them' })
  recordLocationPayment(@Param('businessId', ParseUUIDPipe) businessId: string, @Body() body: RecordLocationPaymentDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<RecordLocationPaymentResult> {
    return this.locations.recordPayment(businessId, body, actor(auth, req));
  }

  @Get('resellers/location-requests')
  @ApiOperation({ summary: 'Add Location requests' })
  locationRequests(@Query('status') value?: string): Promise<ResellerLocationRequestRow[]> {
    return this.requests.list(status(value));
  }

  @Post('resellers/location-requests/:requestId/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve an Add Location request: adds the locations to the same business and referral (Pending until paid)' })
  approveLocationRequest(@Param('requestId', ParseUUIDPipe) requestId: string, @Body() body: ApproveReferralDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerLocationRequestRow> {
    return this.requests.approve(requestId, body, actor(auth, req));
  }

  @Post('resellers/location-requests/:requestId/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reject an Add Location request' })
  rejectLocationRequest(@Param('requestId', ParseUUIDPipe) requestId: string, @Body() body: RejectLocationRequestDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerLocationRequestRow> {
    return this.requests.reject(requestId, body, actor(auth, req));
  }

  @Post('resellers/commissions/:commissionId/paid')
  @HttpCode(204)
  @ApiOperation({ summary: 'Mark an approved commission paid, with the payout details' })
  markPaid(@Param('commissionId', ParseUUIDPipe) commissionId: string, @Body() body: MarkCommissionPaidDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<void> {
    return this.money.markCommissionPaid(commissionId, body, actor(auth, req));
  }

  @Get('resellers/packages')
  @ApiOperation({ summary: 'Reseller packages' })
  packageList(): Promise<ResellerPackageView[]> {
    return this.packages.packages();
  }

  @Post('resellers/packages')
  @ApiOperation({ summary: 'Create a reseller package' })
  createPackage(@Body() body: SaveResellerPackageDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerPackageView[]> {
    return this.packages.savePackage(null, body, actor(auth, req));
  }

  @Put('resellers/packages/:packageId')
  @ApiOperation({ summary: 'Edit a reseller package (packages already bought keep their terms)' })
  updatePackage(@Param('packageId', ParseUUIDPipe) packageId: string, @Body() body: SaveResellerPackageDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerPackageView[]> {
    return this.packages.savePackage(packageId, body, actor(auth, req));
  }

  @Get('resellers/package-purchases')
  @ApiOperation({ summary: 'Packages assigned to resellers, with units used and left' })
  purchases(@Query('resellerId') resellerId?: string): Promise<ResellerPackagePurchaseView[]> {
    return this.packages.purchases(resellerId && /^[0-9a-f-]{36}$/i.test(resellerId) ? resellerId : undefined);
  }

  @Post('resellers/package-purchases')
  @ApiOperation({ summary: 'Assign a package to a reseller (records the purchase)' })
  assign(@Body() body: AssignResellerPackageDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerPackagePurchaseView> {
    return this.packages.assign(body, actor(auth, req));
  }

  @Post('resellers/package-purchases/:purchaseId/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: "Cancel a purchase's unused units" })
  cancel(@Param('purchaseId', ParseUUIDPipe) purchaseId: string, @Body() body: CancelPackagePurchaseDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerPackagePurchaseView> {
    return this.packages.cancel(purchaseId, body, actor(auth, req));
  }

  @Get('resellers/accounts/:resellerId/allocatable-locations')
  @ApiOperation({ summary: "Locations of a reseller's referred businesses that a package unit can activate" })
  allocatable(@Param('resellerId', ParseUUIDPipe) resellerId: string): Promise<AllocatableLocation[]> {
    return this.packages.allocatable(resellerId);
  }

  @Post('resellers/package-allocations')
  @ApiOperation({ summary: 'Use a package unit for a location (activates its subscription without a payment)' })
  allocate(@Body() body: AllocatePackageUnitDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerPackagePurchaseView> {
    return this.packages.allocate(body, { kind: 'super-admin', actor: actor(auth, req) });
  }
}

// ───────────── Public ─────────────

@ApiTags('public resellers')
@UseGuards(ThrottlerGuard)
@Controller('public')
export class PublicSubscriptionPricingController {
  constructor(private readonly pricing: SubscriptionPricingService) {}

  @Get('subscription-pricing')
  @ApiOperation({ summary: 'The price per location in force for each duration, and the GST, for the referral form' })
  current(): Promise<CurrentSubscriptionPricing> {
    return this.pricing.current();
  }
}

// ───────────── Reseller app ─────────────

@ApiTags('reseller')
@ApiCookieAuth(SESSION_COOKIES.reseller.session)
@UseGuards(ResellerSessionGuard)
@Controller('reseller')
export class ResellerManagementPortalController {
  constructor(
    private readonly pricing: SubscriptionPricingService,
    private readonly portfolio: ResellerPortfolioService,
    private readonly requests: ResellerLocationRequestsService,
    private readonly packages: ResellerPackagesService,
  ) {}

  @Get('subscription-pricing')
  @ApiOperation({ summary: 'The price per location in force for each duration, and the GST' })
  current(): Promise<CurrentSubscriptionPricing> {
    return this.pricing.current();
  }

  @Get('summary')
  @ApiOperation({ summary: "The reseller's type, coupons, businesses, locations, commissions, and package balance" })
  summary(@CurrentReseller() auth: ResellerAuthContext): Promise<ResellerOwnSummary> {
    return this.portfolio.summary(auth.resellerId);
  }

  @Get('businesses')
  @ApiOperation({ summary: "The reseller's referred businesses with each location's standing and commissions" })
  businesses(@CurrentReseller() auth: ResellerAuthContext): Promise<ResellerReferredBusiness[]> {
    return this.portfolio.businesses(auth.resellerId);
  }

  @Post('businesses/:businessId/location-requests')
  @ApiOperation({ summary: 'Ask to add locations to a referred business (same referral; Pending Review)' })
  addLocations(@CurrentReseller() auth: ResellerAuthContext, @Param('businessId', ParseUUIDPipe) businessId: string, @Body() body: SubmitLocationRequestDto, @Req() req: Request): Promise<ResellerLocationRequestRow> {
    return this.requests.submit(auth.resellerId, businessId, body, getClientMeta(req));
  }

  @Get('location-requests')
  @ApiOperation({ summary: "The reseller's own Add Location requests" })
  locationRequests(@CurrentReseller() auth: ResellerAuthContext): Promise<ResellerLocationRequestRow[]> {
    return this.requests.list(undefined, auth.resellerId);
  }

  @Get('packages')
  @ApiOperation({ summary: "The reseller's packages with units used and left" })
  ownPackages(@CurrentReseller() auth: ResellerAuthContext): Promise<ResellerPackagePurchaseView[]> {
    return this.packages.purchases(auth.resellerId);
  }

  @Get('packages/allocatable-locations')
  @ApiOperation({ summary: 'Locations of the reseller’s businesses that a unit can activate' })
  allocatable(@CurrentReseller() auth: ResellerAuthContext): Promise<AllocatableLocation[]> {
    return this.packages.allocatable(auth.resellerId);
  }

  @Post('packages/allocations')
  @ApiOperation({ summary: 'Use one of the reseller’s own units for a location of their referred business' })
  allocate(@CurrentReseller() auth: ResellerAuthContext, @Body() body: AllocatePackageUnitDto, @Req() req: Request): Promise<ResellerPackagePurchaseView> {
    return this.packages.allocate(body, { kind: 'reseller', resellerId: auth.resellerId, meta: getClientMeta(req) });
  }
}
