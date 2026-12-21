// Customer business onboarding (owner request 2026-12-18, "Customer Business Onboarding System integrated with the existing
// CloudMyHotel Super Admin platform").
// - Submit (public, rate limited, with a bot trap): saves the application with a reference number such as ONB-20261218-K7P2
//   and tells the Super Admins (the console bell). A valid referral code of a live referring business is kept.
// - Review (Super Admin): New → In review ↔ On hold, internal remarks; other applications and logins with the same email or
//   phone are shown. Reject (with a reason) or reopen.
// - Setup: the business, first location, room types, and Admin login that activation will create. Suggested from the form
//   until saved; checked with the same rules as the business, location, room type, and user pages.
// - Approve (needs a saved setup), then Activate: the platform's own services create the business (linked to the referral),
//   the location, the room types, and the Admin login with a one-time temporary password. Each created id is saved as it
//   goes, so an activation that stops part-way (for example an Admin email already in use) continues from there. A marker
//   stops two Super Admins activating the same application at once. Floors, rooms, and the subscription are then set up on
//   the existing pages. Every step is audited.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate, type ValidationError } from 'class-validator';
import { randomInt } from 'node:crypto';
import {
  BUSINESS_APPLICATION_STATUSES,
  PROPERTY_TYPE_LABELS,
  SUBSCRIPTION_PLAN_LABELS,
  type BusinessActivationResult,
  type BusinessApplicationCounts,
  type BusinessApplicationDetail,
  type BusinessApplicationMatch,
  type BusinessApplicationRow,
  type BusinessApplicationSetup,
  type BusinessApplicationStatus,
  type OnboardingModule,
  type OnboardingBranch,
  type OnboardingRoomType,
  type OnboardingUser,
  type Paginated,
  type PropertyType,
} from '@hms/shared';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { generateTemporaryPassword } from '../auth/password/temporary-password.js';
import { BusinessesService } from '../businesses/businesses.service.js';
import { CreateBusinessWithReferralDto } from '../businesses/dto/business.dto.js';
import { isUniqueViolation } from '../common/database/prisma-errors.js';
import type { ClientMeta } from '../common/http/client-meta.js';
import { pageArgs, toPage } from '../common/http/pagination.js';
import { superAdminPropertyScope } from '../common/tenancy/property-scope.js';
import type { BusinessApplication, Prisma } from '../generated/prisma/client.js';
import { CreateLocationDto } from '../locations/dto/location.dto.js';
import { LocationsService } from '../locations/locations.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ReferralProgramService } from '../referrals/referral-program.service.js';
import { notifySuperAdmins } from '../resellers/reseller-notifications.js';
import { CreateRoomTypeDto } from '../room-types/dto/room-type.dto.js';
import { RoomTypesService } from '../room-types/room-types.service.js';
import type { SuperAdminActor } from '../super-admin/super-admin-audit.js';
import { CreateBusinessUserDto } from '../users/dto/business-user.dto.js';
import { BusinessUsersService } from '../users/business-users.service.js';
import type { ApplicationListQueryDto, RejectApplicationDto, ReviewApplicationDto, SaveSetupDto, SubmitBusinessApplicationDto } from './business-onboarding.dto.js';

const INCLUDE = {
  referralCode: { select: { code: true, business: { select: { name: true } } } },
  reviewedBy: { select: { name: true } },
} satisfies Prisma.BusinessApplicationInclude;
type ApplicationRow = Prisma.BusinessApplicationGetPayload<{ include: typeof INCLUDE }>;

// Letters and digits that are never mistaken for each other.
const REF_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
// An activation marker older than this is treated as left over from a stopped activation.
const ACTIVATION_LOCK_MS = 5 * 60_000;
// Statuses in which the application can still be changed (setup, review).
const OPEN: BusinessApplicationStatus[] = ['SUBMITTED', 'IN_REVIEW', 'ON_HOLD', 'APPROVED'];

