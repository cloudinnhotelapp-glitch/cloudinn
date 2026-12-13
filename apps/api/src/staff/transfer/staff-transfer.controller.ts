// Excel export and file import of the staff reports (/api/v1/staff-transfer, owner request 2026-12-13): the Attendance
// report for those who may view staff attendance (import: those who review attendance), and the Salary report for
// holders of "salary.manage". The business and location always come from the session; files are sent privately.
import { Controller, Get, Header, HttpCode, Post, Query, Req, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBody, type ApiBodyOptions, ApiConsumes, ApiCookieAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Matches } from 'class-validator';
import type { Request, Response } from 'express';
import { DATA_IMPORT_MAX_BYTES, SESSION_COOKIES, type DataImportResult } from '@hms/shared';
import type { BusinessAuthContext } from '../../auth/auth-context.js';
import { BusinessSessionGuard } from '../../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../../common/http/client-meta.js';
import { sendPrivateFile, singleFileUpload } from '../../common/http/private-file.js';
import { businessUserActor } from '../../common/tenancy/property-scope.js';
import type { CsvFile, ImportFile } from '../../data-transfer/transfer-helpers.js';
import { StaffTransferService } from './staff-transfer.service.js';

// One CSV or Excel file of at most 2 MB (form field "file").
const FileUpload = singleFileUpload('file', DATA_IMPORT_MAX_BYTES);

// The month of an export.
export class StaffExportQueryDto {
  @ApiProperty({ example: '2026-11' })
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'month must be a month (YYYY-MM)' })
  month!: string;
}

// The uploaded file of an import.
const FILE_BODY: ApiBodyOptions = { schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } };

// Sends a CSV template as a private download.
function sendCsv(res: Response, file: CsvFile): StreamableFile {
  return sendPrivateFile(res, { fileName: file.fileName, contentType: 'text/csv; charset=utf-8', content: Buffer.from(file.content, 'utf8') }, 'attachment');
}

// Export and import of the attendance and salary reports of the active location.
@ApiTags('staff transfer')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@Controller('staff-transfer')
export class StaffTransferController {
  constructor(private readonly transfer: StaffTransferService) {}

  // The month's attendance report as an Excel workbook.
  @Get('attendance/export')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('attendance.viewStaff')
  @ApiOperation({ summary: 'Download the attendance report of a month as Excel' })
  async exportAttendance(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: StaffExportQueryDto, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return sendPrivateFile(res, await this.transfer.exportAttendance(auth, query.month, businessUserActor(auth, getClientMeta(req))), 'attachment');
  }

  // The attendance import template.
  @Get('attendance/template')
  @RequirePermissions('attendance.review')
  @ApiOperation({ summary: 'Download the attendance import template (CSV)' })
  attendanceTemplate(@Res({ passthrough: true }) res: Response): StreamableFile {
    return sendCsv(res, this.transfer.template('attendance'));
  }

  // Checks (dryRun=true, nothing saved) or imports past attendance days.
  @Post('attendance/import')
  @HttpCode(200)
  @RequirePermissions('attendance.review')
  @UseInterceptors(FileUpload)
  @ApiConsumes('multipart/form-data')
  @ApiBody(FILE_BODY)
  @ApiOperation({ summary: 'Check (dryRun=true) or import past attendance days from a CSV or Excel file' })
  importAttendance(@CurrentBusinessUser() auth: BusinessAuthContext, @Query('dryRun') dryRun: string | undefined, @UploadedFile() file: ImportFile | undefined, @Req() req: Request): Promise<DataImportResult> {
    return this.transfer.importAttendance(auth, file, dryRun === 'true', businessUserActor(auth, getClientMeta(req)));
  }

  // The month's salary report as an Excel workbook.
  @Get('salary/export')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('salary.manage')
  @ApiOperation({ summary: 'Download the salary report of a month as Excel' })
  async exportSalary(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: StaffExportQueryDto, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return sendPrivateFile(res, await this.transfer.exportSalary(auth, query.month, businessUserActor(auth, getClientMeta(req))), 'attachment');
  }

  // The salary import template.
  @Get('salary/template')
  @RequirePermissions('salary.manage')
  @ApiOperation({ summary: 'Download the salary import template (CSV)' })
  salaryTemplate(@Res({ passthrough: true }) res: Response): StreamableFile {
    return sendCsv(res, this.transfer.template('salary'));
  }

  // Checks (dryRun=true, nothing saved) or imports salary settings of staff who have none yet.
  @Post('salary/import')
  @HttpCode(200)
  @RequirePermissions('salary.manage')
  @UseInterceptors(FileUpload)
  @ApiConsumes('multipart/form-data')
  @ApiBody(FILE_BODY)
  @ApiOperation({ summary: 'Check (dryRun=true) or import salary settings from a CSV or Excel file' })
  importSalary(@CurrentBusinessUser() auth: BusinessAuthContext, @Query('dryRun') dryRun: string | undefined, @UploadedFile() file: ImportFile | undefined, @Req() req: Request): Promise<DataImportResult> {
    return this.transfer.importSalary(auth, file, dryRun === 'true', businessUserActor(auth, getClientMeta(req)));
  }
}
