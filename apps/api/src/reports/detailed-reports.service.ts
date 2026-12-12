// Detailed reports of one location (owner request 2026-12-12): Revenue, Monthly GST Statement, Monthly Non-GST Statement,
// Guest Rate Report, and Payout Report. Read live, limited to the user's business and active location; bills of deleted
// reservations and archived payouts are left out, as in every other report.
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DETAILED_REPORT_INFO, PAYMENT_METHOD_LABELS, REPORT_MAX_DAYS, type DetailedReport, type DetailedReportKind, type PaymentMethod, type ReportColumn, type ReportSection } from '@hms/shared';
import { dateOnly, formatDateOnly, todayInTimeZone, zonedDateTime } from '../common/time/location-date.js';
import type { PropertyScope } from '../common/tenancy/property-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { addDays, daysBetween, fromCents, monthRange, nightsWithin, splitGst, toCents } from './detailed-report-rules.js';

// The location fields every report needs.
interface ReportLocation {
  name: string;
  currencyCode: string;
  taxNumber: string | null;
  timezone: string;
}

// The period of one report, as hotel dates and as exact moments (midnight hotel time).
interface Period {
  from: string;
  to: string;
  month: string | null;
  first: Date;
  afterLast: Date;
  start: Date;
  end: Date;
  timezone: string;
}

const BOOKED = { in: ['RESERVED' as const, 'CHECKED_IN' as const, 'CHECKED_OUT' as const] };
const ROOM_STATUS: Record<string, string> = { RESERVED: 'Reserved', CHECKED_IN: 'In house', CHECKED_OUT: 'Checked out' };
const col = (label: string, kind: ReportColumn['kind'] = 'text'): ReportColumn => ({ label, kind });
const methodLabel = (method: PaymentMethod) => PAYMENT_METHOD_LABELS[method] ?? method;

// Service that builds the detailed reports.
@Injectable()
export class DetailedReportsService {
  constructor(private readonly prisma: PrismaService) {}

  // Builds one report. Range reports default to this month up to today; monthly reports default to this month.
  async build(scope: PropertyScope, kind: DetailedReportKind, query: { from?: string; to?: string; month?: string }): Promise<DetailedReport> {
    const location = await this.prisma.location.findFirst({
      where: { id: scope.locationId, businessId: scope.businessId },
      select: { name: true, currencyCode: true, taxNumber: true, timezone: true },
    });
    if (!location) throw new NotFoundException('Location not found.');
    const period = this.period(location, DETAILED_REPORT_INFO[kind].period, query);
    const body =
      kind === 'revenue'
        ? await this.revenue(scope, location, period)
        : kind === 'gst-statement'
          ? await this.gstStatement(scope, period)
          : kind === 'non-gst-statement'
            ? await this.nonGstStatement(scope, period)
            : kind === 'guest-rates'
              ? await this.guestRates(scope, period)
              : await this.payouts(scope, period);
    return {
      kind,
      title: DETAILED_REPORT_INFO[kind].title,
      location: { name: location.name, currencyCode: location.currencyCode, taxNumber: location.taxNumber },
      from: period.from,
      to: period.to,
      month: period.month,
      ...body,
    };
  }

  // Works out the period from the query, and checks it.
  private period(location: ReportLocation, mode: 'range' | 'month', query: { from?: string; to?: string; month?: string }): Period {
    const today = todayInTimeZone(location.timezone);
    let from: string;
    let to: string;
    let month: string | null = null;
    if (mode === 'month') {
      month = query.month ?? today.slice(0, 7);
      ({ from, to } = monthRange(month));
    } else {
      to = query.to ?? today;
      from = query.from ?? `${to.slice(0, 7)}-01`;
      const days = daysBetween(from, to);
      if (days < 1) throw new BadRequestException('The first day must not be after the last day.');
      if (days > REPORT_MAX_DAYS) throw new BadRequestException(`A report can cover at most ${REPORT_MAX_DAYS} days.`);
    }
    return {
      from,
      to,
      month,
      first: dateOnly(from),
      afterLast: dateOnly(addDays(to, 1)),
      start: zonedDateTime(from, '00:00', location.timezone),
      end: zonedDateTime(addDays(to, 1), '00:00', location.timezone),
      timezone: location.timezone,
    };
  }

