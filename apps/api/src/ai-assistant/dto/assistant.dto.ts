// Request bodies for the AI Assistant endpoints (owner request 2026-12-12).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { Transform } from 'class-transformer';
import { ASSISTANT_CHAT_MODELS, ASSISTANT_LANGUAGES, ASSISTANT_MAX_TEXT, ASSISTANT_SPEECH_MAX, ASSISTANT_TTS_VOICES, type AssistantLanguage } from '@hms/shared';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class AssistantChatDto {
  @ApiPropertyOptional({ description: 'The conversation to continue; empty starts a new one.' })
  @IsOptional()
  @IsUUID()
  conversationId?: string | null;

  @ApiProperty({ maxLength: ASSISTANT_MAX_TEXT })
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Type a message.' })
  @MaxLength(ASSISTANT_MAX_TEXT, { message: `A message can be at most ${ASSISTANT_MAX_TEXT} characters.` })
  message!: string;

  @ApiPropertyOptional({ enum: ASSISTANT_LANGUAGES, description: 'The language chosen on the page: replies are always in it (auto: the language of each message).' })
  @IsOptional()
  @IsIn(ASSISTANT_LANGUAGES)
  language?: AssistantLanguage;
}

export class AssistantTranscribeDto {
  @ApiPropertyOptional({ enum: ASSISTANT_LANGUAGES })
  @IsOptional()
  @IsIn(ASSISTANT_LANGUAGES)
  language?: AssistantLanguage;
}

export class AssistantSpeechDto {
  @ApiProperty({ maxLength: ASSISTANT_SPEECH_MAX })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(ASSISTANT_SPEECH_MAX)
  text!: string;

  @ApiPropertyOptional({ enum: ASSISTANT_LANGUAGES, description: 'The language chosen on the page: the voice speaks it.' })
  @IsOptional()
  @IsIn(ASSISTANT_LANGUAGES)
  language?: AssistantLanguage;
}

// Super Admin settings (owner request 2026-12-12: "add option to set apikey in super admin").
// Google AI Studio keys come in two forms: the classic 39-character "AIza..." key and the newer, longer "AQ." key with
// dots (owner report 2026-12-12: a real new key was refused). Checked loosely: 20-300 characters with no spaces; Google's
// own test is what decides. Spaces or line breaks picked up when copying are removed first.
const GEMINI_KEY = /^[A-Za-z0-9._~+/=-]{20,300}$/;
const keyText = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.replace(/\s+/g, '') : value);
const KEY_MESSAGE = 'This does not look like a Gemini API key. Copy it from aistudio.google.com/apikey.';

// The Super Admin's own password, asked again before the full key is shown.
export class RevealAssistantKeyDto {
  @ApiProperty({ description: 'The signed-in Super Admin’s password' })
  @IsString()
  @MinLength(1, { message: 'Enter your password.' })
  @MaxLength(200)
  password!: string;
}

export class SaveAssistantSettingsDto {
  @ApiPropertyOptional({ description: 'A new Google Gemini API key; leave empty to keep the saved one.' })
  @IsOptional()
  @Transform(keyText)
  @IsString()
  @ValidateIf((_, value) => value !== '')
  @Matches(GEMINI_KEY, { message: KEY_MESSAGE })
  apiKey?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  removeKey?: boolean;

  @ApiProperty({ enum: ASSISTANT_CHAT_MODELS })
  @IsIn(ASSISTANT_CHAT_MODELS, { message: 'Choose a chat model from the list.' })
  model!: string;

  @ApiProperty()
  @IsBoolean()
  voiceInput!: boolean;

  @ApiProperty()
  @IsBoolean()
  spokenReplies!: boolean;

  @ApiProperty({ enum: ASSISTANT_TTS_VOICES })
  @IsIn(ASSISTANT_TTS_VOICES, { message: 'Choose a voice from the list.' })
  voice!: string;
}

export class TestAssistantKeyDto {
  @ApiPropertyOptional({ description: 'A key to test before saving; leave empty to test the key in use.' })
  @IsOptional()
  @Transform(keyText)
  @IsString()
  @ValidateIf((_, value) => value !== '')
  @Matches(GEMINI_KEY, { message: KEY_MESSAGE })
  apiKey?: string;
}
