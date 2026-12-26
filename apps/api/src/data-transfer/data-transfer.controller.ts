// Data import and export endpoints (/api/v1/data-transfer, owner request 2026-11-19) for Admins and Managers
// ("data.transfer"): download a template, or an export of guests (whole business), rooms, check-ins, or the guests in
// house (active location) as CSV or Excel (.xlsx), or as a table the web app prints as a PDF report (owner request
// 2026-11-19: Excel, PDF, and Import buttons); and check or import a CSV or Excel file. The business and location always come from the server-side session; files are sent
// privately and never cached.
import { BadRequestException, Controller, ForbiddenException, Get, HttpCode, Param, Post, Query, Req, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { DATA_EXPORT_FORMATS, DATA_IMPORT_MAX_BYTES, DATA_TRANSFER_KINDS, SESSION_COOKIES, type DataExportFormat, type DataExportTable, type DataImportResult, type DataTransferKind } from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { sendPrivateFile, singleFileUpload } from '../common/http/private-file.js';
import { businessUserActor } from '../common/tenancy/property-scope.js';
import { locationScope } from '../common/tenancy/tenant-scope.js';
import { DataTransferService, type CsvFile, type ExportFile, type ImportFile, type TransferAccess } from './data-transfer.service.js';

// One CSV or Excel file of at most 2 MB (form field "file").
const CsvUpload = singleFileUpload('file', DATA_IMPORT_MAX_BYTES);

// Business, active location, and notes permission of the caller, all taken from the session.
function transferAccess(auth: BusinessAuthContext): TransferAccess {
  return {
    ...locationScope(auth),
    canSeeNotes: auth.permissions.includes('guests.notes.view'),
  };
}

// Checks the kind in the address ("guests" or "rooms").
function kindOf(value: string): DataTransferKind {
  if (!(DATA_TRANSFER_KINDS as readonly string[]).includes(value)) throw new BadRequestException([`Unknown data kind "${value}"; use ${DATA_TRANSFER_KINDS.join(', ')}.`]);
  return value as DataTransferKind;
}

// Checks the export format (CSV when none is given; "json" has its own address).
function formatOf(value: string | undefined): Exclude<DataExportFormat, 'json'> {
  if (value === undefined || value === '' || value === 'csv') return 'csv';
  if (value === 'xlsx') return 'xlsx';
  throw new BadRequestException([`Unknown format "${value}"; use ${DATA_EXPORT_FORMATS.filter((f) => f !== 'json').join(' or ')}.`]);
}

// Sends an export file as a private download.
function sendFile(res: Response, file: ExportFile): StreamableFile {
  return sendPrivateFile(res, file, 'attachment');
}

// Sends a CSV file as a private download.
function sendCsv(res: Response, file: CsvFile): StreamableFile {
  return sendPrivateFile(
    res,
    {
      fileName: file.fileName,
      contentType: 'text/csv; charset=utf-8',
      content: Buffer.from(file.content, 'utf8'),
    },
    'attachment',
  );
}

// CSV import and export for the business user's business and active location.
@ApiTags('data transfer')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@RequirePermissions('data.transfer')
@Controller('data-transfer')
export class DataTransferController {
  constructor(private readonly transfer: DataTransferService) {}

  // Downloads a template: the headers and one example row.
  @Get(':kind/template')
  @ApiOperation({ summary: 'Download a CSV template (guests or rooms)' })
  template(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('kind') kind: string, @Res({ passthrough: true }) res: Response): StreamableFile {
    return sendCsv(res, this.transfer.template(kindOf(kind), transferAccess(auth)));
  }

  // Downloads every guest of the business, or every room, check-in, or guest in house of the active location, as CSV
  // (default) or Excel (format=xlsx).
  @Get(':kind/export')
  @ApiOperation({ summary: 'Export guests, rooms, check-ins (stays), or guests in house as CSV or Excel (format=xlsx)' })
  async export(
    @CurrentBusinessUser() auth: BusinessAuthContext,
    @Param('kind') kind: string,
    @Query('format') format: string | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return sendFile(res, await this.transfer.export(kindOf(kind), transferAccess(auth), businessUserActor(auth, getClientMeta(req)), formatOf(format)));
  }

  // The same export as a table, which the web app prints as a PDF report.
  @Get(':kind/report')
  @ApiOperation({ summary: 'Export as a table for the printed PDF report' })
  report(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('kind') kind: string, @Req() req: Request): Promise<DataExportTable> {
    return this.transfer.table(kindOf(kind), transferAccess(auth), businessUserActor(auth, getClientMeta(req)), 'json');
  }

  // Checks (dryRun=true, nothing saved) or imports a CSV file.
  @Post(':kind/import')
  @HttpCode(200)
  @UseInterceptors(CsvUpload)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOperation({
    summary: 'Check (dryRun=true) or import a CSV file of guests or rooms',
  })
  import(
    @CurrentBusinessUser() auth: BusinessAuthContext,
    @Param('kind') kind: string,
    @Query('dryRun') dryRun: string | undefined,
    @UploadedFile() file: ImportFile | undefined,
    @Req() req: Request,
  ): Promise<DataImportResult> {
    // Importing rooms adds rooms, which only the Super Admin may do (owner request 2026-12-24); guests still import.
    if (kindOf(kind) === 'rooms') throw new ForbiddenException('Only the Super Admin can add rooms. Contact CloudMyHotel support to import rooms.');
    return this.transfer.import(kindOf(kind), transferAccess(auth), file, dryRun === 'true', businessUserActor(auth, getClientMeta(req)));
  }
}
