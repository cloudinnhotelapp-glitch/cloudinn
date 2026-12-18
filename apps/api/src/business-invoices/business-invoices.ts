// Invoices from CloudMyHotel to its client businesses (owner request 2026-12-09: "Generate and manage invoices for each
// business through Super Admin"). Super Admin only.
// - Create: for any business (blank, or prefilled from one of its subscriptions); the next number of the invoice date's
//   year is given at once (INV-2026-0001); the parties are copied onto the invoice.
// - Edit while unpaid; mark paid (date and reference); cancel with a reason. Paid and cancelled invoices are final.
// - Never deleted. Every change is audited (numbers and totals, never the full contents).
// - Owner request 2026-12-09 ("no need seperate invoice menu invoice generate from subscription payment"): the console
//   generates invoices from a recorded subscription payment (rupees, not refunded). Such an invoice is paid on creation
//   (paid on the payment date, with its reference), its total is the amount received and the GST is the part of it; one
//   per payment unless cancelled (a cancelled one can be replaced). The blank-invoice endpoints stay for the API.
import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  PLAN_LIST_PRICES,
  formatInvoiceNumber,
  inclusiveInvoiceTotals,
  invoiceLineAmount,
  invoiceTotals,
  type BusinessInvoice,
  type BusinessInvoiceList,
  type InvoiceDraft,
  type InvoiceParty,
  type PaymentInvoiceDraft,
  type SubscriptionPlan,
} from '@hms/shared';
import type { SuperAdminAuthContext } from '../auth/auth-context.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { CurrentSuperAdmin } from '../auth/decorators/auth.decorators.js';
import { isUniqueViolation } from '../common/database/prisma-errors.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { pageArgs } from '../common/http/pagination.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ReferralProgramService } from '../referrals/referral-program.service.js';
import { ReferralsModule } from '../referrals/referrals.module.js';
import { dateOnly, toDbDate } from '../subscriptions/subscription-access.service.js';
import { SuperAdminSessionGuard } from '../super-admin/auth/super-admin-session.guard.js';
import { superAdminActor, type SuperAdminActor } from '../super-admin/super-admin-audit.js';
import { InvoiceCancelDto, InvoiceDto, InvoiceListQueryDto, InvoicePaidDto, PaymentInvoiceDto, type InvoicePartyDto } from './business-invoices.dto.js';

const INVOICE_INCLUDE = {
  business: { select: { name: true } },
  createdBy: { select: { name: true } },
  lines: { orderBy: { position: 'asc' } },
} satisfies Prisma.BusinessInvoiceInclude;
type InvoiceRow = Prisma.BusinessInvoiceGetPayload<{ include: typeof INVOICE_INCLUDE }>;

// The issuer printed on the first invoice, before any has been saved.
const DEFAULT_ISSUER: InvoiceParty = { name: 'CloudMyHotel', address: null, gstin: null, phone: null, email: null };

// The party columns of a prefix ("issuer" or "billTo").
function partyColumns(prefix: 'issuer' | 'billTo', party: InvoicePartyDto): Record<string, string | null> {
  return {
    [`${prefix}Name`]: party.name,
    [`${prefix}Address`]: party.address ?? null,
    [`${prefix}Gstin`]: party.gstin ?? null,
    [`${prefix}Phone`]: party.phone ?? null,
    [`${prefix}Email`]: party.email ?? null,
  };
}