  // Finalized bills of the period (reservations not deleted), with their lines, room, and guest.
  private finalizedBills(scope: PropertyScope, period: Period) {
    return this.prisma.bill.findMany({
      where: { ...scope, status: 'FINALIZED', finalizedAt: { gte: period.start, lt: period.end }, stay: { reservationRoom: { reservation: { deletedAt: null } } } },
      orderBy: [{ finalizedAt: 'asc' }, { billNumber: 'asc' }],
      select: {
        billNumber: true,
        finalizedAt: true,
        taxRatePercent: true,
        subtotal: true,
        taxTotal: true,
        grandTotal: true,
        paidTotal: true,
        creditTotal: true,
        balanceDue: true,
        charges: { select: { type: true, amount: true, isTaxable: true } },
        stay: { select: { reservationRoom: { select: { taxExempt: true, taxExemptReason: true, room: { select: { roomNumber: true } }, reservation: { select: { guest: { select: { fullName: true } } } } } } } },
      },
    });
  }

  // Revenue: billed revenue day by day (by the day each bill was finalized), with credit notes and payments collected.
  private async revenue(scope: PropertyScope, location: ReportLocation, period: Period): Promise<Pick<DetailedReport, 'summary' | 'sections' | 'notes'>> {
    const notDeleted = { stay: { reservationRoom: { reservation: { deletedAt: null } } } };
    const [bills, credits, payments] = await Promise.all([
      this.finalizedBills(scope, period),
      this.prisma.creditNote.findMany({ where: { ...scope, createdAt: { gte: period.start, lt: period.end }, bill: notDeleted }, select: { amount: true, createdAt: true } }),
      this.prisma.payment.findMany({ where: { ...scope, receivedAt: { gte: period.start, lt: period.end }, reservation: { deletedAt: null } }, select: { entryType: true, amount: true, receivedAt: true } }),
    ]);
    type Day = { bills: number; room: number; discount: number; services: number; other: number; tax: number; total: number; credits: number; collected: number };
    const days = new Map<string, Day>();
    for (let index = 0; index < daysBetween(period.from, period.to); index += 1) {
      days.set(addDays(period.from, index), { bills: 0, room: 0, discount: 0, services: 0, other: 0, tax: 0, total: 0, credits: 0, collected: 0 });
    }
    const dayOf = (moment: Date) => days.get(todayInTimeZone(location.timezone, moment));
    for (const bill of bills) {
      const day = dayOf(bill.finalizedAt!);
      if (!day) continue;
      day.bills += 1;
      day.tax += toCents(bill.taxTotal);
      day.total += toCents(bill.grandTotal);
      for (const charge of bill.charges) {
        const value = toCents(charge.amount);
        if (charge.type === 'ROOM' || charge.type === 'EXTRA_BED') day.room += value;
        else if (charge.type === 'DISCOUNT') day.discount += value;
        else if (charge.type === 'RESTAURANT' || charge.type === 'FOOD' || charge.type === 'SERVICE') day.services += value;
        else if (charge.type === 'ADDITIONAL') day.other += value;
      }
    }
    for (const credit of credits) {
      const day = dayOf(credit.createdAt);
      if (day) day.credits += toCents(credit.amount);
    }
    for (const payment of payments) {
      const day = dayOf(payment.receivedAt);
      if (day) day.collected += payment.entryType === 'PAYMENT' ? toCents(payment.amount) : -toCents(payment.amount);
    }
    const sum = { bills: 0, room: 0, discount: 0, services: 0, other: 0, tax: 0, total: 0, credits: 0, collected: 0 } satisfies Day;
    const rows = [...days].map(([date, day]) => {
      for (const key of Object.keys(sum) as (keyof Day)[]) sum[key] += day[key];
      return [date, String(day.bills), fromCents(day.room), fromCents(day.discount), fromCents(day.services), fromCents(day.other), fromCents(day.tax), fromCents(day.total), fromCents(day.credits), fromCents(day.total - day.credits), fromCents(day.collected)];
    });
    return {
      summary: [
        { label: 'Total billed', value: fromCents(sum.total), kind: 'money' },
        { label: 'Net revenue', value: fromCents(sum.total - sum.credits), kind: 'money' },
        { label: 'Tax billed', value: fromCents(sum.tax), kind: 'money' },
        { label: 'Payments collected', value: fromCents(sum.collected), kind: 'money' },
        { label: 'Bills finalized', value: String(sum.bills), kind: 'number' },
      ],
      sections: [
        {
          title: 'Day by day',
          columns: [col('Date', 'date'), col('Bills', 'number'), col('Room charges', 'money'), col('Discounts', 'money'), col('Food & services', 'money'), col('Other charges', 'money'), col('Tax', 'money'), col('Total billed', 'money'), col('Credit notes', 'money'), col('Net revenue', 'money'), col('Collected', 'money')],
          rows,
          totals: ['Total', String(sum.bills), fromCents(sum.room), fromCents(sum.discount), fromCents(sum.services), fromCents(sum.other), fromCents(sum.tax), fromCents(sum.total), fromCents(sum.credits), fromCents(sum.total - sum.credits), fromCents(sum.collected)],
          empty: 'No days in this range.',
        },
      ],
      notes: [
        'Revenue is counted on the day each bill was finalized (at checkout). Room charges include extra beds; discounts are shown as negative amounts.',
        'Net revenue is the total billed less credit notes issued that day. Collected is payments received that day, less reversals and refunds.',
      ],
    };
  }

