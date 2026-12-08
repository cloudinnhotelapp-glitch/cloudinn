// Refund, credit note, and reversal endpoints (owner request 2026-12-02), always for the active location from the
// session. Permissions (docs/permissions.md): reversing a payment and refunding need "payments.reverse"; a credit note
// needs "billing.creditNote" (both Admin and Manager).
import { Body, Controller, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { SESSION_COOKIES, type BillDetail } from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { businessUserActor } from '../common/tenancy/property-scope.js';
import { locationScope } from '../common/tenancy/tenant-scope.js';
import type { ReservationAccess } from '../reservations/reservations.service.js';
import { BillingService } from './billing.service.js';
import { CreditNoteDto, RefundDto, ReversePaymentDto } from './dto/refunds.dto.js';
import { RefundsService } from './refunds.service.js';

// Business, active location, and role from the session.
function access(auth: BusinessAuthContext): ReservationAccess {
  return { ...locationScope(auth), role: auth.role, permissions: auth.permissions };
}

// Reversing and refunding a payment.
@ApiTags('payments')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@RequirePermissions('payments.reverse')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly refunds: RefundsService) {}

  // Reverses a payment recorded by mistake.
  @Post(':paymentId/reverse')
  @HttpCode(204)
  @ApiOperation({ summary: 'Reverse a payment recorded by mistake' })
  async reverse(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('paymentId', ParseUUIDPipe) id: string, @Body() body: ReversePaymentDto, @Req() req: Request): Promise<void> {
    await this.refunds.reverse(access(auth), id, body, businessUserActor(auth, getClientMeta(req)));
  }

  // Refunds the unused part of an advance.
  @Post(':paymentId/refund')
  @HttpCode(204)
  @ApiOperation({ summary: 'Refund the unused part of an advance' })
  async refund(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('paymentId', ParseUUIDPipe) id: string, @Body() body: RefundDto, @Req() req: Request): Promise<void> {
    await this.refunds.refundPayment(access(auth), id, body, businessUserActor(auth, getClientMeta(req)));
  }
}

// Credit notes and refunds on a bill.
@ApiTags('bills')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@Controller('bills')
export class BillCreditsController {
  constructor(
    private readonly refunds: RefundsService,
    private readonly billing: BillingService,
  ) {}

  // Issues a credit note on a finalized bill.
  @Post(':billId/credit-notes')
  @RequirePermissions('billing.manage', 'billing.creditNote')
  @ApiOperation({ summary: 'Issue a credit note on a bill' })
  async creditNote(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('billId', ParseUUIDPipe) id: string, @Body() body: CreditNoteDto, @Req() req: Request): Promise<BillDetail> {
    await this.refunds.creditNote(access(auth), id, body, businessUserActor(auth, getClientMeta(req)));
    return this.billing.get(access(auth), id);
  }

  // Refunds what was paid above the bill's net total.
  @Post(':billId/refunds')
  @RequirePermissions('billing.manage', 'payments.reverse')
  @ApiOperation({ summary: 'Refund a credit on a bill' })
  async refund(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('billId', ParseUUIDPipe) id: string, @Body() body: RefundDto, @Req() req: Request): Promise<BillDetail> {
    await this.refunds.refundBill(access(auth), id, body, businessUserActor(auth, getClientMeta(req)));
    return this.billing.get(access(auth), id);
  }
}