// Converts a row into the API response.
function toInvoice(row: InvoiceRow): BusinessInvoice {
  return {
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    businessId: row.businessId,
    businessName: row.business.name,
    status: row.status,
    invoiceDate: dateOnly(row.invoiceDate),
    dueDate: row.dueDate ? dateOnly(row.dueDate) : null,
    subscriptionId: row.subscriptionId,
    paymentId: row.paymentId,
    issuer: { name: row.issuerName, address: row.issuerAddress, gstin: row.issuerGstin, phone: row.issuerPhone, email: row.issuerEmail },
    billTo: { name: row.billToName, address: row.billToAddress, gstin: row.billToGstin, phone: row.billToPhone, email: row.billToEmail },
    lines: row.lines.map((line) => ({ description: line.description, quantity: line.quantity.toFixed(2), unitPrice: line.unitPrice.toFixed(2), amount: line.amount.toFixed(2) })),
    taxMode: row.taxMode,
    taxPercent: row.taxPercent.toFixed(2),
    subtotal: row.subtotal.toFixed(2),
    taxAmount: row.taxAmount.toFixed(2),
    total: row.total.toFixed(2),
    notes: row.notes,
    paidOn: row.paidOn ? dateOnly(row.paidOn) : null,
    paymentReference: row.paymentReference,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    cancellationReason: row.cancellationReason,
    createdByName: row.createdBy?.name ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class BusinessInvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly referrals: ReferralProgramService,
  ) {}

  // Invoices, newest first, filtered by business, status, and a search; with counters over all invoices of the filter's business.
  async list(query: InvoiceListQueryDto): Promise<BusinessInvoiceList> {
    const scope: Prisma.BusinessInvoiceWhereInput = query.businessId ? { businessId: query.businessId } : {};
    const where: Prisma.BusinessInvoiceWhereInput = {
      ...scope,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search ? { OR: [{ invoiceNumber: { contains: query.search, mode: 'insensitive' } }, { business: { name: { contains: query.search, mode: 'insensitive' } } }, { billToName: { contains: query.search, mode: 'insensitive' } }] } : {}),
    };
    const [rows, total, groups] = await this.prisma.$transaction([
      this.prisma.businessInvoice.findMany({ where, include: INVOICE_INCLUDE, orderBy: [{ invoiceDate: 'desc' }, { invoiceNumber: 'desc' }], ...pageArgs(query) }),
      this.prisma.businessInvoice.count({ where }),
      this.prisma.businessInvoice.groupBy({ by: ['status'], where: scope, _count: { _all: true }, _sum: { total: true }, orderBy: { status: 'asc' } }),
    ]);
    const group = (status: string) => groups.find((g) => g.status === status);
    const countOf = (status: string) => {
      const counted = group(status)?._count;
      return typeof counted === 'object' && counted ? (counted._all ?? 0) : 0;
    };
    return {
      items: rows.map(toInvoice),
      total,
      page: query.page,
      pageSize: query.pageSize,
      counts: { unpaid: countOf('ISSUED'), paid: countOf('PAID'), cancelled: countOf('CANCELLED'), unpaidAmount: group('ISSUED')?._sum?.total?.toFixed(2) ?? '0.00' },
    };
  }

  // One invoice.
  async get(id: string): Promise<BusinessInvoice> {
    const row = await this.prisma.businessInvoice.findUnique({ where: { id }, include: INVOICE_INCLUDE });
    if (!row) throw new NotFoundException('Invoice not found.');
    return toInvoice(row);
  }

  // What a new invoice for the business starts with.
  async draft(businessId: string): Promise<InvoiceDraft> {
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      select: { id: true, name: true, legalName: true, address: true, contactPhone: true, contactEmail: true, subscriptions: { orderBy: { startDate: 'desc' }, take: 20, select: { id: true, plan: true, startDate: true, endDate: true } } },
    });
    if (!business) throw new NotFoundException('Business not found.');
    return {
      businessId: business.id,
      businessName: business.name,
      billTo: billToOf(business),
      issuer: await this.lastIssuer(),
      subscriptions: business.subscriptions.map((s) => ({ id: s.id, plan: s.plan as SubscriptionPlan, startDate: dateOnly(s.startDate), endDate: dateOnly(s.endDate), listPrice: PLAN_LIST_PRICES[s.plan as SubscriptionPlan] ?? null })),
    };
  }

  // What the invoice of a subscription payment starts with.
  async paymentDraft(paymentId: string): Promise<PaymentInvoiceDraft> {
    const payment = await this.prisma.subscriptionPayment.findUnique({
      where: { id: paymentId },
      select: {
        id: true,
        amount: true,
        currency: true,
        paymentDate: true,
        method: true,
        referenceNumber: true,
        refundedAt: true,
        subscription: { select: { id: true, plan: true, termYears: true, startDate: true, endDate: true } },
        business: { select: { id: true, name: true, legalName: true, address: true, contactPhone: true, contactEmail: true } },
        invoices: { where: { status: { not: 'CANCELLED' } }, select: { id: true, invoiceNumber: true }, take: 1 },
      },
    });
    if (!payment) throw new NotFoundException('Payment not found.');
    checkInvoiceable(payment);
    return {
      paymentId: payment.id,
      businessId: payment.business.id,
      businessName: payment.business.name,
      amount: payment.amount.toFixed(2),
      paymentDate: dateOnly(payment.paymentDate),
      method: payment.method,
      referenceNumber: payment.referenceNumber,
      subscription: { id: payment.subscription.id, plan: payment.subscription.plan as SubscriptionPlan, termYears: payment.subscription.termYears, startDate: dateOnly(payment.subscription.startDate), endDate: dateOnly(payment.subscription.endDate) },
      billTo: billToOf(payment.business),
      issuer: await this.lastIssuer(),
      invoice: payment.invoices[0] ?? null,
      referralDiscount: await this.referrals.invoiceDiscount(this.prisma, payment.id).then((found) => (found ? { amount: found.discount.toFixed(2), code: found.code } : null)),
    };
  }

  // Generates the invoice of a subscription payment: paid on the payment date, the total is the amount received.
  async createFromPayment(paymentId: string, dto: PaymentInvoiceDto, actor: SuperAdminActor): Promise<BusinessInvoice> {
    const taxPercent = dto.taxMode === 'NONE' ? '0' : dto.taxPercent;
    return this.insertNumbered(dto.invoiceDate, async (tx, invoiceNumber) => {
      // The payment row is locked so two clicks at the same moment cannot both make an invoice for it.
      await tx.$queryRaw`SELECT 1 FROM "subscription_payments" WHERE "id" = ${paymentId}::uuid FOR UPDATE`;
      const payment = await tx.subscriptionPayment.findUnique({
        where: { id: paymentId },
        select: { businessId: true, subscriptionId: true, amount: true, currency: true, paymentDate: true, referenceNumber: true, refundedAt: true, invoices: { where: { status: { not: 'CANCELLED' } }, select: { invoiceNumber: true }, take: 1 } },
      });
      if (!payment) throw new NotFoundException('Payment not found.');
      checkInvoiceable(payment);
      if (payment.invoices[0]) throw new ConflictException(`Invoice ${payment.invoices[0].invoiceNumber} was already generated for this payment.`);
      const totals = inclusiveInvoiceTotals(payment.amount.toFixed(2), dto.taxMode, taxPercent);
      // A referral joining offer (owner request 2026-12-12) shows as the price before the discount and a discount line, so
      // the total stays the amount received.
      const offer = await this.referrals.invoiceDiscount(tx, paymentId);
      const discountEx = offer ? new Prisma.Decimal(inclusiveInvoiceTotals(offer.discount.toFixed(2), dto.taxMode, taxPercent).subtotal) : null;
      const lines = discountEx
        ? [
            { position: 1, description: dto.description, quantity: '1', unitPrice: new Prisma.Decimal(totals.subtotal).add(discountEx).toFixed(2), amount: new Prisma.Decimal(totals.subtotal).add(discountEx).toFixed(2) },
            { position: 2, description: `Referral joining offer (code ${offer!.code})`, quantity: '1', unitPrice: discountEx.neg().toFixed(2), amount: discountEx.neg().toFixed(2) },
          ]
        : [{ position: 1, description: dto.description, quantity: '1', unitPrice: totals.subtotal, amount: totals.subtotal }];
      const created = await tx.businessInvoice.create({
        data: {
          businessId: payment.businessId,
          invoiceNumber,
          status: 'PAID',
          invoiceDate: toDbDate(dto.invoiceDate),
          subscriptionId: payment.subscriptionId,
          paymentId,
          ...(partyColumns('issuer', dto.issuer) as { issuerName: string }),
          ...(partyColumns('billTo', dto.billTo) as { billToName: string }),
          taxMode: dto.taxMode,
          taxPercent,
          subtotal: totals.subtotal,
          taxAmount: totals.taxAmount,
          total: totals.total,
          notes: dto.notes ?? null,
          paidOn: payment.paymentDate,
          paymentReference: payment.referenceNumber,
          createdBySuperAdminId: actor.superAdminId,
          lines: { create: lines },
        },
        include: INVOICE_INCLUDE,
      });
      await this.audit.record({ ...actor, businessId: payment.businessId, action: 'business_invoice.created', entityType: 'BusinessInvoice', entityId: created.id, metadata: { invoiceNumber, total: totals.total, paymentId } }, tx);
      return created;
    });
  }

  // Creates an invoice with the next number of its year (retries if another invoice took the number at the same moment).
  async create(businessId: string, dto: InvoiceDto, actor: SuperAdminActor): Promise<BusinessInvoice> {
    const business = await this.prisma.business.findUnique({ where: { id: businessId }, select: { id: true } });
    if (!business) throw new NotFoundException('Business not found.');
    await this.checkSubscription(businessId, dto.subscriptionId ?? null);
    checkDates(dto);
    return this.insertNumbered(dto.invoiceDate, async (tx, invoiceNumber) => {
      const created = await tx.businessInvoice.create({
        data: { businessId, invoiceNumber, ...values(dto), createdBySuperAdminId: actor.superAdminId, lines: { create: lineRows(dto) } },
        include: INVOICE_INCLUDE,
      });
      await this.audit.record({ ...actor, businessId, action: 'business_invoice.created', entityType: 'BusinessInvoice', entityId: created.id, metadata: { invoiceNumber, total: created.total.toFixed(2) } }, tx);
      return created;
    });
  }

  // Saves an invoice with the next number of the invoice date's year (retried if another took the number at the same moment).
  private async insertNumbered(invoiceDate: string, insert: (tx: Prisma.TransactionClient, invoiceNumber: string) => Promise<InvoiceRow>): Promise<BusinessInvoice> {
    const year = Number(invoiceDate.slice(0, 4));
    for (let attempt = 0; ; attempt++) {
      try {
        const row = await this.prisma.$transaction(async (tx) => {
          const latest = await tx.businessInvoice.findFirst({ where: { invoiceNumber: { startsWith: `INV-${year}-` } }, orderBy: { invoiceNumber: 'desc' }, select: { invoiceNumber: true } });
          return insert(tx, formatInvoiceNumber(year, latest ? Number(latest.invoiceNumber.slice(-4)) + 1 : 1));
        });
        return toInvoice(row);
      } catch (error) {
        if (!isUniqueViolation(error) || attempt >= 2) throw error;
      }
    }
  }

  // The issuer details of the most recent invoice, so they are typed once. An invoice from before the product was renamed
  // (2026-12-17) gives its details with the new name.
  private async lastIssuer(): Promise<InvoiceParty> {
    const last = await this.prisma.businessInvoice.findFirst({ orderBy: { createdAt: 'desc' }, select: { issuerName: true, issuerAddress: true, issuerGstin: true, issuerPhone: true, issuerEmail: true } });
    return last ? { name: last.issuerName === 'CloudInn' ? DEFAULT_ISSUER.name : last.issuerName, address: last.issuerAddress, gstin: last.issuerGstin, phone: last.issuerPhone, email: last.issuerEmail } : DEFAULT_ISSUER;
  }

  // Saves every value of an unpaid invoice (its number and business stay).
  async update(id: string, dto: InvoiceDto, actor: SuperAdminActor): Promise<BusinessInvoice> {
    const existing = await this.unpaid(id);
    await this.checkSubscription(existing.businessId, dto.subscriptionId ?? null);
    checkDates(dto);
    const row = await this.prisma.$transaction(async (tx) => {
      await tx.businessInvoiceLine.deleteMany({ where: { invoiceId: id } });
      const updated = await tx.businessInvoice.update({ where: { id }, data: { ...values(dto), lines: { create: lineRows(dto) } }, include: INVOICE_INCLUDE });
      await this.audit.record({ ...actor, businessId: existing.businessId, action: 'business_invoice.updated', entityType: 'BusinessInvoice', entityId: id, metadata: { invoiceNumber: updated.invoiceNumber, total: updated.total.toFixed(2) } }, tx);
      return updated;
    });
    return toInvoice(row);
  }

  // Records that an unpaid invoice was paid.
  async markPaid(id: string, dto: InvoicePaidDto, actor: SuperAdminActor): Promise<BusinessInvoice> {
    const existing = await this.unpaid(id);
    if (dto.paidOn < dateOnly(existing.invoiceDate)) throw new BadRequestException(['The payment date cannot be before the invoice date.']);
    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.businessInvoice.update({ where: { id }, data: { status: 'PAID', paidOn: toDbDate(dto.paidOn), paymentReference: dto.paymentReference ?? null }, include: INVOICE_INCLUDE });
      await this.audit.record({ ...actor, businessId: existing.businessId, action: 'business_invoice.paid', entityType: 'BusinessInvoice', entityId: id, metadata: { invoiceNumber: updated.invoiceNumber, paidOn: dto.paidOn } }, tx);
      return updated;
    });
    return toInvoice(row);
  }

  // Cancels an invoice with a reason (it stays, marked cancelled): an unpaid one, or one generated from a payment (which
  // can then be generated again, for example with corrected details).
  async cancel(id: string, dto: InvoiceCancelDto, actor: SuperAdminActor): Promise<BusinessInvoice> {
    const found = await this.prisma.businessInvoice.findUnique({ where: { id }, select: { businessId: true, status: true, paymentId: true } });
    const existing = found?.status === 'PAID' && found.paymentId ? found : await this.unpaid(id);
    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.businessInvoice.update({ where: { id }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancellationReason: dto.reason }, include: INVOICE_INCLUDE });
      await this.audit.record({ ...actor, businessId: existing.businessId, action: 'business_invoice.cancelled', entityType: 'BusinessInvoice', entityId: id, metadata: { invoiceNumber: updated.invoiceNumber } }, tx);
      return updated;
    });
    return toInvoice(row);
  }

  // An invoice that may still change; 404 when missing, 409 when paid or cancelled.
  private async unpaid(id: string) {
    const existing = await this.prisma.businessInvoice.findUnique({ where: { id }, select: { businessId: true, status: true, invoiceDate: true } });
    if (!existing) throw new NotFoundException('Invoice not found.');
    if (existing.status !== 'ISSUED') throw new ConflictException(existing.status === 'PAID' ? 'This invoice is paid and can no longer change.' : 'This invoice is cancelled and can no longer change.');
    return existing;
  }

  // The chosen subscription must be the business's own.
  private async checkSubscription(businessId: string, subscriptionId: string | null): Promise<void> {
    if (!subscriptionId) return;
    const found = await this.prisma.businessSubscription.count({ where: { id: subscriptionId, businessId } });
    if (!found) throw new BadRequestException(['Choose one of this business’s subscriptions.']);
  }
}

