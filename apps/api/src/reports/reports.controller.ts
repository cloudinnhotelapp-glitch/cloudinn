// Reports endpoint (GET /api/v1/reports/summary, owner request 2026-11-16) for Admins and Managers; scoped to the
// session's active location.
import { Controller, ForbiddenException, Get, NotFoundException, Param, Query, Res, StreamableFile, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DETAILED_REPORTS, SESSION_COOKIES, type DetailedReport, type DetailedReportKind, type ReportSummary, type StaffPerformance } from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { businessPropertyScope } from '../common/tenancy/property-scope.js';
import { sendPrivateFile } from '../common/http/private-file.js';
import { reportFileName, reportWorkbook } from './detailed-report-xlsx.js';
import { DetailedReportsService } from './detailed-reports.service.js';
import { DetailedReportQueryDto, ReportQueryDto } from './dto/report.dto.js';
import { ReportsService } from './reports.service.js';

// Checks a detailed report's name; the Payout Report also needs the payouts permission, since only those users may see
// the hotel's payouts.
function checkedKind(auth: BusinessAuthContext, kind: string): DetailedReportKind {
  if (!(DETAILED_REPORTS as readonly string[]).includes(kind)) throw new NotFoundException('Report not found.');
  if (kind === 'payouts' && !auth.permissions.includes('payouts.manage')) throw new ForbiddenException('Your role does not allow this action.');
  return kind as DetailedReportKind;
}

// Controller returning the location's report.
@ApiTags('reports')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly detailed: DetailedReportsService,
  ) {}

  // Returns the report for the range (default: this month up to today).
  @Get('summary')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Occupancy, revenue, arrivals, payments, and bills of the active location for a date range' })
  summary(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: ReportQueryDto): Promise<ReportSummary> {
    return this.reports.summary(businessPropertyScope(auth), query);
  }

  // Staff Performance for the range (owner request 2026-11-29): amounts collected and check-ins per staff member, credited
  // to the staff on duty at the time by their attendance.
  @Get('staff-performance')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Amount collected and check-ins per staff member on duty, for a date range' })
  staffPerformance(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: ReportQueryDto): Promise<StaffPerformance> {
    return this.reports.staffPerformance(businessPropertyScope(auth), query);
  }

  // A detailed report (owner request 2026-12-12): revenue, gst-statement, non-gst-statement, guest-rates, or payouts.
  @Get('detailed/:kind')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Revenue, Monthly GST / Non-GST Statement, Guest Rate, or Payout report of the active location' })
  detailedReport(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('kind') kind: string, @Query() query: DetailedReportQueryDto): Promise<DetailedReport> {
    return this.detailed.build(businessPropertyScope(auth), checkedKind(auth, kind), query);
  }

  // The same report as an Excel workbook (owner request 2026-12-12 "excel download").
  @Get('detailed/:kind/excel')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Download a detailed report as an Excel workbook (.xlsx)' })
  async detailedExcel(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('kind') kind: string, @Query() query: DetailedReportQueryDto, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const report = await this.detailed.build(businessPropertyScope(auth), checkedKind(auth, kind), query);
    return sendPrivateFile(res, { fileName: reportFileName(report), contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', content: reportWorkbook(report) }, 'attachment');
  }
}
