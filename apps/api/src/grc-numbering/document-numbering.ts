// Configurable reservation, bill, and conference hall booking numbers per business (owner request 2026-12-24 "business
// admin can set grc number, reservation no, bill no, conference hall booking no format"), built like the GRC numbers
// (grc-numbering.ts): the business's Admins (permission "grc.manage", Settings → Number Formats) and the Super Admin choose
// the standard numbers or a prefix, starting number, and number of digits. A custom series is one per business and kind,
// for all its locations. Issued numbers are never changed; a number is never issued twice (atomic counter, never below a
// number already used with the prefix, and the unique constraints on the numbers as the final guard).
import { BadRequestException, Body, Controller, Get, Header, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Put, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { DOCUMENT_NUMBER_KIND_PATHS, DOCUMENT_NUMBER_KINDS, formatCustomGrc, SESSION_COOKIES, type DocumentNumberKind, type DocumentNumberSettings, type GrcNumberingMode } from '@hms/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import type { BusinessAuthContext, SuperAdminAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, CurrentSuperAdmin, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { businessUserActor, type AuditActor } from '../common/tenancy/property-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SuperAdminSessionGuard } from '../super-admin/auth/super-admin-session.guard.js';
import { superAdminActor, type SuperAdminActor } from '../super-admin/super-admin-audit.js';
import { UpdateGrcNumberingDto } from './grc-numbering.js';

const DEFAULTS = { mode: 'STANDARD' as GrcNumberingMode, prefix: '', startNumber: 1, digits: 4 };
const NAMES: Record<DocumentNumberKind, string> = { RESERVATION: 'Reservation', BILL: 'Bill', HALL_BOOKING: 'Conference hall booking' };