@Injectable()
export class BusinessOnboardingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly referrals: ReferralProgramService,
    private readonly businesses: BusinessesService,
    private readonly locations: LocationsService,
    private readonly roomTypes: RoomTypesService,
    private readonly users: BusinessUsersService,
  ) {}

  // Saves a registration from the public form. A filled-in bot trap is answered the same way without saving.
  async submit(dto: SubmitBusinessApplicationDto, meta: ClientMeta): Promise<{ referenceNumber: string }> {
    if (dto.website) return { referenceNumber: referenceNumber() };
    const problems: string[] = [];
    const normalType = (type: { name: string; rooms: number; rate: string; capacity?: number }) => ({ name: type.name, rooms: type.rooms, rate: Number(type.rate).toFixed(2), capacity: type.capacity ?? 2 });
    // Every location (branch) with its rooms (owner request 2026-12-18). The first one is also kept in the single-property
    // fields, which the suggested setup and activation use; older callers send those fields alone.
    const branches = (dto.branches ?? []).map((branch) => ({ name: branch.name, address: branch.address, rooms: branch.rooms, floors: branch.floors ?? null, roomTypes: (branch.roomTypes ?? []).map(normalType) }));
    const first = branches[0];
    const roomTypes = first ? first.roomTypes : (dto.roomTypes ?? []).map(normalType);
    const totalRooms = first ? branches.reduce((sum, branch) => sum + branch.rooms, 0) : dto.totalRooms;
    const checkRoomTypes = (types: { name: string; rooms: number }[], rooms: number, where: string) => {
      const inTypes = types.reduce((sum, type) => sum + type.rooms, 0);
      if (inTypes > rooms) problems.push(`${where}The room types add up to ${inTypes} rooms, more than the ${rooms} total rooms.`);
      const names = types.map((type) => type.name.toLowerCase());
      if (new Set(names).size !== names.length) problems.push(`${where}Each room type needs a different name.`);
    };
    if (first) branches.forEach((branch, i) => checkRoomTypes(branch.roomTypes, branch.rooms, branches.length > 1 ? `Location ${i + 1}: ` : ''));
    else checkRoomTypes(roomTypes, dto.totalRooms, '');
    const branchNames = branches.map((branch) => branch.name.toLowerCase());
    if (new Set(branchNames).size !== branchNames.length) problems.push('Each location needs a different name.');
    const users = dto.businessUsers ?? [];
    const userEmails = users.map((user) => user.email);
    if (new Set(userEmails).size !== userEmails.length) problems.push('Each user needs a different email.');
    if (dto.checkInTime && dto.checkInTime === dto.checkOutTime) problems.push('The check-in and check-out times must be different.');
    if (dto.goLiveDate && dto.goLiveDate < new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)) problems.push('The go-live date cannot be in the past.');
    if (problems.length > 0) throw new BadRequestException(problems);

    for (let attempt = 0; ; attempt++) {
      const reference = referenceNumber();
      try {
        await this.prisma.$transaction(async (tx) => {
          const code = dto.referralCode ? await this.referrals.findActiveCode(tx, dto.referralCode) : null;
          const created = await tx.businessApplication.create({
            data: {
              referenceNumber: reference,
              businessName: dto.businessName,
              legalName: dto.legalName ?? null,
              propertyType: dto.propertyType,
              gstin: dto.gstin ?? null,
              pan: dto.pan ?? null,
              ownerName: dto.ownerName,
              designation: dto.designation ?? null,
              email: dto.email,
              phone: dto.phone,
              whatsapp: dto.whatsapp ?? null,
              propertyName: first?.name ?? dto.propertyName ?? dto.businessName,
              addressLine: first?.address ?? dto.addressLine ?? null,
              city: dto.city,
              state: dto.state,
              postalCode: dto.postalCode ?? null,
              country: dto.country ?? 'India',
              propertyPhone: dto.propertyPhone ?? null,
              propertyEmail: dto.propertyEmail ?? null,
              websiteUrl: dto.websiteUrl ?? null,
              locationsCount: branches.length || (dto.locationsCount ?? 1),
              totalRooms,
              floors: first ? first.floors : (dto.floors ?? null),
              roomTypes,
              branches,
              businessUsers: users.map((user) => ({ name: user.name, email: user.email, role: user.role })),
              businessPhone: dto.businessPhone ?? null,
              stayTimingPolicy: dto.stayTimingPolicy ?? null,
              grcMode: dto.grcMode ?? null,
              grcPrefix: dto.grcMode === 'CUSTOM' ? (dto.grcPrefix ?? '') : null,
              grcStartNumber: dto.grcMode === 'CUSTOM' ? (dto.grcStartNumber ?? 1) : null,
              grcDigits: dto.grcMode === 'CUSTOM' ? (dto.grcDigits ?? 4) : null,
              checkInTime: dto.checkInTime ?? null,
              checkOutTime: dto.checkOutTime ?? null,
              gstRatePercent: dto.gstRatePercent ?? null,
              staffCount: dto.staffCount ?? null,
              hasRestaurant: dto.hasRestaurant ?? false,
              conferenceHalls: dto.conferenceHalls ?? 0,
              interestedPlan: dto.interestedPlan ?? null,
              modules: [...new Set(dto.modules ?? [])],
              goLiveDate: dto.goLiveDate ? new Date(`${dto.goLiveDate}T00:00:00Z`) : null,
              currentSoftware: dto.currentSoftware ?? null,
              notes: dto.notes ?? null,
              referralCodeId: code?.id ?? null,
              termsAcceptedAt: new Date(),
              ipAddress: meta.ipAddress?.slice(0, 64) ?? null,
              userAgent: meta.userAgent?.slice(0, 500) ?? null,
            },
          });
          const plan = dto.interestedPlan ? `, ${SUBSCRIPTION_PLAN_LABELS[dto.interestedPlan]} plan` : '';
          await notifySuperAdmins(tx, {
            title: 'New business registration',
            body: `${dto.businessName} (${PROPERTY_TYPE_LABELS[dto.propertyType]}, ${dto.city}, ${dto.totalRooms} rooms${plan}) registered: ${dto.ownerName}, ${dto.phone}. Reference ${reference}.`,
            link: `/super-admin/onboarding/${created.id}`,
          });
        });
        return { referenceNumber: reference };
      } catch (error) {
        // A reference number already in use (very unlikely): try another.
        if (isUniqueViolation(error) && attempt < 4) continue;
        throw error;
      }
    }
  }

  // Applications, newest first, filtered by status and a search over reference, names, phone, email, and city.
  async list(query: ApplicationListQueryDto): Promise<Paginated<BusinessApplicationRow> & { counts: BusinessApplicationCounts }> {
    const search: Prisma.BusinessApplicationWhereInput = query.search
      ? { OR: (['referenceNumber', 'businessName', 'ownerName', 'phone', 'email', 'city'] as const).map((key) => ({ [key]: { contains: query.search!, mode: 'insensitive' as const } })) }
      : {};
    const where: Prisma.BusinessApplicationWhereInput = { ...search, ...(query.status ? { status: query.status } : {}) };
    const [rows, total, grouped] = await this.prisma.$transaction([
      this.prisma.businessApplication.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...pageArgs(query) }),
      this.prisma.businessApplication.count({ where }),
      this.prisma.businessApplication.groupBy({ by: ['status'], where: search, _count: { _all: true }, orderBy: { status: 'asc' } }),
    ]);
    const counts = Object.fromEntries(BUSINESS_APPLICATION_STATUSES.map((status) => [status, 0])) as BusinessApplicationCounts;
    for (const group of grouped) counts[group.status] = (group._count as { _all: number })._all;
    return { ...toPage(rows.map(rowView), total, query), counts };
  }

  async get(id: string): Promise<BusinessApplicationDetail> {
    return this.detail(await this.findOrThrow(id));
  }

  // In review / On hold / back to New, and the internal remarks.
  async review(id: string, dto: ReviewApplicationDto, actor: SuperAdminActor): Promise<BusinessApplicationDetail> {
    const app = await this.findOrThrow(id);
    if (dto.status && !['SUBMITTED', 'IN_REVIEW', 'ON_HOLD'].includes(app.status)) {
      throw new ConflictException(app.status === 'APPROVED' ? 'Move an approved application back with “Back to review”.' : 'This application can no longer change status.');
    }
    const data: Prisma.BusinessApplicationUpdateInput = {
      ...(dto.status ? { status: dto.status } : {}),
      ...(dto.internalRemarks !== undefined ? { internalRemarks: dto.internalRemarks } : {}),
      reviewedAt: new Date(),
      reviewedBy: { connect: { id: actor.superAdminId! } },
    };
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.businessApplication.update({ where: { id }, data, include: INCLUDE });
      await this.record(tx, actor, 'business_application.reviewed', row, { from: app.status, to: row.status, remarksChanged: dto.internalRemarks !== undefined });
      return row;
    });
    return this.detail(updated);
  }

  // Saves what activation will create (checked now with the same rules as the platform's own pages).
  async saveSetup(id: string, dto: SaveSetupDto, actor: SuperAdminActor): Promise<BusinessApplicationDetail> {
    const app = await this.findOrThrow(id);
    if (!OPEN.includes(app.status)) throw new ConflictException('This application can no longer be changed.');
    const setup = normalSetup(dto);
    await this.checkSetup(setup, app);
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.businessApplication.update({ where: { id }, data: { setup: setup as unknown as Prisma.InputJsonValue }, include: INCLUDE });
      await this.record(tx, actor, 'business_application.setup_saved', row, { locationCode: setup.locationCode, roomTypes: setup.roomTypes.length });
      return row;
    });
    return this.detail(updated);
  }

  // Approves an application with a saved setup.
  async approve(id: string, actor: SuperAdminActor): Promise<BusinessApplicationDetail> {
    const app = await this.findOrThrow(id);
    if (!['SUBMITTED', 'IN_REVIEW', 'ON_HOLD'].includes(app.status)) throw new ConflictException('Only a new, in-review, or on-hold application can be approved.');
    if (!app.setup) throw new BadRequestException(['Save the setup before approving.']);
    await this.checkSetup(app.setup as unknown as BusinessApplicationSetup, app);
    return this.move(app, { status: 'APPROVED', approvedAt: new Date(), rejectionReason: null }, actor, 'business_application.approved');
  }

  // Back to review from Approved, while nothing has been created yet.
  async unapprove(id: string, actor: SuperAdminActor): Promise<BusinessApplicationDetail> {
    const app = await this.findOrThrow(id);
    if (app.status !== 'APPROVED') throw new ConflictException('Only an approved application can go back to review.');
    if (app.businessId) throw new ConflictException('Activation has already created the business; finish the activation instead.');
    return this.move(app, { status: 'IN_REVIEW', approvedAt: null }, actor, 'business_application.unapproved');
  }

  async reject(id: string, dto: RejectApplicationDto, actor: SuperAdminActor): Promise<BusinessApplicationDetail> {
    const app = await this.findOrThrow(id);
    if (!OPEN.includes(app.status)) throw new ConflictException('This application can no longer be rejected.');
    if (app.businessId) throw new ConflictException('Activation has already created the business; it cannot be rejected now.');
    return this.move(app, { status: 'REJECTED', rejectionReason: dto.reason, approvedAt: null }, actor, 'business_application.rejected');
  }

  // A rejected application back to review.
  async reopen(id: string, actor: SuperAdminActor): Promise<BusinessApplicationDetail> {
    const app = await this.findOrThrow(id);
    if (app.status !== 'REJECTED') throw new ConflictException('Only a rejected application can be reopened.');
    return this.move(app, { status: 'IN_REVIEW', rejectionReason: null }, actor, 'business_application.reopened');
  }

  // Creates the business, the location, the room types, and the Admin login (continuing from what an earlier, stopped
  // activation already created).
  async activate(id: string, actor: SuperAdminActor): Promise<BusinessActivationResult> {
    const app = await this.findOrThrow(id);
    if (app.status !== 'APPROVED') throw new ConflictException(app.status === 'ACTIVATED' ? 'This application is already activated.' : 'Approve the application before activating it.');
    const setup = app.setup as unknown as BusinessApplicationSetup;
    const claimed = await this.prisma.businessApplication.updateMany({
      where: { id, status: 'APPROVED', OR: [{ activationStartedAt: null }, { activationStartedAt: { lt: new Date(Date.now() - ACTIVATION_LOCK_MS) } }] },
      data: { activationStartedAt: new Date() },
    });
    if (claimed.count === 0) throw new ConflictException('This application is being activated right now. Wait a moment and reload.');
    let temporaryPassword: string | null = null;
    try {
      let { businessId, locationId, adminUserId } = app;
      if (!businessId) {
        // The referral is attached only while the code still belongs to a live referring business.
        const code = app.referralCodeId ? await this.prisma.businessReferralCode.findUnique({ where: { id: app.referralCodeId }, select: { code: true } }) : null;
        const active = code ? await this.referrals.findActiveCode(this.prisma, code.code) : null;
        const business = await this.businesses.create(
          await checked(CreateBusinessWithReferralDto, {
            name: setup.businessName,
            legalName: setup.legalName ?? undefined,
            contactEmail: setup.contactEmail,
            contactPhone: setup.contactPhone,
            address: setup.businessAddress,
            ...(active ? { referralCode: active.code } : {}),
          }),
          actor,
        );
        businessId = business.id;
        await this.prisma.businessApplication.update({ where: { id }, data: { businessId } });
      }
      if (!locationId) {
        const location = await this.locations.create(businessId, await checked(CreateLocationDto, locationBody(setup)), actor);
        locationId = location.id;
        await this.prisma.businessApplication.update({ where: { id }, data: { locationId } });
      }
      // Room types not created yet (by name).
      const scope = await superAdminPropertyScope(this.prisma, locationId);
      const existing = new Set((await this.prisma.roomType.findMany({ where: { locationId }, select: { name: true } })).map((row) => row.name.toLowerCase()));
      for (const type of setup.roomTypes) {
        if (existing.has(type.name.toLowerCase())) continue;
        await this.roomTypes.create(scope, await checked(CreateRoomTypeDto, roomTypeBody(type)), actor);
      }
      if (!adminUserId) {
        temporaryPassword = generateTemporaryPassword();
        const user = await this.users.create(businessId, await checked(CreateBusinessUserDto, { name: setup.adminName, email: setup.adminEmail, role: 'ADMIN', password: temporaryPassword, locationIds: [locationId] }), actor);
        adminUserId = user.id;
        await this.prisma.businessApplication.update({ where: { id }, data: { adminUserId } });
      }
      const done = await this.prisma.$transaction(async (tx) => {
        const row = await tx.businessApplication.update({ where: { id }, data: { status: 'ACTIVATED', activatedAt: new Date(), activationStartedAt: null }, include: INCLUDE });
        await this.record(tx, actor, 'business_application.activated', row, { businessId, locationId, adminUserId, roomTypes: setup.roomTypes.length });
        return row;
      });
      return { application: await this.detail(done), adminEmail: setup.adminEmail, temporaryPassword };
    } catch (error) {
      await this.prisma.businessApplication.update({ where: { id }, data: { activationStartedAt: null } });
      throw error;
    }
  }

  // Checks a setup against the platform's own rules, and that the Admin email and location code are free.
  private async checkSetup(setup: BusinessApplicationSetup, app: BusinessApplication): Promise<void> {
    const problems: string[] = [];
    const names = setup.roomTypes.map((type) => type.name.toLowerCase());
    if (new Set(names).size !== names.length) problems.push('Each room type needs a different name.');
    if (setup.checkInTime === setup.checkOutTime) problems.push('The check-in and check-out times must be different.');
    if (!app.businessId) problems.push(...(await problemsOf(CreateBusinessWithReferralDto, { name: setup.businessName, legalName: setup.legalName ?? undefined, contactEmail: setup.contactEmail, contactPhone: setup.contactPhone, address: setup.businessAddress })));
    if (!app.locationId) problems.push(...(await problemsOf(CreateLocationDto, locationBody(setup))));
    for (const type of setup.roomTypes) problems.push(...(await problemsOf(CreateRoomTypeDto, roomTypeBody(type))));
    if (!app.adminUserId) {
      const user = await this.prisma.businessUser.findFirst({ where: { email: setup.adminEmail }, select: { id: true } });
      if (user) problems.push(`The Admin login email ${setup.adminEmail} is already used by another login. Choose another email.`);
    }
    if (problems.length > 0) throw new BadRequestException([...new Set(problems)]);
  }

  // Deletes a registration that did not become a business (owner request 2026-12-21).
  async remove(id: string, actor: SuperAdminActor): Promise<void> {
    const app = await this.findOrThrow(id);
    if (app.businessId || app.status === 'ACTIVATED') throw new ConflictException(`${app.referenceNumber} is activated: its business exists, so the registration must be kept.`);
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.businessApplication.deleteMany({ where: { id, businessId: null, activationStartedAt: null, status: { not: 'ACTIVATED' } } });
      if (count === 0) throw new ConflictException('This registration is being activated. Reload the list.');
      await this.record(tx, actor, 'business_application.deleted', app, { businessName: app.businessName, status: app.status });
    });
  }

  private async move(app: ApplicationRow, data: Prisma.BusinessApplicationUpdateInput, actor: SuperAdminActor, action: string): Promise<BusinessApplicationDetail> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.businessApplication.update({ where: { id: app.id }, data: { ...data, reviewedAt: new Date(), reviewedBy: { connect: { id: actor.superAdminId! } } }, include: INCLUDE });
      await this.record(tx, actor, action, row, { from: app.status, to: row.status });
      return row;
    });
    return this.detail(updated);
  }

  private record(tx: Prisma.TransactionClient, actor: SuperAdminActor, action: string, row: BusinessApplication, metadata: Record<string, unknown>) {
    return this.audit.record({ ...actor, action, businessId: row.businessId, entityType: 'BusinessApplication', entityId: row.id, metadata: { referenceNumber: row.referenceNumber, ...metadata } }, tx);
  }

  private async findOrThrow(id: string): Promise<ApplicationRow> {
    const row = await this.prisma.businessApplication.findUnique({ where: { id }, include: INCLUDE });
    if (!row) throw new NotFoundException('Application not found.');
    return row;
  }

  // Everything the Super Admin sees, with other applications and logins that share the email or phone.
  private async detail(row: ApplicationRow): Promise<BusinessApplicationDetail> {
    const [others, user] = await Promise.all([
      this.prisma.businessApplication.findMany({ where: { id: { not: row.id }, OR: [{ email: row.email }, { phone: row.phone }] }, orderBy: { createdAt: 'desc' }, take: 10, select: { id: true, referenceNumber: true, businessName: true, status: true } }),
      this.prisma.businessUser.findFirst({ where: { email: row.email }, select: { id: true, name: true, business: { select: { name: true } } } }),
    ]);
    const matches: BusinessApplicationMatch[] = [
      ...others.map((other) => ({ kind: 'APPLICATION' as const, label: `${other.referenceNumber} · ${other.businessName} (${other.status.toLowerCase().replace('_', ' ')})`, link: `/super-admin/onboarding/${other.id}` })),
      ...(user && user.id !== row.adminUserId ? [{ kind: 'USER' as const, label: `Existing login ${row.email}: ${user.name} at ${user.business.name}`, link: `/super-admin/users/${user.id}` }] : []),
    ];
    const roomTypes = row.roomTypes as unknown as OnboardingRoomType[];
    return {
      ...rowView(row),
      form: {
        businessName: row.businessName,
        legalName: row.legalName,
        propertyType: row.propertyType as PropertyType,
        gstin: row.gstin,
        pan: row.pan,
        ownerName: row.ownerName,
        designation: row.designation,
        email: row.email,
        phone: row.phone,
        whatsapp: row.whatsapp,
        propertyName: row.propertyName,
        addressLine: row.addressLine,
        city: row.city,
        state: row.state,
        postalCode: row.postalCode,
        country: row.country,
        propertyPhone: row.propertyPhone,
        propertyEmail: row.propertyEmail,
        websiteUrl: row.websiteUrl,
        locationsCount: row.locationsCount,
        totalRooms: row.totalRooms,
        floors: row.floors,
        roomTypes,
        checkInTime: row.checkInTime,
        checkOutTime: row.checkOutTime,
        gstRatePercent: row.gstRatePercent?.toString() ?? null,
        businessPhone: row.businessPhone,
        branches: row.branches as unknown as OnboardingBranch[],
        businessUsers: row.businessUsers as unknown as OnboardingUser[],
        stayTimingPolicy: row.stayTimingPolicy,
        grcMode: row.grcMode,
        grcPrefix: row.grcPrefix,
        grcStartNumber: row.grcStartNumber,
        grcDigits: row.grcDigits,
        staffCount: row.staffCount,
        hasRestaurant: row.hasRestaurant,
        conferenceHalls: row.conferenceHalls,
        interestedPlan: row.interestedPlan,
        modules: row.modules as OnboardingModule[],
        goLiveDate: row.goLiveDate ? row.goLiveDate.toISOString().slice(0, 10) : null,
        currentSoftware: row.currentSoftware,
        notes: row.notes,
      },
      referral: row.referralCode ? { code: row.referralCode.code, businessName: row.referralCode.business.name } : null,
      termsAcceptedAt: row.termsAcceptedAt.toISOString(),
      setup: (row.setup as unknown as BusinessApplicationSetup | null) ?? suggestedSetup(row, roomTypes),
      setupSaved: row.setup !== null,
      internalRemarks: row.internalRemarks,
      rejectionReason: row.rejectionReason,
      reviewedAt: row.reviewedAt?.toISOString() ?? null,
      reviewedBy: row.reviewedBy?.name ?? null,
      approvedAt: row.approvedAt?.toISOString() ?? null,
      activatedAt: row.activatedAt?.toISOString() ?? null,
      created: { businessId: row.businessId, locationId: row.locationId, adminUserId: row.adminUserId },
      matches,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}

function rowView(row: BusinessApplication): BusinessApplicationRow {
  return {
    id: row.id,
    referenceNumber: row.referenceNumber,
    status: row.status,
    businessName: row.businessName,
    propertyType: row.propertyType as PropertyType,
    ownerName: row.ownerName,
    phone: row.phone,
    email: row.email,
    city: row.city,
    state: row.state,
    totalRooms: row.totalRooms,
    interestedPlan: row.interestedPlan,
    createdAt: row.createdAt.toISOString(),
  };
}

// ONB-20261218-K7P2
function referenceNumber(): string {
  const date = new Date().toISOString().slice(0, 10).replaceAll('-', '');
  const suffix = Array.from({ length: 4 }, () => REF_ALPHABET[randomInt(REF_ALPHABET.length)]).join('');
  return `ONB-${date}-${suffix}`;
}

// The setup suggested from the form: the business as registered, India's time zone and rupees for an Indian property, the
// registered GST rate and times, the owner as Admin, and the room types with their prices. What the basic form leaves
// out gets the usual defaults: 0% tax, check-in 14:00, check-out 11:00 (the location page's defaults).
function suggestedSetup(row: BusinessApplication, roomTypes: OnboardingRoomType[]): BusinessApplicationSetup {
  const india = /^(india|bharat|in)$/i.test(row.country.trim());
  const address = [row.addressLine, row.city, `${row.state} ${row.postalCode ?? ''}`.trim(), row.country].filter(Boolean).join(', ');
  return {
    businessName: row.businessName,
    legalName: row.legalName,
    contactEmail: row.email,
    contactPhone: row.phone,
    businessAddress: address.slice(0, 500),
    locationName: row.propertyName,
    locationCode: locationCode(row.businessName, row.city),
    locationAddress: address.slice(0, 500),
    locationPhone: row.propertyPhone ?? row.phone,
    timezone: india ? 'Asia/Kolkata' : 'UTC',
    currencyCode: india ? 'INR' : 'USD',
    taxRatePercent: row.gstRatePercent?.toString() ?? '0',
    taxNumber: row.gstin,
    checkInTime: row.checkInTime ?? '14:00',
    checkOutTime: row.checkOutTime ?? '11:00',
    adminName: row.ownerName,
    adminEmail: row.email,
    roomTypes: roomTypes.map((type) => ({ name: type.name, capacity: type.capacity, rate: type.rate, extraBedRate: '0.00' })),
  };
}

// A short code from the business initials and the city, e.g. "GVR-MUN".
function locationCode(business: string, city: string): string {
  const initials = business.replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map((word) => word[0]!.toUpperCase()).join('').slice(0, 4) || 'HTL';
  const place = city.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 3);
  return (place ? `${initials}-${place}` : initials).slice(0, 12);
}

