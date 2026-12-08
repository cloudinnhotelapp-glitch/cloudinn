// Reseller sign-in endpoints under /api/v1/reseller/auth (owner request 2026-12-07); separate cookies from the console and
// the business app.
import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { IsString, MaxLength, MinLength } from 'class-validator';
import type { Request, Response } from 'express';
import { SESSION_COOKIES, type ResellerProfile } from '@hms/shared';
import type { ResellerAuthContext } from '../../auth/auth-context.js';
import { ChangePasswordDto } from '../../auth/dto/auth.dto.js';
import { PASSWORD_MAX_LENGTH } from '../../auth/password/password-policy.js';
import { clearSessionCookies, setSessionCookies } from '../../auth/session/session-cookies.js';
import { SessionSettingsService } from '../../auth/session/session-settings.service.js';
import { deriveCsrfToken } from '../../auth/session/session-tokens.js';
import { getClientMeta } from '../../common/http/client-meta.js';
import { ResellerAuthService } from './reseller-auth.service.js';
import { CurrentReseller, ResellerSessionGuard } from './reseller-session.guard.js';

export class ResellerLoginDto {
  @ApiProperty({ description: 'Username or email' })
  @IsString()
  @MinLength(1)
  @MaxLength(254)
  login!: string;

  @ApiProperty({ format: 'password' })
  @IsString()
  @MinLength(1)
  @MaxLength(PASSWORD_MAX_LENGTH)
  password!: string;
}

@ApiTags('reseller auth')
@Controller('reseller/auth')
export class ResellerAuthController {
  constructor(
    private readonly authService: ResellerAuthService,
    private readonly sessions: SessionSettingsService,
  ) {}

  @Post('login')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @ApiOperation({ summary: 'Reseller login with username or email and password' })
  async login(@Body() body: ResellerLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<ResellerProfile> {
    const result = await this.authService.login(body.login, body.password, getClientMeta(req));
    this.writeCookies(res, result.sessionToken);
    return result.profile;
  }

  @Get('me')
  @UseGuards(ResellerSessionGuard)
  @ApiCookieAuth(SESSION_COOKIES.reseller.session)
  @ApiOperation({ summary: 'Current reseller' })
  me(@CurrentReseller() auth: ResellerAuthContext): Promise<ResellerProfile> {
    return this.authService.profile(auth);
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(ResellerSessionGuard)
  @ApiCookieAuth(SESSION_COOKIES.reseller.session)
  @ApiOperation({ summary: 'Reseller logout' })
  async logout(@CurrentReseller() auth: ResellerAuthContext, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.authService.logout(auth, getClientMeta(req));
    clearSessionCookies(res, SESSION_COOKIES.reseller, this.sessions.cookieSettings());
  }

  @Post('change-password')
  @HttpCode(200)
  @UseGuards(ResellerSessionGuard)
  @ApiCookieAuth(SESSION_COOKIES.reseller.session)
  @ApiOperation({ summary: 'Change the reseller password' })
  async changePassword(@CurrentReseller() auth: ResellerAuthContext, @Body() body: ChangePasswordDto, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<ResellerProfile> {
    const result = await this.authService.changePassword(auth, body.currentPassword, body.newPassword, getClientMeta(req));
    this.writeCookies(res, result.sessionToken);
    return result.profile;
  }

  private writeCookies(res: Response, sessionToken: string): void {
    setSessionCookies(res, SESSION_COOKIES.reseller, sessionToken, deriveCsrfToken(this.sessions.csrfSecret, sessionToken), this.sessions.cookieSettings());
  }
}