// The custom number of that kind when the business uses one, otherwise null (the caller then issues the standard number).
// Called inside the transaction that creates the record.
export async function issueCustomNumber(tx: Prisma.TransactionClient, businessId: string, kind: DocumentNumberKind): Promise<string | null> {
  const settings = await tx.documentNumberSetting.findUnique({ where: { businessId_kind: { businessId, kind } } });
  if (settings?.mode !== 'CUSTOM') return null;
  const [row] = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO "document_custom_sequences" ("businessId", "kind", "prefix", "nextValue", "updatedAt")
    VALUES (${businessId}::uuid, ${kind}::"DocumentNumberKind", ${settings.prefix}, ${settings.startNumber + 1}, CURRENT_TIMESTAMP)
    ON CONFLICT ("businessId", "kind", "prefix") DO UPDATE
      SET "nextValue" = GREATEST("document_custom_sequences"."nextValue", ${settings.startNumber}) + 1, "updatedAt" = CURRENT_TIMESTAMP
    RETURNING ("nextValue" - 1)::int AS value`;
  return formatCustomGrc(settings.prefix, settings.digits, row!.value);
}

// The kind from an address part ("reservation", "bill", "hall-booking").
function kindOf(path: string): DocumentNumberKind {
  const kind = DOCUMENT_NUMBER_KINDS.find((candidate) => DOCUMENT_NUMBER_KIND_PATHS[candidate] === path);
  if (!kind) throw new NotFoundException('Unknown number type.');
  return kind;
}

@Injectable()
export class DocumentNumberingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  async get(businessId: string, kind: DocumentNumberKind): Promise<DocumentNumberSettings> {
    await this.assertBusiness(this.prisma, businessId);
    return this.view(this.prisma, businessId, kind);
  }

  // Saves the format (audited when something changed). A starting number below the next unused number of the prefix is
  // refused. The settings row is locked first, so two saves never interleave.
  async save(businessId: string, kind: DocumentNumberKind, dto: UpdateGrcNumberingDto, actor: AuditActor | SuperAdminActor): Promise<DocumentNumberSettings> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertBusiness(tx, businessId);
      await tx.$executeRaw`INSERT INTO "document_number_settings" ("businessId", "kind", "updatedAt") VALUES (${businessId}::uuid, ${kind}::"DocumentNumberKind", CURRENT_TIMESTAMP) ON CONFLICT ("businessId", "kind") DO NOTHING`;
      await tx.$queryRaw`SELECT 1 FROM "document_number_settings" WHERE "businessId" = ${businessId}::uuid AND "kind" = ${kind}::"DocumentNumberKind" FOR UPDATE`;
      const before = (await tx.documentNumberSetting.findUnique({ where: { businessId_kind: { businessId, kind } } }))!;
      const startChanged = dto.prefix !== before.prefix || dto.startNumber !== before.startNumber;
      if (dto.mode === 'CUSTOM') {
        const minimum = await this.minimumStart(tx, businessId, kind, dto.prefix);
        if (startChanged && dto.startNumber < minimum) {
          throw new BadRequestException([`Starting number: enter ${minimum} or more. Numbers below ${minimum} have already been used${dto.prefix ? ` with the prefix ${dto.prefix}` : ''}.`]);
        }
        await tx.$executeRaw`
          INSERT INTO "document_custom_sequences" ("businessId", "kind", "prefix", "nextValue", "updatedAt")
          VALUES (${businessId}::uuid, ${kind}::"DocumentNumberKind", ${dto.prefix}, ${minimum}, CURRENT_TIMESTAMP)
          ON CONFLICT ("businessId", "kind", "prefix") DO UPDATE SET "nextValue" = GREATEST("document_custom_sequences"."nextValue", ${minimum}), "updatedAt" = CURRENT_TIMESTAMP`;
      }
      const changed = (['mode', 'prefix', 'startNumber', 'digits'] as const).filter((key) => dto[key] !== before[key]);
      if (changed.length > 0) {
        await tx.documentNumberSetting.update({ where: { businessId_kind: { businessId, kind } }, data: { mode: dto.mode, prefix: dto.prefix, startNumber: dto.startNumber, digits: dto.digits } });
        await this.audit.record(
          {
            ...actor,
            action: 'number_format.updated',
            businessId,
            entityType: 'DocumentNumberSetting',
            entityId: businessId,
            metadata: { kind, name: NAMES[kind], changed, before: { mode: before.mode, prefix: before.prefix, startNumber: before.startNumber, digits: before.digits }, after: { ...dto } },
          },
          tx,
        );
      }
      return this.view(tx, businessId, kind);
    });
  }

  private async view(db: Prisma.TransactionClient | PrismaService, businessId: string, kind: DocumentNumberKind): Promise<DocumentNumberSettings> {
    const row = await db.documentNumberSetting.findUnique({ where: { businessId_kind: { businessId, kind } } });
    const settings = row ?? DEFAULTS;
    const minimumStart = await this.minimumStart(db, businessId, kind, settings.prefix);
    const nextNumber = Math.max(minimumStart, settings.startNumber);
    return {
      businessId,
      mode: settings.mode,
      prefix: settings.prefix,
      startNumber: settings.startNumber,
      digits: settings.digits,
      nextNumber,
      nextGrcNumber: settings.mode === 'CUSTOM' ? formatCustomGrc(settings.prefix, settings.digits, nextNumber) : null,
      minimumStart,
      updatedAt: row ? row.updatedAt.toISOString() : null,
    };
  }

  // The lowest number a prefix may still use: past its counter and past every number of that kind already issued in the
  // business with that prefix. (Positions are cast to int: SUBSTRING(text FROM text) would be the regular-expression form.)
  private async minimumStart(db: Prisma.TransactionClient | PrismaService, businessId: string, kind: DocumentNumberKind, prefix: string): Promise<number> {
    const sequence = await db.documentCustomSequence.findUnique({ where: { businessId_kind_prefix: { businessId, kind, prefix } }, select: { nextValue: true } });
    const from = prefix.length + 1;
    const len = prefix.length;
    const [found] =
      kind === 'RESERVATION'
        ? await db.$queryRaw<{ highest: bigint | null }[]>`
            SELECT MAX(SUBSTRING("reservationNumber" FROM ${from}::int)::bigint) AS highest FROM "reservations"
            WHERE "businessId" = ${businessId}::uuid AND LEFT("reservationNumber", ${len}::int) = ${prefix}
              AND SUBSTRING("reservationNumber" FROM ${from}::int) ~ '^[0-9]{1,18}$'`
        : kind === 'BILL'
          ? await db.$queryRaw<{ highest: bigint | null }[]>`
            SELECT MAX(SUBSTRING("billNumber" FROM ${from}::int)::bigint) AS highest FROM "bills"
            WHERE "businessId" = ${businessId}::uuid AND "billNumber" IS NOT NULL AND LEFT("billNumber", ${len}::int) = ${prefix}
              AND SUBSTRING("billNumber" FROM ${from}::int) ~ '^[0-9]{1,18}$'`
          : await db.$queryRaw<{ highest: bigint | null }[]>`
            SELECT MAX(SUBSTRING("bookingCode" FROM ${from}::int)::bigint) AS highest FROM "conference_hall_bookings"
            WHERE "businessId" = ${businessId}::uuid AND "bookingCode" IS NOT NULL AND LEFT("bookingCode", ${len}::int) = ${prefix}
              AND SUBSTRING("bookingCode" FROM ${from}::int) ~ '^[0-9]{1,18}$'`;
    const fromIssued = found?.highest === null || found?.highest === undefined ? 1 : Number(found.highest) + 1;
    return Math.max(sequence?.nextValue ?? 1, fromIssued);
  }

  private async assertBusiness(db: Prisma.TransactionClient | PrismaService, businessId: string): Promise<void> {
    if (!(await db.business.findUnique({ where: { id: businessId }, select: { id: true } }))) throw new NotFoundException('Business not found.');
  }
}

// The signed-in Admin's own business (from the session).
@ApiTags('number formats')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequirePermissions('grc.manage')
@Controller('number-formats/:kind')
export class BusinessDocumentNumberingController {
  constructor(private readonly numbers: DocumentNumberingService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'The business’s reservation, bill, or hall booking number format' })
  get(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('kind') kind: string): Promise<DocumentNumberSettings> {
    return this.numbers.get(auth.businessId, kindOf(kind));
  }

  @Put()
  @ApiOperation({ summary: 'Save the business’s reservation, bill, or hall booking number format' })
  save(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('kind') kind: string, @Body() body: UpdateGrcNumberingDto, @Req() req: Request): Promise<DocumentNumberSettings> {
    return this.numbers.save(auth.businessId, kindOf(kind), body, businessUserActor(auth, getClientMeta(req)));
  }
}

// Any business, for the Super Admin.
@ApiTags('super admin number formats')
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin/businesses/:businessId/number-formats/:kind')
export class SuperAdminDocumentNumberingController {
  constructor(private readonly numbers: DocumentNumberingService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'A business’s reservation, bill, or hall booking number format' })
  get(@Param('businessId', ParseUUIDPipe) businessId: string, @Param('kind') kind: string): Promise<DocumentNumberSettings> {
    return this.numbers.get(businessId, kindOf(kind));
  }

  @Put()
  @ApiOperation({ summary: 'Save a business’s reservation, bill, or hall booking number format' })
  save(@Param('businessId', ParseUUIDPipe) businessId: string, @Param('kind') kind: string, @Body() body: UpdateGrcNumberingDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<DocumentNumberSettings> {
    return this.numbers.save(businessId, kindOf(kind), body, superAdminActor(auth, getClientMeta(req)));
  }
}

@Module({ controllers: [BusinessDocumentNumberingController, SuperAdminDocumentNumberingController], providers: [DocumentNumberingService] })
export class DocumentNumberingModule {}
