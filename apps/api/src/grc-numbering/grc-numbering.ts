// Configurable GRC numbering per business (owner request 2026-12-11: "Implement configurable GRC numbering for each
// CloudMyHotel business"). A business's Admins (permission "grc.manage", Settings → GRC Number Configuration) and the Super
// Admin (business page → Business details) choose the standard numbers ("CCBLR-2026-2027/12") or a custom prefix, starting
// number, and number of digits ("GRC-00045"). The configuration and the running numbers are kept per business
// (businessId), so every business has its own series; business routes take the business from the session only.
//
// Numbers are taken at check-in with one atomic statement (nextCustomGrcValue), never below the starting number and never
// going back, so simultaneous check-ins never share a number and no number is issued twice; the unique (businessId,
// grcNumber) constraint on the cards is the final guard. Saving refuses a starting number below the next unused number of
// the prefix (counting the numbers already on cards). Issued cards are never changed.
import { BadRequestException, Body, Controller, Get, Header, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Put, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsString, Matches, Max, Min } from 'class-validator';
import type { Request } from 'express';
import { formatCustomGrc, GRC_LIMITS, GRC_NUMBERING_MODES, GRC_PREFIX_PATTERN, SESSION_COOKIES, type GrcNumberingMode, type GrcNumberingSettings } from '@hms/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import type { BusinessAuthContext, SuperAdminAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, CurrentSuperAdmin, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { nextCustomGrcValue, nextGrcValue } from '../common/database/number-sequence.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { businessUserActor, type AuditActor } from '../common/tenancy/property-scope.js';
import { todayInTimeZone } from '../common/time/location-date.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { financialYear, formatGrcNumber } from '../stays/check-in-rules.js';
import { SuperAdminSessionGuard } from '../super-admin/auth/super-admin-session.guard.js';
import { superAdminActor, type SuperAdminActor } from '../super-admin/super-admin-audit.js';

// The configuration a business uses before anything is saved.
const DEFAULTS = { mode: 'STANDARD' as GrcNumberingMode, prefix: '', startNumber: 1, digits: 4 };

// Takes the next GRC number of a business inside a check-in transaction: the custom format when it is on, otherwise the
// standard number (location code, financial year of the hotel's date, business-wide running number for that year).
export async function issueGrcNumber(tx: Prisma.TransactionClient, businessId: string, location: { code: string; timezone: string }): Promise<string> {
  const settings = await tx.grcNumberSetting.findUnique({ where: { businessId } });
  if (settings?.mode === 'CUSTOM') {
    return formatCustomGrc(settings.prefix, settings.digits, await nextCustomGrcValue(tx, businessId, settings.prefix, settings.startNumber));
  }
  const year = financialYear(todayInTimeZone(location.timezone));
  return formatGrcNumber(location.code, year, await nextGrcValue(tx, businessId, year));
}

// The body of a save (the prefix is stored in capitals).
export class UpdateGrcNumberingDto {
  @ApiProperty({ enum: GRC_NUMBERING_MODES })
  @IsIn(GRC_NUMBERING_MODES, { message: 'Choose standard or custom numbering.' })
  mode!: GrcNumberingMode;

