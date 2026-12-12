// 1-Day Demo (owner request 2026-12-11): the public Request demo form of the home and reseller pages, the demo page's
// details, and its sign-in with the shared demo login. Rate limited per IP like the login endpoints.
import { Body, Controller, Get, HttpCode, Module, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { SESSION_COOKIES, type BusinessSessionInfo, type DemoInfo, type DemoRequestResult } from '@hms/shared';
import { ArchiveModule } from '../archive/archive.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { setSessionCookies } from '../auth/session/session-cookies.js';
import { SessionSettingsService } from '../auth/session/session-settings.service.js';
import { deriveCsrfToken } from '../auth/session/session-tokens.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { ReservationsModule } from '../reservations/reservations.module.js';
import { StaysModule } from '../stays/stays.module.js';
import { DemoCleanupService } from './demo-cleanup.service.js';
import { DemoLoginDto, RequestDemoDto } from './demos.dto.js';
import { DemosService } from './demos.service.js';

@ApiTags('public demos')
@UseGuards(ThrottlerGuard)
@Controller('public')
export class PublicDemosController {
  constructor(
    private readonly demos: DemosService,
    private readonly sessions: SessionSettingsService,
  ) {}

  @Post('demo-requests')
  @HttpCode(201)
  @ApiOperation({ summary: 'Start a 1-Day Demo (a sample hotel, a unique link, and the shared demo login)' })
  request(@Body() body: RequestDemoDto, @Req() req: Request): Promise<DemoRequestResult> {
    return this.demos.request(body, getClientMeta(req));
  }

  @Get('demos/:token')
  @ApiOperation({ summary: "A demo link's details (hotel name, end time, ended or not)" })
  info(@Param('token') token: string): Promise<DemoInfo> {
    return this.demos.info(token);
  }

  @Post('demos/:token/login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign in to a demo with the shared demo login' })
  async login(@Param('token') token: string, @Body() body: DemoLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<BusinessSessionInfo> {
    const result = await this.demos.login(token, body, getClientMeta(req));
    setSessionCookies(res, SESSION_COOKIES.businessUser, result.sessionToken, deriveCsrfToken(this.sessions.csrfSecret, result.sessionToken), this.sessions.cookieSettings());
    return result.info;
  }
}

@Module({
  imports: [AuthModule, ArchiveModule, ReservationsModule, StaysModule],
  controllers: [PublicDemosController],
  providers: [DemosService, DemoCleanupService],
  exports: [DemoCleanupService],
})
export class DemosModule {}