// The bill-to party from the business's details.
function billToOf(business: { name: string; legalName: string | null; address: string | null; contactPhone: string | null; contactEmail: string | null }): InvoiceParty {
  return { name: business.legalName ?? business.name, address: business.address, gstin: null, phone: business.contactPhone, email: business.contactEmail };
}

// Only rupee payments that were not refunded get an invoice.
function checkInvoiceable(payment: { currency: string; refundedAt: Date | null }): void {
  if (payment.refundedAt) throw new ConflictException('This payment was refunded, so it gets no invoice.');
  if (payment.currency !== 'INR') throw new ConflictException(`Invoices are in rupees; this payment was received in ${payment.currency}.`);
}

// The due date may not be before the invoice date.
function checkDates(dto: InvoiceDto): void {
  if (dto.dueDate && dto.dueDate < dto.invoiceDate) throw new BadRequestException(['The due date cannot be before the invoice date.']);
}

// The stored values of the form (totals worked out here, never taken from the client).
function values(dto: InvoiceDto) {
  const taxPercent = dto.taxMode === 'NONE' ? '0' : dto.taxPercent;
  const totals = invoiceTotals(dto.lines, dto.taxMode, taxPercent);
  return {
    invoiceDate: toDbDate(dto.invoiceDate),
    dueDate: dto.dueDate ? toDbDate(dto.dueDate) : null,
    subscriptionId: dto.subscriptionId ?? null,
    ...(partyColumns('issuer', dto.issuer) as { issuerName: string }),
    ...(partyColumns('billTo', dto.billTo) as { billToName: string }),
    taxMode: dto.taxMode,
    taxPercent,
    subtotal: totals.subtotal,
    taxAmount: totals.taxAmount,
    total: totals.total,
    notes: dto.notes ?? null,
  };
}