  // Monthly GST Statement: every finalized bill with GST in the month, then the credit notes on such bills, then the
  // totals by GST rate.
  private async gstStatement(scope: PropertyScope, period: Period): Promise<Pick<DetailedReport, 'summary' | 'sections' | 'notes'>> {
    const [allBills, credits] = await Promise.all([
      this.finalizedBills(scope, period),
      this.prisma.creditNote.findMany({
        where: { ...scope, createdAt: { gte: period.start, lt: period.end }, taxAmount: { gt: 0 }, bill: { stay: { reservationRoom: { reservation: { deletedAt: null } } } } },
        orderBy: [{ createdAt: 'asc' }, { creditNoteNumber: 'asc' }],
        select: { creditNoteNumber: true, createdAt: true, amount: true, taxableAmount: true, taxAmount: true, bill: { select: { billNumber: true, taxRatePercent: true, stay: { select: { reservationRoom: { select: { reservation: { select: { guest: { select: { fullName: true } } } } } } } } } } },
      }),
    ]);
    const bills = allBills.filter((bill) => toCents(bill.taxTotal) !== 0);
    const total = { taxable: 0, exempt: 0, cgst: 0, sgst: 0, tax: 0, amount: 0 };
    const byRate = new Map<string, { bills: number; taxable: number; cgst: number; sgst: number }>();
    const rate = (value: { toString(): string }) => Number(value.toString()).toFixed(2);
    const billRows = bills.map((bill) => {
      const taxable = bill.charges.filter((c) => c.type !== 'TAX' && c.isTaxable).reduce((s, c) => s + toCents(c.amount), 0);
      const exempt = bill.charges.filter((c) => c.type !== 'TAX' && !c.isTaxable).reduce((s, c) => s + toCents(c.amount), 0);
      const tax = toCents(bill.taxTotal);
      const { cgst, sgst } = splitGst(tax);
      total.taxable += taxable;
      total.exempt += exempt;
      total.cgst += cgst;
      total.sgst += sgst;
      total.tax += tax;
      total.amount += toCents(bill.grandTotal);
      const key = rate(bill.taxRatePercent);
      const entry = byRate.get(key) ?? { bills: 0, taxable: 0, cgst: 0, sgst: 0 };
      entry.bills += 1;
      entry.taxable += taxable;
      entry.cgst += cgst;
      entry.sgst += sgst;
      byRate.set(key, entry);
      const room = bill.stay.reservationRoom;
      return [todayInTimeZone(period.timezone, bill.finalizedAt!), bill.billNumber ?? '', room.reservation.guest.fullName, room.room.roomNumber, fromCents(taxable), fromCents(exempt), key, fromCents(cgst), fromCents(sgst), fromCents(tax), fromCents(toCents(bill.grandTotal))];
    });
    const credit = { taxable: 0, cgst: 0, sgst: 0, tax: 0, amount: 0 };
    const creditRows = credits.map((note) => {
      const tax = toCents(note.taxAmount);
      const { cgst, sgst } = splitGst(tax);
      credit.taxable += toCents(note.taxableAmount);
      credit.cgst += cgst;
      credit.sgst += sgst;
      credit.tax += tax;
      credit.amount += toCents(note.amount);
      return [todayInTimeZone(period.timezone, note.createdAt), note.creditNoteNumber, note.bill.billNumber ?? '', note.bill.stay.reservationRoom.reservation.guest.fullName, rate(note.bill.taxRatePercent), fromCents(toCents(note.taxableAmount)), fromCents(cgst), fromCents(sgst), fromCents(tax), fromCents(toCents(note.amount))];
    });
    const rateRows = [...byRate].sort(([a], [b]) => Number(a) - Number(b)).map(([key, entry]) => [key, String(entry.bills), fromCents(entry.taxable), fromCents(entry.cgst), fromCents(entry.sgst), fromCents(entry.cgst + entry.sgst)]);
    return {
      summary: [
        { label: 'Taxable value', value: fromCents(total.taxable - credit.taxable), kind: 'money' },
        { label: 'CGST', value: fromCents(total.cgst - credit.cgst), kind: 'money' },
        { label: 'SGST', value: fromCents(total.sgst - credit.sgst), kind: 'money' },
        { label: 'Net GST', value: fromCents(total.tax - credit.tax), kind: 'money' },
        { label: 'GST bills', value: String(bills.length), kind: 'number' },
      ],
      sections: [
        {
          title: 'Bills with GST',
          columns: [col('Date', 'date'), col('Bill no.'), col('Guest'), col('Room'), col('Taxable value', 'money'), col('Non-taxable', 'money'), col('GST %', 'percent'), col('CGST', 'money'), col('SGST', 'money'), col('Total GST', 'money'), col('Bill total', 'money')],
          rows: billRows,
          totals: ['Total', '', '', '', fromCents(total.taxable), fromCents(total.exempt), '', fromCents(total.cgst), fromCents(total.sgst), fromCents(total.tax), fromCents(total.amount)],
          empty: 'No bills with GST in this month.',
        },
        {
          title: 'Credit notes on GST bills',
          columns: [col('Date', 'date'), col('Credit note no.'), col('Bill no.'), col('Guest'), col('GST %', 'percent'), col('Taxable value', 'money'), col('CGST', 'money'), col('SGST', 'money'), col('Total GST', 'money'), col('Amount', 'money')],
          rows: creditRows,
          totals: creditRows.length ? ['Total', '', '', '', '', fromCents(credit.taxable), fromCents(credit.cgst), fromCents(credit.sgst), fromCents(credit.tax), fromCents(credit.amount)] : null,
          empty: 'No credit notes on GST bills in this month.',
        },
        {
          title: 'By GST rate',
          columns: [col('GST %', 'percent'), col('Bills', 'number'), col('Taxable value', 'money'), col('CGST', 'money'), col('SGST', 'money'), col('Total GST', 'money')],
          rows: rateRows,
          totals: rateRows.length ? ['Total', String(bills.length), fromCents(total.taxable), fromCents(total.cgst), fromCents(total.sgst), fromCents(total.tax)] : null,
          empty: 'No bills with GST in this month.',
        },
      ],
      notes: [
        'Bills are listed by the day they were finalized. A hotel room is supplied where the hotel is, so GST is split equally into CGST and SGST.',
        'The key figures are net of credit notes issued in the month.',
      ],
    };
  }

