// Refunds, credit notes, and payment reversals (owner request 2026-12-02 "implement Refunds, credit notes and payment
// reversals"), for the active location, Admins and Managers only, always with a reason, every step audited.
//
// - Reversal: a payment recorded by mistake (wrong amount, bounced card) is cancelled by a REVERSAL entry for its full
//   amount. The original stays in the history; it no longer counts as paid on the reservation or on any bill it was
//   applied to. A payment can be reversed once, and not after part of it was refunded.
// - Refund of an advance: the part of a payment not applied to a bill (an advance on a cancelled reservation, or more
//   than the stay needs) is given back as a REFUND entry that names that payment.
// - Credit note: lowers a finalized bill's total (the amount includes tax, split at the bill's tax rate) with its own
//   number <CODE>-CN000001. If the guest has already paid more than the new total, the bill shows a refund due.
// - Refund of a bill credit: gives back what was paid above a bill's net total, as a REFUND entry on that bill.
//
// Payments, allocations, and credit notes are append-only (database triggers); nothing is edited or deleted. A bill's
// paid total and balance are worked out again after each step (recomputeBill).
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { splitCreditNote } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { nextSequenceValue } from '../common/database/number-sequence.js';
import type { AuditActor } from '../common/tenancy/property-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { scopeOf, type ReservationAccess } from '../reservations/reservations.service.js';
import { lockReservation } from './payment-guards.js';
import type { CreditNoteDto, RefundDto, ReversePaymentDto } from './dto/refunds.dto.js';

type Tx = Prisma.TransactionClient;
const ZERO = new Prisma.Decimal(0);

// A credit note number: <location code>-CN000001, one sequence per location.
export function formatCreditNoteNumber(locationCode: string, value: number): string {
  return `${locationCode.toUpperCase()}-CN${String(value).padStart(6, '0')}`;
}

// Works a bill's paid total and balance out again: payments applied to it that are not reversed, less refunds made from
// it; the balance is the net total (after credit notes) less that, never below 0. Returns the figures, with the refund due.
export async function recomputeBill(tx: Tx, billId: string): Promise<{ paid: Prisma.Decimal; net: Prisma.Decimal; balance: Prisma.Decimal; refundDue: Prisma.Decimal }> {
  const bill = await tx.bill.findUniqueOrThrow({ where: { id: billId }, select: { grandTotal: true, creditTotal: true } });
  const allocations = await tx.paymentAllocation.findMany({ where: { billId }, select: { amount: true, payment: { select: { reversedBy: { select: { id: true } } } } } });
  const applied = allocations.filter((a) => !a.payment.reversedBy).reduce((sum, a) => sum.add(a.amount), ZERO);
  const refunded = (await tx.payment.aggregate({ where: { billId, entryType: 'REFUND' }, _sum: { amount: true } }))._sum.amount ?? ZERO;
  const paid = applied.sub(refunded);
  const net = bill.grandTotal.sub(bill.creditTotal);
  const owed = net.sub(paid);
  const balance = owed.gt(0) ? owed : ZERO;
  await tx.bill.update({ where: { id: billId }, data: { paidTotal: paid, balanceDue: balance } });
  return { paid, net, balance, refundDue: owed.lt(0) ? owed.neg() : ZERO };
}

// What part of a payment can still be refunded: not reversed, less what is applied to bills and already refunded.
export function refundableOf(payment: { entryType: string; amount: Prisma.Decimal; reversedBy: unknown; allocations: { amount: Prisma.Decimal }[]; refunds: { amount: Prisma.Decimal }[] }): Prisma.Decimal {
  if (payment.entryType !== 'PAYMENT' || payment.reversedBy) return ZERO;
  const left = payment.amount.sub(payment.allocations.reduce((sum, a) => sum.add(a.amount), ZERO)).sub(payment.refunds.reduce((sum, r) => sum.add(r.amount), ZERO));
  return left.gt(0) ? left : ZERO;
}

