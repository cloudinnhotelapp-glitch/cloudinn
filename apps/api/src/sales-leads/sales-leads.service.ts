// Sales leads (owner request 2026-12-08): saves the landing page's Contact us form, tells the Super Admins, and lists the
// leads with their follow-up for the Super Admin console.
import { Injectable, NotFoundException } from '@nestjs/common';
import type { Paginated, SalesLeadRow } from '@hms/shared';
import type { Prisma, SalesLead } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import type { ClientMeta } from '../common/http/client-meta.js';
import { pageArgs, toPage } from '../common/http/pagination.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { notifySuperAdmins } from '../resellers/reseller-notifications.js';
import { ReferralProgramService } from '../referrals/referral-program.service.js';
import type { SuperAdminActor } from '../super-admin/super-admin-audit.js';
import type { SalesLeadListQueryDto, SubmitSalesLeadDto, UpdateSalesLeadDto } from './sales-leads.dto.js';

// The plan names used in the Super Admin's notice.
const PLAN_WORDS: Record<string, string> = { MONTHLY: 'Monthly', QUARTERLY: 'Quarterly', HALF_YEARLY: 'Half-yearly', YEARLY: 'Yearly', CUSTOM: 'Custom' };

@Injectable()
export class SalesLeadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly referrals: ReferralProgramService,
  ) {}

  // Saves a lead and tells the Super Admins. A filled-in bot trap is accepted without saving, so bots learn nothing.
  async submit(dto: SubmitSalesLeadDto, meta: ClientMeta): Promise<{ received: true }> {
    if (dto.website) return { received: true };
    await this.prisma.$transaction(async (tx) => {
      // A valid code of a live referring business is kept; any other code is ignored (the enquiry is still saved).
      const referralCode = dto.referralCode ? await this.referrals.findActiveCode(tx, dto.referralCode) : null;
      const lead = await tx.salesLead.create({
        data: {
          contactName: dto.contactName,
          businessName: dto.businessName,
          phone: dto.phone,
          email: dto.email ?? null,
          city: dto.city ?? null,
          rooms: dto.rooms ?? null,
          interestedPlan: dto.interestedPlan ?? null,
          message: dto.message ?? null,
          ipAddress: meta.ipAddress?.slice(0, 64) ?? null,
          userAgent: meta.userAgent?.slice(0, 500) ?? null,
          referralCodeId: referralCode?.id ?? null,
        },
      });
      const plan = dto.interestedPlan ? `, asked about the ${PLAN_WORDS[dto.interestedPlan]} plan` : '';
      const rooms = dto.rooms ? `, ${dto.rooms} room${dto.rooms === 1 ? '' : 's'}` : '';
      await notifySuperAdmins(tx, { title: 'New sales lead', body: `${dto.businessName} (${dto.contactName}, ${dto.phone}${rooms}${plan}) asked to be contacted${referralCode ? ` (referred by ${referralCode.business.name}, code ${referralCode.code})` : ''}.`, link: `/super-admin/sales-leads?lead=${lead.id}` });
    });
    return { received: true };
  }

  // Leads, newest first, filtered by status and a search over name, hotel, phone, email, and city.
  async list(query: SalesLeadListQueryDto): Promise<Paginated<SalesLeadRow>> {
    const where: Prisma.SalesLeadWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.source ? { source: query.source } : {}),
      ...(query.search
        ? {
            OR: (['contactName', 'businessName', 'phone', 'email', 'city'] as const).map((key) => ({ [key]: { contains: query.search!, mode: 'insensitive' as const } })),
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.salesLead.findMany({ where, include: DEMO_END, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...pageArgs(query) }),
      this.prisma.salesLead.count({ where }),
    ]);
    return toPage(rows.map(rowView), total, query);
  }

  // Changes a lead's status or the Super Admin's notes, with an audit entry.
  async update(id: string, dto: UpdateSalesLeadDto, actor: SuperAdminActor): Promise<SalesLeadRow> {
    const existing = await this.prisma.salesLead.findUnique({ where: { id }, include: DEMO_END });
    if (!existing) throw new NotFoundException('Lead not found.');
    const data: Prisma.SalesLeadUpdateInput = {};
    if (dto.status !== undefined && dto.status !== existing.status) data.status = dto.status;
    if (dto.internalRemarks !== undefined && dto.internalRemarks !== existing.internalRemarks) data.internalRemarks = dto.internalRemarks;
    if (Object.keys(data).length === 0) return rowView(existing);
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.salesLead.update({ where: { id }, data, include: DEMO_END });
      await this.audit.record(
        {
          ...actor,
          action: 'sales_lead.updated',
          entityType: 'SalesLead',
          entityId: id,
          metadata: { changedFields: Object.keys(data), ...(data.status ? { status: { from: existing.status, to: row.status } } : {}) },
        },
        tx,
      );
      return row;
    });
    return rowView(updated);
  }

  // Deletes a lead (owner request 2026-12-21). A demo or referral that came from it stays, without the link.
  async remove(id: string, actor: SuperAdminActor): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const lead = await tx.salesLead.findUnique({ where: { id }, select: { businessName: true, status: true, source: true } });
      const { count } = await tx.salesLead.deleteMany({ where: { id } });
      if (!lead || count === 0) throw new NotFoundException('Lead not found.');
      await this.audit.record({ ...actor, action: 'sales_lead.deleted', entityType: 'SalesLead', entityId: id, metadata: lead }, tx);
    });
  }
}

// The end time of the lead's 1-Day Demo, when it asked for one (owner request 2026-12-11).
const DEMO_END = {
  demoAccesses: { select: { expiresAt: true }, orderBy: { createdAt: 'desc' }, take: 1 },
  referralCode: { select: { code: true, business: { select: { name: true } } } },
} as const satisfies Prisma.SalesLeadInclude;

// Converts a row into the API shape (the visitor's IP and browser stay on the server).
function rowView(row: SalesLead & { demoAccesses: { expiresAt: Date }[]; referralCode: { code: string; business: { name: string } } | null }): SalesLeadRow {
  return {
    id: row.id,
    contactName: row.contactName,
    businessName: row.businessName,
    phone: row.phone,
    email: row.email,
    city: row.city,
    rooms: row.rooms,
    interestedPlan: row.interestedPlan,
    message: row.message,
    status: row.status,
    internalRemarks: row.internalRemarks,
    source: row.source,
    demoExpiresAt: row.demoAccesses[0]?.expiresAt.toISOString() ?? null,
    referral: row.referralCode ? { code: row.referralCode.code, referrerName: row.referralCode.business.name } : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
