// CloudMyHotel app rating endpoints (owner request 2026-12-11): the business user's monthly popup and account-menu rating,
// and the Super Admin's overview.
import { Body, Controller, Delete, Get, Header, HttpCode, Module, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import type { Request } from 'express';
import { APP_FEEDBACK_RATINGS, APP_FEEDBACK_SOURCES, SESSION_COOKIES, type AppFeedbackOverview, type AppFeedbackPrompt, type AppFeedbackUnseen, type AppFeedbackRating, type AppFeedbackSource } from '@hms/shared';
import type { BusinessAuthContext, SuperAdminAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, CurrentSuperAdmin } from '../auth/decorators/auth.decorators.js';
import { trimOrNull } from '../businesses/dto/business.dto.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { SuperAdminSessionGuard } from '../super-admin/auth/super-admin-session.guard.js';
import { superAdminActor } from '../super-admin/super-admin-audit.js';
import { AppFeedbackService } from './app-feedback.service.js';

// A rating.
export class SubmitFeedbackDto {
  @ApiProperty({ enum: APP_FEEDBACK_RATINGS, description: '1 😔 Not happy, 2 😐 Okay, 3 🙂 Good, 4 😍 Love it' })
  @IsInt({ message: 'Choose how your experience is.' })
  @IsIn(APP_FEEDBACK_RATINGS, { message: 'Choose how your experience is.' })
  rating!: AppFeedbackRating;

  @ApiPropertyOptional({ maxLength: 1000, description: 'How the experience is, in words' })
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(1000, { message: 'Keep your experience under 1000 characters.' })
  experience?: string | null;

  @ApiPropertyOptional({ maxLength: 1000, description: 'Anything we can improve' })
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(1000, { message: 'Keep the suggestion under 1000 characters.' })
  comment?: string | null;

  @ApiProperty({ enum: APP_FEEDBACK_SOURCES })
  @IsIn(APP_FEEDBACK_SOURCES)
  source!: AppFeedbackSource;
}

// The Super Admin's filters.
export class FeedbackOverviewQueryDto {
  @ApiPropertyOptional({ example: '2026-12', description: 'Hotel month; all time when left out' })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  period?: string;

  @ApiPropertyOptional({ enum: APP_FEEDBACK_RATINGS })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsIn(APP_FEEDBACK_RATINGS)
  rating?: AppFeedbackRating;
}

@ApiTags('app feedback')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@Controller('app-feedback')
export class AppFeedbackController {
  constructor(private readonly feedback: AppFeedbackService) {}

  @Get('prompt')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Whether the monthly rating popup should ask now' })
  prompt(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<AppFeedbackPrompt> {
    return this.feedback.prompt(auth);
  }

  @Post('prompt/dismiss')
  @HttpCode(200)
  @ApiOperation({ summary: '"Not now": no popup again this month' })
  dismiss(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<AppFeedbackPrompt> {
    return this.feedback.dismiss(auth);
  }

  @Post()
  @ApiOperation({ summary: 'Rate CloudMyHotel' })
  submit(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: SubmitFeedbackDto): Promise<{ id: string }> {
    return this.feedback.submit(auth, body);
  }
}

@ApiTags('super-admin app feedback')
@ApiCookieAuth(SESSION_COOKIES.superAdmin.session)
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin/app-feedback')
export class SuperAdminAppFeedbackController {
  constructor(private readonly feedback: AppFeedbackService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Ratings of CloudMyHotel by business users' })
  overview(@Query() query: FeedbackOverviewQueryDto): Promise<AppFeedbackOverview> {
    return this.feedback.overview(query);
  }

  @Get('unseen')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Ratings since this Super Admin last opened App Feedback (the red count on the menu)' })
  unseen(@CurrentSuperAdmin() admin: SuperAdminAuthContext): Promise<AppFeedbackUnseen> {
    return this.feedback.unseen(admin.superAdminId);
  }

  @Post('seen')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark every rating as seen by this Super Admin' })
  seen(@CurrentSuperAdmin() admin: SuperAdminAuthContext): Promise<AppFeedbackUnseen> {
    return this.feedback.markSeen(admin.superAdminId);
  }

  @Delete(':feedbackId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a rating (it leaves the totals)' })
  remove(@Param('feedbackId', ParseUUIDPipe) feedbackId: string, @CurrentSuperAdmin() admin: SuperAdminAuthContext, @Req() req: Request): Promise<void> {
    return this.feedback.remove(feedbackId, superAdminActor(admin, getClientMeta(req)));
  }
}

@Module({
  controllers: [AppFeedbackController, SuperAdminAppFeedbackController],
  providers: [AppFeedbackService],
})
export class AppFeedbackModule {}