@Injectable()
export class RefundsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // Loads a payment of the active location (its reservation not deleted), or answers 404.
  private async payment(access: ReservationAccess, paymentId: string) {
    const payment = await this.prisma.payment.findFirst({
      where: { id: paymentId, ...scopeOf(access), reservation: { deletedAt: null } },
      select: { id: true, reservationId: true, entryType: true, reservation: { select: { reservationNumber: true } } },
    });
    if (!payment) throw new NotFoundException('Payment not found.');
    return payment;
  }

  // Reverses a payment recorded by mistake (its full amount); the bills it was applied to are worked out again.
  async reverse(access: ReservationAccess, paymentId: string, dto: ReversePaymentDto, actor: AuditActor): Promise<void> {
    const found = await this.payment(access, paymentId);
    await this.prisma.$transaction(async (tx) => {
      await lockReservation(tx, found.reservationId);
      const payment = await tx.payment.findUniqueOrThrow({
        where: { id: paymentId },
        select: { id: true, entryType: true, method: true, amount: true, currencyCode: true, billId: true, reversedBy: { select: { id: true } }, refunds: { select: { id: true } }, allocations: { select: { billId: true } } },
      });
      if (payment.entryType !== 'PAYMENT') throw new BadRequestException(['Only a payment can be reversed, not a reversal or a refund.']);
      if (payment.reversedBy) throw new ConflictException('This payment has already been reversed.');
      if (payment.refunds.length > 0) throw new ConflictException('Part of this payment was refunded, so it cannot be reversed.');
      const reversal = await tx.payment.create({
        data: {
          ...scopeOf(access),
          reservationId: found.reservationId,
          entryType: 'REVERSAL',
          method: payment.method,
          amount: payment.amount,
          currencyCode: payment.currencyCode,
          notes: dto.reason,
          reversesPaymentId: payment.id,
          recordedByUserId: actor.businessUserId!,
        },
      });
      const bills = [...new Set([...payment.allocations.map((a) => a.billId), ...(payment.billId ? [payment.billId] : [])])];
      for (const billId of bills) await recomputeBill(tx, billId);
      await this.audit.record(
        {
          ...actor,
          ...scopeOf(access),
          action: 'reservation.payment_reversed',
          entityType: 'Reservation',
          entityId: found.reservationId,
          metadata: { reservationNumber: found.reservation.reservationNumber, paymentId: payment.id, reversalId: reversal.id, amount: payment.amount.toFixed(2), currencyCode: payment.currencyCode, method: payment.method, bills: bills.length },
        },
        tx,
      );
    });
  }

  // Refunds the unused part of an advance (not applied to a bill, not refunded yet).
  async refundPayment(access: ReservationAccess, paymentId: string, dto: RefundDto, actor: AuditActor): Promise<void> {
    const found = await this.payment(access, paymentId);
    const amount = new Prisma.Decimal(dto.amount);
    if (!amount.gt(0)) throw new BadRequestException(['The refund must be more than 0.']);
    await this.prisma.$transaction(async (tx) => {
      await lockReservation(tx, found.reservationId);
      const payment = await tx.payment.findUniqueOrThrow({
        where: { id: paymentId },
        select: { id: true, entryType: true, amount: true, currencyCode: true, reversedBy: { select: { id: true } }, allocations: { select: { amount: true } }, refunds: { select: { amount: true } } },
      });
      if (payment.entryType !== 'PAYMENT') throw new BadRequestException(['Only a payment can be refunded.']);
      if (payment.reversedBy) throw new ConflictException('This payment was reversed; there is nothing to refund.');
      const refundable = refundableOf(payment);
      if (!refundable.gt(0)) throw new ConflictException('Nothing of this payment is left to refund: it is applied to the bill. Refund a bill credit from the bill instead.');
      if (amount.gt(refundable)) throw new BadRequestException([`The refund is more than what is left of this payment (${payment.currencyCode} ${refundable.toFixed(2)}).`]);
      const refund = await tx.payment.create({
        data: {
          ...scopeOf(access),
          reservationId: found.reservationId,
          entryType: 'REFUND',
          method: dto.method,
          amount,
          currencyCode: payment.currencyCode,
          reference: dto.reference ?? null,
          notes: dto.reason,
          refundsPaymentId: payment.id,
          recordedByUserId: actor.businessUserId!,
        },
      });
      await this.audit.record(
        {
          ...actor,
          ...scopeOf(access),
          action: 'reservation.payment_refunded',
          entityType: 'Reservation',
          entityId: found.reservationId,
          metadata: { reservationNumber: found.reservation.reservationNumber, paymentId: payment.id, refundId: refund.id, amount: amount.toFixed(2), currencyCode: payment.currencyCode, method: dto.method },
        },
        tx,
      );
    });
  }

  // Loads a finalized bill of the active location (its reservation not deleted), or answers 404.
  private async bill(access: ReservationAccess, billId: string) {
    const bill = await this.prisma.bill.findFirst({
      where: { id: billId, ...scopeOf(access), stay: { reservationRoom: { reservation: { deletedAt: null } } } },
      select: { id: true, billNumber: true, status: true, currencyCode: true, taxRatePercent: true, location: { select: { code: true } }, stay: { select: { reservationRoom: { select: { reservationId: true, reservation: { select: { reservationNumber: true } } } } } } },
    });
    if (!bill) throw new NotFoundException('Bill not found.');
    if (bill.status !== 'FINALIZED') throw new ConflictException('Only a finalized bill can have a credit note or a refund.');
    return bill;
  }

  // Issues a credit note on a finalized bill (never more than its net total).
  async creditNote(access: ReservationAccess, billId: string, dto: CreditNoteDto, actor: AuditActor): Promise<void> {
    const bill = await this.bill(access, billId);
    const amount = new Prisma.Decimal(dto.amount);
    if (!amount.gt(0)) throw new BadRequestException(['The credit note must be more than 0.']);
    const reservationId = bill.stay.reservationRoom.reservationId;
    await this.prisma.$transaction(async (tx) => {
      await lockReservation(tx, reservationId);
      const current = await tx.bill.findUniqueOrThrow({ where: { id: billId }, select: { grandTotal: true, creditTotal: true } });
      const net = current.grandTotal.sub(current.creditTotal);
      if (!net.gt(0)) throw new ConflictException('This bill has already been credited in full.');
      if (amount.gt(net)) throw new BadRequestException([`The credit note is more than the bill's total after earlier credit notes (${bill.currencyCode} ${net.toFixed(2)}).`]);
      const { taxableCents, taxCents } = splitCreditNote(Math.round(amount.toNumber() * 100), bill.taxRatePercent.toNumber());
      const number = formatCreditNoteNumber(bill.location.code, await nextSequenceValue(tx, scopeOf(access), 'CREDIT_NOTE'));
      const note = await tx.creditNote.create({
        data: {
          ...scopeOf(access),
          billId,
          creditNoteNumber: number,
          amount,
          taxableAmount: new Prisma.Decimal(taxableCents).div(100),
          taxAmount: new Prisma.Decimal(taxCents).div(100),
          reason: dto.reason,
          createdByUserId: actor.businessUserId!,
        },
      });
      await tx.bill.update({ where: { id: billId }, data: { creditTotal: current.creditTotal.add(amount) } });
      await recomputeBill(tx, billId);
      await this.audit.record(
        {
          ...actor,
          ...scopeOf(access),
          action: 'bill.credit_note_issued',
          entityType: 'Reservation',
          entityId: reservationId,
          metadata: { reservationNumber: bill.stay.reservationRoom.reservation.reservationNumber, billNumber: bill.billNumber, creditNoteId: note.id, creditNoteNumber: number, amount: amount.toFixed(2), currencyCode: bill.currencyCode },
        },
        tx,
      );
    });
  }

  // Refunds what was paid above a bill's net total (after credit notes or an overpayment).
  async refundBill(access: ReservationAccess, billId: string, dto: RefundDto, actor: AuditActor): Promise<void> {
    const bill = await this.bill(access, billId);
    const amount = new Prisma.Decimal(dto.amount);
    if (!amount.gt(0)) throw new BadRequestException(['The refund must be more than 0.']);
    const reservationId = bill.stay.reservationRoom.reservationId;
    await this.prisma.$transaction(async (tx) => {
      await lockReservation(tx, reservationId);
      const { refundDue } = await recomputeBill(tx, billId);
      if (!refundDue.gt(0)) throw new ConflictException('Nothing is due to be refunded on this bill.');
      if (amount.gt(refundDue)) throw new BadRequestException([`The refund is more than the refund due (${bill.currencyCode} ${refundDue.toFixed(2)}).`]);
      const refund = await tx.payment.create({
        data: {
          ...scopeOf(access),
          reservationId,
          billId,
          entryType: 'REFUND',
          method: dto.method,
          amount,
          currencyCode: bill.currencyCode,
          reference: dto.reference ?? null,
          notes: dto.reason,
          recordedByUserId: actor.businessUserId!,
        },
      });
      await recomputeBill(tx, billId);
      await this.audit.record(
        {
          ...actor,
          ...scopeOf(access),
          action: 'bill.refunded',
          entityType: 'Reservation',
          entityId: reservationId,
          metadata: { reservationNumber: bill.stay.reservationRoom.reservation.reservationNumber, billNumber: bill.billNumber, refundId: refund.id, amount: amount.toFixed(2), currencyCode: bill.currencyCode, method: dto.method },
        },
        tx,
      );
    });
  }
}
