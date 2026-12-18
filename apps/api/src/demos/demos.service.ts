// 1-Day Demo (owner request 2026-12-11): a visitor of the home page or the reseller page asks for a demo and at once gets
// their own sample hotel, opened from a unique link with one shared demo login, for 24 hours. The request is also saved as
// a sales lead for the Super Admin. Ended demos are removed for good by DemoCleanupService.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { BadRequestException, HttpException, HttpStatus, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { DEMO_DURATION_HOURS, DEMO_LOGIN, effectivePermissions, type BookingSource, type DemoInfo, type DemoRequestResult, type SalesLeadSource } from '@hms/shared';
import { BusinessAuthService, type BusinessSessionResult } from '../auth/business-auth.service.js';
import { hashPassword } from '../auth/password/argon2id.js';
import { generateSessionToken, hashSessionToken } from '../auth/session/session-tokens.js';
import type { ClientMeta } from '../common/http/client-meta.js';
import type { AuditActor } from '../common/tenancy/property-scope.js';
import { todayInTimeZone } from '../common/time/location-date.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ReservationsService, type ReservationAccess } from '../reservations/reservations.service.js';
import { notifySuperAdmins } from '../resellers/reseller-notifications.js';
import { CheckInService } from '../stays/check-in.service.js';
import type { CreateReservationDto } from '../reservations/dto/reservation.dto.js';
import type { WalkInCheckInDto } from '../stays/dto/check-in.dto.js';
import { createDemoHotel, type DemoHotel } from './demo-sample.js';
import type { DemoLoginDto, RequestDemoDto } from './demos.dto.js';

/** Most demos one IP address may start in 24 hours. */
export const DEMO_MAX_PER_IP_PER_DAY = 3;
/** Most demos running at the same time, so the database cannot be flooded. */
export const DEMO_MAX_RUNNING = 200;

const DAY_MS = 86_400_000;

// Adds days to a YYYY-MM-DD date.
function plusDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

