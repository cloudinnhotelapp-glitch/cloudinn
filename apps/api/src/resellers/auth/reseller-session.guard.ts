// Guard for reseller routes (owner request 2026-12-07): a valid reseller session and a CSRF token on changes. Super Admin and business-user sessions are never accepted here, and reseller sessions are never
// accepted by their guards.
import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException, createParamDecorator } from '@nestjs/common';
import type { Request } from 'express';
import { CSRF_HEADER_NAME, SESSION_COOKIES } from '@hms/shared';
import type { ResellerAuthContext } from '../../auth/auth-context.js';
import { SessionSettingsService } from '../../auth/session/session-settings.service.js';
import { isValidCsrfToken } from '../../auth/session/session-tokens.js';
import { ResellerAuthService } from './reseller-auth.service.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class ResellerSessionGuard implements CanActivate {
  constructor(
    private readonly authService: ResellerAuthService,
    private readonly sessions: SessionSettingsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const token = (req.cookies as Record<string, string | undefined> | undefined)?.[SESSION_COOKIES.reseller.session];
    if (!token) throw new UnauthorizedException('Not logged in.');
    const auth = await this.authService.authenticate(token);
    if (!auth) throw new UnauthorizedException('Session expired or invalid. Please log in again.');
    if (!SAFE_METHODS.has(req.method) && !isValidCsrfToken(this.sessions.csrfSecret, token, req.get(CSRF_HEADER_NAME))) {
      throw new ForbiddenException('Missing or invalid CSRF token.');
    }
    // No forced password change (owner decision 2026-12-07): the Super Admin sets the password, and changing it is optional.
    req.resellerAuth = auth;
    return true;
  }
}

// The signed-in reseller (set by ResellerSessionGuard).
export const CurrentReseller = createParamDecorator((_data: unknown, ctx: ExecutionContext): ResellerAuthContext => {
  const auth = ctx.switchToHttp().getRequest<Request>().resellerAuth;
  if (!auth) throw new UnauthorizedException('Not logged in.');
  return auth;
});