function normalSetup(dto: SaveSetupDto): BusinessApplicationSetup {
  return {
    businessName: dto.businessName,
    legalName: dto.legalName ?? null,
    contactEmail: dto.contactEmail,
    contactPhone: dto.contactPhone,
    businessAddress: dto.businessAddress,
    locationName: dto.locationName,
    locationCode: dto.locationCode,
    locationAddress: dto.locationAddress,
    locationPhone: dto.locationPhone ?? null,
    timezone: dto.timezone,
    currencyCode: dto.currencyCode,
    taxRatePercent: dto.taxRatePercent,
    taxNumber: dto.taxNumber ?? null,
    checkInTime: dto.checkInTime,
    checkOutTime: dto.checkOutTime,
    adminName: dto.adminName,
    adminEmail: dto.adminEmail,
    roomTypes: dto.roomTypes.map((type) => ({ name: type.name, capacity: type.capacity, rate: Number(type.rate).toFixed(2), extraBedRate: Number(type.extraBedRate).toFixed(2) })),
  };
}

function locationBody(setup: BusinessApplicationSetup) {
  return {
    name: setup.locationName,
    code: setup.locationCode,
    address: setup.locationAddress,
    phone: setup.locationPhone ?? undefined,
    timezone: setup.timezone,
    currencyCode: setup.currencyCode,
    taxRatePercent: setup.taxRatePercent,
    taxNumber: setup.taxNumber ?? undefined,
    standardCheckInTime: setup.checkInTime,
    standardCheckOutTime: setup.checkOutTime,
  };
}

function roomTypeBody(type: BusinessApplicationSetup['roomTypes'][number]) {
  return { name: type.name, defaultCapacity: type.capacity, defaultStandardRate: type.rate, defaultExtraBedRate: type.extraBedRate };
}

// The messages of a body checked against one of the platform's request classes (as its page would check it).
async function problemsOf<T extends object>(cls: new () => T, body: object): Promise<string[]> {
  const errors = await validate(plainToInstance(cls, body) as object, { whitelist: true, forbidNonWhitelisted: true });
  return errors.flatMap(messagesOf);
}

function messagesOf(error: ValidationError): string[] {
  return [...Object.values(error.constraints ?? {}), ...(error.children ?? []).flatMap(messagesOf)];
}

// The body as an instance of the request class, refused with its messages when it breaks the rules.
async function checked<T extends object>(cls: new () => T, body: object): Promise<T> {
  const instance = plainToInstance(cls, body);
  const errors = await validate(instance as object, { whitelist: true, forbidNonWhitelisted: true });
  if (errors.length > 0) throw new BadRequestException(errors.flatMap(messagesOf));
  return instance;
}