  // Monthly Non-GST Statement: every finalized bill without GST in the month, with the reason.
  private async nonGstStatement(scope: PropertyScope, period: Period): Promise<Pick<DetailedReport, 'summary' | 'sections' | 'notes'>> {
    const bills = (await this.finalizedBills(scope, period)).filter((bill) => toCents(bill.taxTotal) === 0);
    const total = { amount: 0, credits: 0, paid: 0, balance: 0 };
    const rows = bills.map((bill) => {
      const room = bill.stay.reservationRoom;
      const reason = room.taxExempt ? `Billed without GST${room.taxExemptReason ? `: ${room.taxExemptReason}` : ''}` : toCents(bill.taxRatePercent) === 0 ? 'No GST rate set for the location' : 'No taxable charges';
      total.amount += toCents(bill.grandTotal);
      total.credits += toCents(bill.creditTotal);
      total.paid += toCents(bill.paidTotal);
      total.balance += toCents(bill.balanceDue);
      return [todayInTimeZone(period.timezone, bill.finalizedAt!), bill.billNumber ?? '', room.reservation.guest.fullName, room.room.roomNumber, reason, fromCents(toCents(bill.grandTotal)), fromCents(toCents(bill.creditTotal)), fromCents(toCents(bill.grandTotal) - toCents(bill.creditTotal)), fromCents(toCents(bill.paidTotal)), fromCents(toCents(bill.balanceDue))];
    });
    return {
      summary: [
        { label: 'Bills without GST', value: String(bills.length), kind: 'number' },
        { label: 'Total billed', value: fromCents(total.amount), kind: 'money' },
        { label: 'Net of credit notes', value: fromCents(total.amount - total.credits), kind: 'money' },
        { label: 'Still unpaid', value: fromCents(total.balance), kind: 'money' },
      ],
      sections: [
        {
          title: 'Bills without GST',
          columns: [col('Date', 'date'), col('Bill no.'), col('Guest'), col('Room'), col('Reason'), col('Bill total', 'money'), col('Credit notes', 'money'), col('Net total', 'money'), col('Paid', 'money'), col('Balance', 'money')],
          rows,
          totals: ['Total', '', '', '', '', fromCents(total.amount), fromCents(total.credits), fromCents(total.amount - total.credits), fromCents(total.paid), fromCents(total.balance)],
          empty: 'No bills without GST in this month.',
        },
      ],
      notes: ['Bills are listed by the day they were finalized. Paid and balance are as of now.'],
    };
  }

