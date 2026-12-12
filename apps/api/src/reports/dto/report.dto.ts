// Query of the reports endpoint: an optional range of hotel dates (both ends included). The business and location always
// come from the session.
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';
import { DATE_PATTERN } from '../../availability/dto/availability.dto.js';

// The report range; without it the report covers this month up to today.
export class ReportQueryDto {
  @ApiPropertyOptional({ example: '2026-11-01', description: 'First day (hotel date); default: the first day of the month of "to"' })
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'from must be a date (YYYY-MM-DD)' })
  from?: string;

  @ApiPropertyOptional({ example: '2026-11-16', description: 'Last day (hotel date), included; default: today at the hotel' })
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'to must be a date (YYYY-MM-DD)' })
  to?: string;
}

// Query of a detailed report (owner request 2026-12-12): a range for the range reports, or a month for the monthly ones.
export class DetailedReportQueryDto extends ReportQueryDto {
  @ApiPropertyOptional({ example: '2026-11', description: 'Month of a monthly report (YYYY-MM); default: this month at the hotel' })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'month must be a month (YYYY-MM)' })
  month?: string;
}
