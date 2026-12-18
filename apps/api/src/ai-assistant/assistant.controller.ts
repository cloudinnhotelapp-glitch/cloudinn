// AI Assistant endpoints for business users (/api/v1/assistant, owner request 2026-12-12). Everything needs
// "assistant.use" and an active location; each tool the model may call also needs that tool's own CloudMyHotel permissions,
// and every change is made only after the user confirms it (POST actions/:id/confirm). The business, location and user
// always come from the server-side session. Chat, voice and speech have per-user rate limits because they cost money.
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  ServiceUnavailableException,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  ASSISTANT_AUDIO_MAX_BYTES,
  SESSION_COOKIES,
  type AssistantActionResponse,
  type AssistantChatResponse,
  type AssistantConversationDetail,
  type AssistantConversationSummary,
  type AssistantStatus,
} from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { singleFileUpload } from '../common/http/private-file.js';
import type { UploadedFileInput } from '../guests/documents/file-checks.js';
import { AssistantService } from './assistant.service.js';
import { AssistantChatDto, AssistantSpeechDto, AssistantTranscribeDto } from './dto/assistant.dto.js';
import { GeminiClient } from './gemini.client.js';

// Recordings the browsers make (MediaRecorder) and common audio files.
const AUDIO_TYPES = /^(audio\/(webm|ogg|mp4|mpeg|mp3|wav|x-wav|wave|aac|x-m4a|m4a)|video\/webm)(;.*)?$/i;

@ApiTags('AI Assistant')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@Controller('assistant')
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@RequirePermissions('assistant.use')
export class AssistantController {
  constructor(
    private readonly assistant: AssistantService,
    private readonly gemini: GeminiClient,
  ) {}

  @Get('status')
  @ApiOperation({ summary: 'Whether the assistant is set up, and what this user may ask it to do' })
  status(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<AssistantStatus> {
    return this.assistant.status(auth);
  }

  @Get('conversations')
  @ApiOperation({ summary: "The user's recent conversations at the active location" })
  conversations(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<AssistantConversationSummary[]> {
    return this.assistant.conversations(auth);
  }

  @Get('conversations/:id')
  @ApiOperation({ summary: 'One conversation with its messages and prepared changes' })
  conversation(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('id', ParseUUIDPipe) id: string): Promise<AssistantConversationDetail> {
    return this.assistant.conversation(auth, id);
  }

  @Delete('conversations/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a conversation from the list (pending changes in it are cancelled)' })
  archive(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request): Promise<void> {
    return this.assistant.archive(auth, id, getClientMeta(req));
  }

  @Post('chat')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({ login: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Send a message; the reply may include a prepared change to confirm' })
  chat(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: AssistantChatDto, @Req() req: Request): Promise<AssistantChatResponse> {
    return this.assistant.chat(auth, { conversationId: body.conversationId ?? null, message: body.message, language: body.language ?? 'auto' }, getClientMeta(req));
  }

  @Post('actions/:id/confirm')
  @HttpCode(200)
  @ApiOperation({ summary: 'Do a prepared change (once, by the user who asked, before it expires)' })
  confirm(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request): Promise<AssistantActionResponse> {
    return this.assistant.confirm(auth, id, getClientMeta(req));
  }

  @Post('actions/:id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Drop a prepared change without doing it' })
  cancel(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request): Promise<AssistantActionResponse> {
    return this.assistant.cancel(auth, id, getClientMeta(req));
  }

  @Post('transcribe')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({ login: { limit: 30, ttl: 60_000 } })
  @UseInterceptors(singleFileUpload('audio', ASSISTANT_AUDIO_MAX_BYTES))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['audio'], properties: { audio: { type: 'string', format: 'binary' }, language: { type: 'string', enum: ['auto', 'ml', 'en'] } } } })
  @ApiOperation({ summary: 'Speech to text (Malayalam, English or mixed)' })
  async transcribe(@UploadedFile() file: UploadedFileInput | undefined, @Body() body: AssistantTranscribeDto): Promise<{ text: string }> {
    if (!(await this.gemini.availability()).transcription) throw new ServiceUnavailableException('Voice input is not set up.');
    if (!file || !Buffer.isBuffer(file.buffer) || file.size === 0) throw new BadRequestException('Record something first.');
    if (!AUDIO_TYPES.test(file.mimetype)) throw new BadRequestException('This kind of audio is not supported.');
    const language = body.language === 'ml' || body.language === 'en' ? body.language : null;
    return { text: await this.gemini.transcribe(file.buffer, file.mimetype.split(';')[0]!, language) };
  }

  @Post('speech')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({ login: { limit: 40, ttl: 60_000 } })
  @ApiOperation({ summary: 'Text to speech (WAV) for reading a reply aloud' })
  async speech(@Body() body: AssistantSpeechDto, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    if (!(await this.gemini.availability()).speech) throw new ServiceUnavailableException('Spoken replies are not set up.');
    const audio = await this.gemini.speech(body.text, body.language === 'ml' || body.language === 'en' ? body.language : null);
    res.set({ 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    return new StreamableFile(audio);
  }
}