// Compares two texts in constant time.
function sameText(given: string, expected: string): boolean {
  const a = Buffer.from(given, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

@Injectable()
export class DemosService {
  private readonly logger = new Logger(DemosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: BusinessAuthService,
    private readonly reservations: ReservationsService,
    private readonly checkIns: CheckInService,
  ) {}

  // Starts a demo: saves the lead, tells the Super Admins, builds the sample hotel, and returns the link and the login.
  // One running demo per phone number: asking again from the same number gives a fresh link to the same demo (the old
  // link stops working).
  async request(dto: RequestDemoDto, meta: ClientMeta, now: Date = new Date()): Promise<DemoRequestResult> {
    if (dto.website) throw new BadRequestException('The demo could not be started.');
    const phone = dto.phone.replace(/\D/g, '').slice(0, 40);
    const token = generateSessionToken();

    const running = await this.prisma.demoAccess.findFirst({
      where: { phone, expiresAt: { gt: now }, purgedAt: null, business: { isNot: null } },
      include: { business: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    });
    if (running?.business) {
      await this.prisma.demoAccess.update({ where: { id: running.id }, data: { tokenHash: hashSessionToken(token) } });
      return this.result(token, running.business.name, running.expiresAt);
    }

    const ip = meta.ipAddress?.slice(0, 64) ?? null;
    if (ip && (await this.prisma.demoAccess.count({ where: { ipAddress: ip, createdAt: { gt: new Date(now.getTime() - DAY_MS) } } })) >= DEMO_MAX_PER_IP_PER_DAY) {
      throw new HttpException('Too many demos were started from this network today. Please try again tomorrow or contact us.', HttpStatus.TOO_MANY_REQUESTS);
    }
    if ((await this.prisma.business.count({ where: { demoExpiresAt: { gt: now } } })) >= DEMO_MAX_RUNNING) {
      throw new HttpException('Demos are busy right now. Please try again in a while or contact us.', HttpStatus.SERVICE_UNAVAILABLE);
    }

    const expiresAt = new Date(now.getTime() + DEMO_DURATION_HOURS * 3_600_000);
    const source: SalesLeadSource = dto.source === 'RESELLER_PAGE' ? 'DEMO_RESELLER_PAGE' : 'DEMO_HOME';
    const suffix = randomBytes(6).toString('hex');
    // The demo Admin signs in only through the demo page; this password is random and never shown.
    const passwordHash = await hashPassword(randomBytes(24).toString('base64url'));

    const hotel = await this.prisma.$transaction(async (tx) => {
      const lead = await tx.salesLead.create({
        data: {
          contactName: dto.contactName,
          businessName: dto.businessName,
          phone: dto.phone,
          email: dto.email ?? null,
          city: dto.city ?? null,
          message: `Started a 1-Day Demo from the ${dto.source === 'RESELLER_PAGE' ? 'reseller page' : 'home page'}.`,
          source,
          ipAddress: ip,
          userAgent: meta.userAgent?.slice(0, 500) ?? null,
        },
      });
      const created = await createDemoHotel(tx, {
        businessName: dto.businessName,
        contactName: dto.contactName,
        contactPhone: dto.phone,
        contactEmail: dto.email ?? null,
        city: dto.city ?? null,
        expiresAt,
        adminEmail: `demo-${suffix}@demo.cloudinn.invalid`,
        passwordHash,
        locationCode: `DEMO${suffix.slice(0, 6).toUpperCase()}`,
      });
      await tx.demoAccess.create({ data: { businessId: created.businessId, salesLeadId: lead.id, tokenHash: hashSessionToken(token), source, phone, ipAddress: ip, expiresAt } });
      await tx.auditLog.create({ data: { actorType: 'SYSTEM', businessId: created.businessId, action: 'demo.created', entityType: 'Business', entityId: created.businessId, metadata: { source } } });
      const where = dto.source === 'RESELLER_PAGE' ? 'the reseller page' : 'the home page';
      await notifySuperAdmins(tx, {
        title: 'New 1-Day Demo',
        body: `${dto.businessName} (${dto.contactName}, ${dto.phone}) started a 1-Day Demo from ${where}.`,
        link: `/super-admin/sales-leads?lead=${lead.id}`,
      });
      return created;
    });

    await this.addBookings(hotel);
    return this.result(token, `${dto.businessName} (Demo)`.slice(0, 160), expiresAt);
  }

  // The demo page's details; 404 for an unknown link.
  async info(token: string, now: Date = new Date()): Promise<DemoInfo> {
    const demo = await this.findByToken(token);
    const name = demo.business?.name ?? 'CloudMyHotel demo';
    return { businessName: name, expiresAt: demo.expiresAt.toISOString(), expired: !demo.business || demo.expiresAt <= now };
  }

  // Signs in to the demo with the shared demo login; the link decides which demo opens.
  async login(token: string, dto: DemoLoginDto, meta: ClientMeta, now: Date = new Date()): Promise<BusinessSessionResult> {
    const demo = await this.findByToken(token);
    const usernameOk = sameText(dto.username.trim().toLowerCase(), DEMO_LOGIN.username);
    const passwordOk = sameText(dto.password, DEMO_LOGIN.password);
    if (!usernameOk || !passwordOk) throw new UnauthorizedException('The demo username or password is wrong.');
    if (!demo.businessId || demo.expiresAt <= now) throw new HttpException('This demo has ended. Request a new demo to try CloudMyHotel again.', HttpStatus.GONE);
    const admin = await this.prisma.businessUser.findFirst({ where: { businessId: demo.businessId, role: 'ADMIN' }, orderBy: { createdAt: 'asc' }, select: { id: true } });
    if (!admin) throw new HttpException('This demo has ended. Request a new demo to try CloudMyHotel again.', HttpStatus.GONE);
    const session = await this.auth.openDemoSession(admin.id, meta);
    await this.prisma.demoAccess.update({ where: { id: demo.id }, data: { loginCount: { increment: 1 }, lastLoginAt: now } });
    return session;
  }

  private async findByToken(token: string) {
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) throw new NotFoundException('This demo link is not valid.');
    const demo = await this.prisma.demoAccess.findUnique({ where: { tokenHash: hashSessionToken(token) }, include: { business: { select: { name: true } } } });
    if (!demo) throw new NotFoundException('This demo link is not valid.');
    return demo;
  }

  private result(token: string, businessName: string, expiresAt: Date): DemoRequestResult {
    return { path: `/demo/${token}`, username: DEMO_LOGIN.username, password: DEMO_LOGIN.password, businessName, expiresAt: expiresAt.toISOString() };
  }

  // Adds upcoming bookings, one arrival today, and two in-house stays through the normal services. A step that fails is
  // only logged: the demo still works without it.
  private async addBookings(hotel: DemoHotel): Promise<void> {
    const admin = await this.prisma.businessUser.findUniqueOrThrow({ where: { id: hotel.adminId } });
    const access: ReservationAccess = { businessId: hotel.businessId, locationId: hotel.locationId, role: 'ADMIN', permissions: effectivePermissions('ADMIN', admin) };
    const actor: AuditActor = { actorType: 'BUSINESS_USER', businessUserId: hotel.adminId, ipAddress: null, userAgent: null };
    const today = todayInTimeZone('Asia/Kolkata');
    const [r101, r102, , r104, r105, , r201, , , r204] = hotel.roomIds;
    const bookings: { guest: number; room: string; from: number; nights: number; adults: number; source: BookingSource }[] = [
      { guest: 0, room: r104!, from: 0, nights: 2, adults: 2, source: 'PHONE' },
      { guest: 1, room: r201!, from: 1, nights: 3, adults: 2, source: 'WEBSITE' },
      { guest: 2, room: r204!, from: 2, nights: 2, adults: 3, source: 'OTA' },
      { guest: 3, room: r102!, from: 4, nights: 1, adults: 1, source: 'TRAVEL_AGENT' },
    ];
    for (const booking of bookings) {
      const dto = {
        guestId: hotel.guestIds[booking.guest]!,
        checkInDate: plusDays(today, booking.from),
        checkOutDate: plusDays(today, booking.from + booking.nights),
        adults: booking.adults,
        rooms: [{ roomId: booking.room }],
        source: booking.source,
        notes: 'Sample booking',
      } as CreateReservationDto;
      await this.reservations.create(access, dto, actor).catch((error: unknown) => this.logger.warn(`Demo booking skipped: ${error instanceof Error ? error.message : 'unknown error'}`));
    }
    const stays: { guest: number; room: string; nights: number }[] = [
      { guest: 4, room: r101!, nights: 2 },
      { guest: 5, room: r105!, nights: 1 },
    ];
    for (const stay of stays) {
      const dto = {
        guestId: hotel.guestIds[stay.guest]!,
        checkOutDate: plusDays(today, stay.nights),
        adults: 2,
        room: { roomId: stay.room },
        noPaymentReceived: true,
        idDocumentOverrideReason: 'Sample stay in a demo',
      } as WalkInCheckInDto;
      await this.checkIns.walkIn(access, dto, actor).catch((error: unknown) => this.logger.warn(`Demo stay skipped: ${error instanceof Error ? error.message : 'unknown error'}`));
    }
  }
}
