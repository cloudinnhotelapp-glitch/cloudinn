// Super Admin settings of the AI Assistant (/api/v1/super-admin/ai-assistant, owner request 2026-12-12: "add option to
// set apikey in super admin"): the Google Gemini API key (saved encrypted, shown only as "AIza…abcd"), the chat model, and voice
// input / spoken replies. "Test" checks a key with Gemini before or after saving. Every change is audited without the key.
import { Body, Controller, Get, HttpCode, Post, Put, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { SESSION_COOKIES, type AssistantKeyReveal, type AssistantKeyTestResult, type AssistantSettingsView } from '@hms/shared';
import type { SuperAdminAuthContext } from '../auth/auth-context.js';
import { CurrentSuperAdmin } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { SuperAdminSessionGuard } from '../super-admin/auth/super-admin-session.guard.js';
import { superAdminActor } from '../super-admin/super-admin-audit.js';
import { AssistantSettingsService } from './assistant-settings.service.js';
import { RevealAssistantKeyDto, SaveAssistantSettingsDto, TestAssistantKeyDto } from './dto/assistant.dto.js';
import { GeminiClient } from './gemini.client.js';

@ApiTags('Super Admin: AI Assistant')
@ApiCookieAuth(SESSION_COOKIES.superAdmin.session)
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin/ai-assistant')
export class SuperAdminAssistantController {
  constructor(
    private readonly settings: AssistantSettingsService,
    private readonly gemini: GeminiClient,
  ) {}

  @Get('settings')
  @ApiOperation({ summary: 'The AI Assistant settings (the key only as its last four characters)' })
  view(): Promise<AssistantSettingsView> {
    return this.settings.view();
  }

  @Put('settings')
  @ApiOperation({ summary: 'Save the Gemini key (empty keeps the saved one), model and voice settings' })
  save(@Body() body: SaveAssistantSettingsDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<AssistantSettingsView> {
    return this.settings.save(body, { ...superAdminActor(auth, getClientMeta(req)), name: auth.name });
  }

  // Throttled like a login, since it checks a password.
  @Post('settings/reveal-key')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({ login: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Show the full Gemini key saved here, after the Super Admin re-enters their password (audited)' })
  reveal(@Body() body: RevealAssistantKeyDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<AssistantKeyReveal> {
    return this.settings.revealKey(body.password, superAdminActor(auth, getClientMeta(req)));
  }

  @Post('settings/test')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({ login: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Check a Gemini key (the given one, or the one in use)' })
  test(@Body() body: TestAssistantKeyDto): Promise<AssistantKeyTestResult> {
    return this.gemini.testKey(body.apiKey || null);
  }
}
