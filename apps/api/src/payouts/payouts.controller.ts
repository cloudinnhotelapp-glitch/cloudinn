// Payout endpoints of the active location (/api/v1/payouts, owner request 2026-11-27): business Admins only
// ("payouts.manage"). Writes need the CSRF header like every other business-app write.
import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { GUEST_DOCUMENT_MAX_BYTES, SESSION_COOKIES, type DeletionCheck, type DeletionResult, type PaymentAccount, type PayoutList, type PayoutOption, type PayoutOptions, type PayoutView } from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { sendPrivateFile, singleFileUpload } from '../common/http/private-file.js';
import { businessPropertyScope, businessUserActor } from '../common/tenancy/property-scope.js';
import type { UploadedFileInput } from '../guests/documents/file-checks.js';
import { PaymentAccountDto, PayoutDto, PayoutListQueryDto, PayoutOptionDto } from './dto/payouts.dto.js';
import { PayoutsService } from './payouts.service.js';

// The payout form sends 11 values with the bill.
const MAX_FIELDS = 16;

@ApiTags('payouts')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@RequirePermissions('payouts.manage')
@Controller('payouts')
export class PayoutsController {
  constructor(private readonly payouts: PayoutsService) {}

  // Lists payouts with filters and totals.
  @Get()
  @ApiOperation({ summary: 'List payouts of the active location' })
  list(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: PayoutListQueryDto): Promise<PayoutList> {
    return this.payouts.list(businessPropertyScope(auth), query);
  }

  // Expense types, payees, default GST %, currency, and today, for the form.
  @Get('options')
  @ApiOperation({ summary: 'Choices for the payout form' })
  options(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<PayoutOptions> {
    return this.payouts.options(businessPropertyScope(auth));
  }

  // Adds an expense type.
  @Post('expense-types')
  @ApiOperation({ summary: 'Add an expense type' })
  addExpenseType(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: PayoutOptionDto, @Req() req: Request): Promise<PayoutOption> {
    return this.payouts.addExpenseType(businessPropertyScope(auth), body.name, businessUserActor(auth, getClientMeta(req)));
  }

  // Adds a payee ("Paid To").
  @Post('payees')
  @ApiOperation({ summary: 'Add a payee (Paid To)' })
  addPayee(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: PayoutOptionDto, @Req() req: Request): Promise<PayoutOption> {
    return this.payouts.addPayee(businessPropertyScope(auth), body.name, businessUserActor(auth, getClientMeta(req)));
  }

  // Adds a bank account or GPay number of the hotel ("Paid from").
  @Post('accounts')
  @ApiOperation({ summary: 'Add a bank account or GPay number expenses are paid from' })
  addAccount(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: PaymentAccountDto, @Req() req: Request): Promise<PaymentAccount> {
    return this.payouts.addAccount(businessPropertyScope(auth), body, businessUserActor(auth, getClientMeta(req)));
  }

  // The bill of a payout, shown in the browser (private; never a public link).
  @Get(':payoutId/bill')
  @ApiOperation({ summary: 'View the bill of a payout' })
  async bill(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('payoutId', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return sendPrivateFile(res, await this.payouts.readBill(businessPropertyScope(auth), id), 'inline');
  }

  // One payout.
  @Get(':payoutId')
  @ApiOperation({ summary: 'One payout' })
  get(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('payoutId', ParseUUIDPipe) id: string): Promise<PayoutView> {
    return this.payouts.get(businessPropertyScope(auth), id);
  }

  // Records a payout with its bill (multipart form field "bill").
  @Post()
  @UseInterceptors(singleFileUpload('bill', GUEST_DOCUMENT_MAX_BYTES, MAX_FIELDS))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Record a payout with its bill (JPG, PNG, or PDF, up to 5 MB)' })
  create(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: PayoutDto, @UploadedFile() bill: UploadedFileInput | undefined, @Req() req: Request): Promise<PayoutView> {
    return this.payouts.create(businessPropertyScope(auth), body, bill, businessUserActor(auth, getClientMeta(req)));
  }

  // Changes a payout; a new bill replaces the saved one.
  @Patch(':payoutId')
  @UseInterceptors(singleFileUpload('bill', GUEST_DOCUMENT_MAX_BYTES, MAX_FIELDS))
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiOperation({ summary: 'Edit a payout' })
  update(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('payoutId', ParseUUIDPipe) id: string, @Body() body: PayoutDto, @UploadedFile() bill: UploadedFileInput | undefined, @Req() req: Request): Promise<PayoutView> {
    return this.payouts.update(businessPropertyScope(auth), id, body, bill, businessUserActor(auth, getClientMeta(req)));
  }

  // Says what Delete does (archive), for the confirmation dialog.
  @Get(':payoutId/deletion-check')
  @ApiOperation({ summary: 'Check what deleting a payout does' })
  deletionCheck(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('payoutId', ParseUUIDPipe) id: string): Promise<DeletionCheck> {
    return this.payouts.deletionCheck(businessPropertyScope(auth), id);
  }

  // Deletes (archives) a payout.
  @Delete(':payoutId')
  @ApiOperation({ summary: 'Delete (archive) a payout' })
  remove(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('payoutId', ParseUUIDPipe) id: string, @Req() req: Request): Promise<DeletionResult> {
    return this.payouts.remove(businessPropertyScope(auth), id, businessUserActor(auth, getClientMeta(req)));
  }
}