// The line rows, in order.
function lineRows(dto: InvoiceDto) {
  return dto.lines.map((line, index) => ({ position: index + 1, description: line.description, quantity: line.quantity, unitPrice: line.unitPrice, amount: invoiceLineAmount(line) }));
}

@ApiTags('super admin business invoices')
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin')
export class BusinessInvoicesController {
  constructor(private readonly invoices: BusinessInvoicesService) {}

  @Get('invoices')
  @ApiOperation({ summary: 'Invoices to businesses (filter by business, status, search), newest first, with counters' })
  list(@Query() query: InvoiceListQueryDto): Promise<BusinessInvoiceList> {
    return this.invoices.list(query);
  }

  @Get('invoices/:invoiceId')
  @ApiOperation({ summary: 'One invoice' })
  get(@Param('invoiceId', ParseUUIDPipe) invoiceId: string): Promise<BusinessInvoice> {
    return this.invoices.get(invoiceId);
  }

  @Get('businesses/:businessId/invoice-draft')
  @ApiOperation({ summary: 'What a new invoice for the business starts with (its details, the last issuer, its subscriptions)' })
  draft(@Param('businessId', ParseUUIDPipe) businessId: string): Promise<InvoiceDraft> {
    return this.invoices.draft(businessId);
  }

  @Post('businesses/:businessId/invoices')
  @HttpCode(201)
  @ApiOperation({ summary: 'Create an invoice for the business (numbered at once)' })
  create(@Param('businessId', ParseUUIDPipe) businessId: string, @Body() body: InvoiceDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<BusinessInvoice> {
    return this.invoices.create(businessId, body, superAdminActor(auth, getClientMeta(req)));
  }

  @Get('subscription-payments/:paymentId/invoice-draft')
  @ApiOperation({ summary: 'What the invoice of a subscription payment starts with (the payment, the business, the last issuer, any invoice already made)' })
  paymentDraft(@Param('paymentId', ParseUUIDPipe) paymentId: string): Promise<PaymentInvoiceDraft> {
    return this.invoices.paymentDraft(paymentId);
  }

  @Post('subscription-payments/:paymentId/invoice')
  @HttpCode(201)
  @ApiOperation({ summary: 'Generate the invoice of a subscription payment (paid; total = amount received, GST included)' })
  createFromPayment(@Param('paymentId', ParseUUIDPipe) paymentId: string, @Body() body: PaymentInvoiceDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<BusinessInvoice> {
    return this.invoices.createFromPayment(paymentId, body, superAdminActor(auth, getClientMeta(req)));
  }

  @Put('invoices/:invoiceId')
  @ApiOperation({ summary: 'Save every value of an unpaid invoice' })
  update(@Param('invoiceId', ParseUUIDPipe) invoiceId: string, @Body() body: InvoiceDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<BusinessInvoice> {
    return this.invoices.update(invoiceId, body, superAdminActor(auth, getClientMeta(req)));
  }

  @Post('invoices/:invoiceId/paid')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark an unpaid invoice paid' })
  markPaid(@Param('invoiceId', ParseUUIDPipe) invoiceId: string, @Body() body: InvoicePaidDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<BusinessInvoice> {
    return this.invoices.markPaid(invoiceId, body, superAdminActor(auth, getClientMeta(req)));
  }

  @Post('invoices/:invoiceId/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cancel an unpaid invoice, or one generated from a payment, with a reason' })
  cancel(@Param('invoiceId', ParseUUIDPipe) invoiceId: string, @Body() body: InvoiceCancelDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<BusinessInvoice> {
    return this.invoices.cancel(invoiceId, body, superAdminActor(auth, getClientMeta(req)));
  }
}

// Registers the invoices.
@Module({ imports: [ReferralsModule], controllers: [BusinessInvoicesController], providers: [BusinessInvoicesService] })
export class BusinessInvoicesModule {}