  // Guest Rate Report: the rate each booking arriving in the range was given, against the room's standard rate.
  private async guestRates(scope: PropertyScope, period: Period): Promise<Pick<DetailedReport, 'summary' | 'sections' | 'notes'>> {
    const bookings = await this.prisma.reservationRoom.findMany({
      where: { ...scope, status: BOOKED, startDate: { gte: period.first, lt: period.afterLast }, reservation: { deletedAt: null } },
      orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }],
      select: {
        startDate: true,
        endDate: true,
        status: true,
        nightlyRate: true,
        extraBeds: true,
        extraBedRate: true,
        rateOverridden: true,
        rateOverrideReason: true,
        discountPercent: true,
        discountAmount: true,
        taxExempt: true,
        hourly: true,
        bookedHours: true,
        room: { select: { roomNumber: true, standardRate: true, roomType: { select: { name: true } } } },
        reservation: { select: { reservationNumber: true, source: true, guest: { select: { fullName: true, phone: true } } } },
      },
    });
    let nights = 0;
    let valueCents = 0;
    let below = 0;
    let ratedNights = 0;
    let ratedCents = 0;
    const rows = bookings.map((booking) => {
      const rateCents = toCents(booking.nightlyRate);
      const standardCents = toCents(booking.room.standardRate);
      const stayNights = booking.hourly ? 0 : nightsWithin(booking.startDate, booking.endDate, booking.startDate, booking.endDate);
      const value = booking.hourly ? rateCents : stayNights * (rateCents + booking.extraBeds * toCents(booking.extraBedRate));
      nights += stayNights;
      valueCents += value;
      if (!booking.hourly) {
        ratedNights += stayNights;
        ratedCents += stayNights * rateCents;
        if (rateCents < standardCents) below += 1;
      }
      const discount = booking.discountPercent != null ? `${Number(booking.discountPercent.toString())}%` : booking.discountAmount != null ? fromCents(toCents(booking.discountAmount)) : '';
      const notes = [booking.rateOverridden ? `Rate changed${booking.rateOverrideReason ? `: ${booking.rateOverrideReason}` : ''}` : '', booking.taxExempt ? 'Without GST' : '', booking.extraBeds ? `${booking.extraBeds} extra bed${booking.extraBeds === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ');
      return [
        formatDateOnly(booking.startDate),
        booking.reservation.reservationNumber,
        booking.reservation.guest.fullName,
        booking.reservation.guest.phone ?? '',
        booking.room.roomNumber,
        booking.room.roomType.name,
        booking.hourly ? `${booking.bookedHours ?? 0} hours` : `${stayNights} night${stayNights === 1 ? '' : 's'}`,
        booking.hourly ? '' : fromCents(standardCents),
        fromCents(rateCents),
        booking.hourly ? '' : fromCents(rateCents - standardCents),
        discount,
        fromCents(value),
        booking.reservation.source ?? '',
        ROOM_STATUS[booking.status] ?? booking.status,
        notes,
      ];
    });
    return {
      summary: [
        { label: 'Bookings arriving', value: String(bookings.length), kind: 'number' },
        { label: 'Average rate per night', value: fromCents(ratedNights ? Math.round(ratedCents / ratedNights) : 0), kind: 'money' },
        { label: 'Below standard rate', value: String(below), kind: 'number' },
        { label: 'Room value', value: fromCents(valueCents), kind: 'money' },
      ],
      sections: [
        {
          title: 'Rates by booking',
          columns: [col('Check-in', 'date'), col('Reservation no.'), col('Guest'), col('Phone'), col('Room'), col('Room type'), col('Stay'), col('Standard rate', 'money'), col('Rate given', 'money'), col('Difference', 'money'), col('Discount'), col('Room value', 'money'), col('Source'), col('Status'), col('Notes')],
          rows,
          totals: ['Total', '', '', '', '', '', `${nights} nights`, '', '', '', '', fromCents(valueCents), '', '', ''],
          empty: 'No bookings arrive in this range.',
        },
      ],
      notes: [
        'Bookings arriving in the range that are reserved, in house, or checked out; cancelled and no-show bookings are left out.',
        'Rate given is the agreed rate per night (for an hourly booking, the price of the booked hours). Room value is nights × (rate + extra beds), before discounts and tax.',
      ],
    };
  }

  // Payout Report: payouts of the range (archived ones left out), then the totals by expense type and by method.
  private async payouts(scope: PropertyScope, period: Period): Promise<Pick<DetailedReport, 'summary' | 'sections' | 'notes'>> {
    const payouts = await this.prisma.payout.findMany({
      where: { ...scope, archivedAt: null, payoutDate: { gte: period.first, lt: period.afterLast } },
      orderBy: [{ payoutDate: 'asc' }, { createdAt: 'asc' }],
      select: { payoutDate: true, name: true, mobile: true, description: true, method: true, amount: true, gstAmount: true, total: true, expenseType: { select: { name: true } }, payee: { select: { name: true } } },
    });
    const total = { amount: 0, gst: 0, total: 0 };
    const byType = new Map<string, { count: number; amount: number; gst: number; total: number }>();
    const byMethod = new Map<string, { count: number; total: number }>();
    const rows = payouts.map((payout) => {
      const amount = toCents(payout.amount);
      const gst = toCents(payout.gstAmount);
      const sum = toCents(payout.total);
      total.amount += amount;
      total.gst += gst;
      total.total += sum;
      const type = byType.get(payout.expenseType.name) ?? { count: 0, amount: 0, gst: 0, total: 0 };
      type.count += 1;
      type.amount += amount;
      type.gst += gst;
      type.total += sum;
      byType.set(payout.expenseType.name, type);
      const method = methodLabel(payout.method);
      const entry = byMethod.get(method) ?? { count: 0, total: 0 };
      entry.count += 1;
      entry.total += sum;
      byMethod.set(method, entry);
      return [formatDateOnly(payout.payoutDate), payout.name, payout.mobile ?? '', payout.expenseType.name, payout.payee.name, payout.description ?? '', method, fromCents(amount), fromCents(gst), fromCents(sum)];
    });
    const typeRows = [...byType].sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0])).map(([name, e]) => [name, String(e.count), fromCents(e.amount), fromCents(e.gst), fromCents(e.total)]);
    const methodRows = [...byMethod].sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0])).map(([name, e]) => [name, String(e.count), fromCents(e.total)]);
    const sections: ReportSection[] = [
      {
        title: 'Payouts',
        columns: [col('Date', 'date'), col('Paid to'), col('Mobile'), col('Expense type'), col('Payee'), col('Description'), col('Method'), col('Amount', 'money'), col('GST', 'money'), col('Total', 'money')],
        rows,
        totals: ['Total', '', '', '', '', '', '', fromCents(total.amount), fromCents(total.gst), fromCents(total.total)],
        empty: 'No payouts in this range.',
      },
      { title: 'By expense type', columns: [col('Expense type'), col('Payouts', 'number'), col('Amount', 'money'), col('GST', 'money'), col('Total', 'money')], rows: typeRows, totals: typeRows.length ? ['Total', String(payouts.length), fromCents(total.amount), fromCents(total.gst), fromCents(total.total)] : null, empty: 'No payouts in this range.' },
      { title: 'By payment method', columns: [col('Method'), col('Payouts', 'number'), col('Total', 'money')], rows: methodRows, totals: methodRows.length ? ['Total', String(payouts.length), fromCents(total.total)] : null, empty: 'No payouts in this range.' },
    ];
    return {
      summary: [
        { label: 'Total paid out', value: fromCents(total.total), kind: 'money' },
        { label: 'Amount before GST', value: fromCents(total.amount), kind: 'money' },
        { label: 'GST paid', value: fromCents(total.gst), kind: 'money' },
        { label: 'Payouts', value: String(payouts.length), kind: 'number' },
      ],
      sections,
      notes: ['Payouts by their payout date. Deleted (archived) payouts are left out.'],
    };
  }
}