  @ApiProperty({ example: 'GRC-', maxLength: GRC_LIMITS.maxPrefixLength, description: 'Letters, digits, and - / _ . (may be empty)' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @Matches(GRC_PREFIX_PATTERN, { message: `Prefix: use up to ${GRC_LIMITS.maxPrefixLength} letters, digits, or - / _ . characters.` })
  prefix!: string;

  @ApiProperty({ example: 1, minimum: GRC_LIMITS.minStart, maximum: GRC_LIMITS.maxStart })
  @IsInt({ message: 'Starting number: enter a whole number.' })
  @Min(GRC_LIMITS.minStart, { message: `Starting number: enter ${GRC_LIMITS.minStart} or more.` })
  @Max(GRC_LIMITS.maxStart, { message: `Starting number: enter at most ${GRC_LIMITS.maxStart}.` })
  startNumber!: number;

  @ApiProperty({ example: 5, minimum: GRC_LIMITS.minDigits, maximum: GRC_LIMITS.maxDigits })
  @IsInt({ message: 'Number of digits: enter a whole number.' })
  @Min(GRC_LIMITS.minDigits, { message: `Number of digits: enter ${GRC_LIMITS.minDigits} to ${GRC_LIMITS.maxDigits}.` })
  @Max(GRC_LIMITS.maxDigits, { message: `Number of digits: enter ${GRC_LIMITS.minDigits} to ${GRC_LIMITS.maxDigits}.` })
  digits!: number;
}

@Injectable()
export class GrcNumberingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // The business's configuration with the next number it would issue.
  async get(businessId: string): Promise<GrcNumberingSettings> {
    await this.assertBusiness(this.prisma, businessId);
    return this.view(this.prisma, businessId);
  }

  // Saves the configuration (audited when something changed). A starting number below the next unused number of the
  // prefix is refused, so a number is never issued twice. The settings row is locked first, so two saves never interleave
  // (check-ins need no lock: their counter statement is atomic and never goes below a number already issued).
  async save(businessId: string, dto: UpdateGrcNumberingDto, actor: AuditActor | SuperAdminActor): Promise<GrcNumberingSettings> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertBusiness(tx, businessId);
      await tx.$executeRaw`INSERT INTO "grc_number_settings" ("businessId", "updatedAt") VALUES (${businessId}::uuid, CURRENT_TIMESTAMP) ON CONFLICT ("businessId") DO NOTHING`;
      await tx.$queryRaw`SELECT 1 FROM "grc_number_settings" WHERE "businessId" = ${businessId}::uuid FOR UPDATE`;
      const before = (await tx.grcNumberSetting.findUnique({ where: { businessId } }))!;
      const startChanged = dto.prefix !== before.prefix || dto.startNumber !== before.startNumber;
      if (dto.mode === 'CUSTOM') {
        const minimum = await this.minimumStart(tx, businessId, dto.prefix);
        if (startChanged && dto.startNumber < minimum) {
          throw new BadRequestException([`Starting number: enter ${minimum} or more. Numbers below ${minimum} have already been used${dto.prefix ? ` with the prefix ${dto.prefix}` : ''}.`]);
        }
        // The counter moves past every number already on a card with this prefix (for example numbers issued while the
        // standard format was on that happen to match), so the next check-in cannot reach one of them.
        await tx.$executeRaw`
          INSERT INTO "grc_custom_sequences" ("businessId", "prefix", "nextValue", "updatedAt")
          VALUES (${businessId}::uuid, ${dto.prefix}, ${minimum}, CURRENT_TIMESTAMP)
          ON CONFLICT ("businessId", "prefix") DO UPDATE SET "nextValue" = GREATEST("grc_custom_sequences"."nextValue", ${minimum}), "updatedAt" = CURRENT_TIMESTAMP`;
      }
      const changed = (['mode', 'prefix', 'startNumber', 'digits'] as const).filter((key) => dto[key] !== before[key]);
      if (changed.length > 0) {
        await tx.grcNumberSetting.update({ where: { businessId }, data: { mode: dto.mode, prefix: dto.prefix, startNumber: dto.startNumber, digits: dto.digits } });
        await this.audit.record(
          {
            ...actor,
            action: 'grc_numbering.updated',
            businessId,
            entityType: 'GrcNumberSetting',
            entityId: businessId,
            metadata: { changed, before: { mode: before.mode, prefix: before.prefix, startNumber: before.startNumber, digits: before.digits }, after: { ...dto } },
          },
          tx,
        );
      }
      return this.view(tx, businessId);
    });
  }

  // The configuration as shown, with the next number of the saved prefix.
  private async view(db: Prisma.TransactionClient | PrismaService, businessId: string): Promise<GrcNumberingSettings> {
    const row = await db.grcNumberSetting.findUnique({ where: { businessId } });
    const settings = row ?? DEFAULTS;
    const minimumStart = await this.minimumStart(db, businessId, settings.prefix);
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

  // The lowest number a prefix may still use: past its counter and past every number already on a card of the business
  // with that prefix (for example standard or older numbers that happen to match).
  private async minimumStart(db: Prisma.TransactionClient | PrismaService, businessId: string, prefix: string): Promise<number> {
    const sequence = await db.grcCustomSequence.findUnique({ where: { businessId_prefix: { businessId, prefix } }, select: { nextValue: true } });
    // The positions are cast to int: the driver sends them as text, and SUBSTRING(text FROM text) is the regular-
    // expression form (prefix "GD83927-" made it search for "9" and report 10 as the next number).
    const [cards] = await db.$queryRaw<{ highest: bigint | null }[]>`
      SELECT MAX(SUBSTRING("grcNumber" FROM ${prefix.length + 1}::int)::bigint) AS highest
      FROM "guest_registration_cards"
      WHERE "businessId" = ${businessId}::uuid
        AND LEFT("grcNumber", ${prefix.length}::int) = ${prefix}
        AND SUBSTRING("grcNumber" FROM ${prefix.length + 1}::int) ~ '^[0-9]{1,18}$'`;
    const fromCards = cards?.highest === null || cards?.highest === undefined ? 1 : Number(cards.highest) + 1;
    return Math.max(sequence?.nextValue ?? 1, fromCards);
  }

  private async assertBusiness(db: Prisma.TransactionClient | PrismaService, businessId: string): Promise<void> {
    if (!(await db.business.findUnique({ where: { id: businessId }, select: { id: true } }))) throw new NotFoundException('Business not found.');
  }
}

// The signed-in Admin's own business (from the session; no route takes a business id).
@ApiTags('grc numbering')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequirePermissions('grc.manage')
@Controller('grc-numbering')
export class BusinessGrcNumberingController {
  constructor(private readonly grc: GrcNumberingService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'The business’s GRC number configuration' })
  get(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<GrcNumberingSettings> {
    return this.grc.get(auth.businessId);
  }

  @Put()
  @ApiOperation({ summary: 'Save the business’s GRC number configuration' })
  save(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: UpdateGrcNumberingDto, @Req() req: Request): Promise<GrcNumberingSettings> {
    return this.grc.save(auth.businessId, body, businessUserActor(auth, getClientMeta(req)));
  }
}

// Any business, for the Super Admin.
@ApiTags('super admin grc numbering')
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin/businesses/:businessId/grc-numbering')
export class SuperAdminGrcNumberingController {
  constructor(private readonly grc: GrcNumberingService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'A business’s GRC number configuration' })
  get(@Param('businessId', ParseUUIDPipe) businessId: string): Promise<GrcNumberingSettings> {
    return this.grc.get(businessId);
  }

  @Put()
  @ApiOperation({ summary: 'Save a business’s GRC number configuration' })
  save(@Param('businessId', ParseUUIDPipe) businessId: string, @Body() body: UpdateGrcNumberingDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<GrcNumberingSettings> {
    return this.grc.save(businessId, body, superAdminActor(auth, getClientMeta(req)));
  }
}

// Registers the GRC number configuration.
@Module({ controllers: [BusinessGrcNumberingController, SuperAdminGrcNumberingController], providers: [GrcNumberingService] })
export class GrcNumberingModule {}
