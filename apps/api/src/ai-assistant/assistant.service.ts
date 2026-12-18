// The AI Assistant conversation (owner request 2026-12-12): the user's message goes to Google Gemini with the tools this user may
// use; the model looks things up through the tools (real data only) and may prepare one change, which is saved as a
// pending action. A pending action is done only when the same user confirms it, before it expires, once: the claim is
// one conditional update, so a double click or a replay cannot make the change twice. Conversations are per user and
// location; every turn, prepared change, confirmation, cancellation and failure is recorded in the audit log.
import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  ASSISTANT_ACTION_TTL_MINUTES,
  ASSISTANT_MAX_TEXT,
  type AssistantActionKind,
  type AssistantActionResponse,
  type AssistantActionStatus,
  type AssistantActionView,
  type AssistantCapability,
  type AssistantChatResponse,
  type AssistantConversationDetail,
  type AssistantConversationSummary,
  type AssistantLanguage,
  type AssistantMessageView,
  type AssistantStatus,
} from '@hms/shared';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import type { ClientMeta } from '../common/http/client-meta.js';
import { businessUserActor } from '../common/tenancy/property-scope.js';
import { locationScope } from '../common/tenancy/tenant-scope.js';
import { todayInTimeZone } from '../common/time/location-date.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AssistantToolsService, problemText, ToolProblem, type ActionResult, type PreparedAction, type ToolContext } from './assistant-tools.service.js';
import { GeminiClient, type GeminiContent, type GeminiPart } from './gemini.client.js';

const MAX_ROUNDS = 6;
const HISTORY = 30;
const TOOL_RESULT_MAX = 12_000;

type ActionRow = Prisma.AssistantActionGetPayload<object>;
type MessageRow = Prisma.AssistantMessageGetPayload<{ include: { action: true } }>;

/** True when the text is mostly Malayalam script. */
export function isMalayalam(text: string): boolean {
  return /[ഀ-ൿ]/.test(text);
}

/** The instructions for the model. */
// The reply language: the one chosen on the page (owner request 2026-12-12: "based on selected language speech work"), or
// with "Auto" the language of each message.
const LANGUAGE_RULES: Record<AssistantLanguage, string> = {
  auto: 'LANGUAGE: Reply in the language and script of the user\'s latest message. Malayalam script → reply in Malayalam (common hotel words such as room, check-in, checkout, booking may stay in English). English → English. Malayalam written in English letters (Manglish) → reply in Manglish.',
  ml: 'LANGUAGE: The user chose Malayalam. Always reply in Malayalam script, even when they write or speak in English or Manglish (common hotel words such as room, check-in, checkout, booking, and names, numbers and dates may stay as they are).',
  en: 'LANGUAGE: The user chose English. Always reply in simple English, even when they write or speak in Malayalam or Manglish.',
};

export function systemPrompt(input: { businessName: string; locationName: string; today: string; tomorrow: string; timezone: string; currency: string; userName: string; role: string; capabilities: AssistantCapability[]; language?: AssistantLanguage }): string {
  return [
    `You are the CloudMyHotel AI Assistant for the hotel "${input.businessName}", location "${input.locationName}". You help ${input.userName} (${input.role}) run the front desk.`,
    `Today at the hotel is ${input.today} (tomorrow ${input.tomorrow}), time zone ${input.timezone}, currency ${input.currency}. All work is for this location only.`,
    `${LANGUAGE_RULES[input.language ?? 'auto']} Keep replies short and friendly; use short lists for several rooms or guests.`,
    'DATES: Turn relative dates into YYYY-MM-DD: ഇന്ന്/innu/today = today, നാളെ/naale/tomorrow = tomorrow, മറ്റന്നാൾ/mattannal = the day after tomorrow.',
    'FACTS: Use the tools for every fact about rooms, availability, rates, reservations, guests, bills, payments, occupancy, revenue and housekeeping. Never invent or guess room availability, booking numbers, amounts, payment status or guest details; say only what a tool returned in this conversation. If a tool returns an error, explain it in simple words and ask what is needed.',
    'CHANGES: You cannot make changes yourself. To create, edit or cancel a reservation, or to check a guest in or out, first collect the needed details (ask for anything missing: dates, room, guest name, a phone number for a new guest, payment received, cancel reason), then call the matching prepare_ tool. A prepared change is NOT done: tell the user to check the card below and press Confirm. Never say a booking was created, cancelled, checked in or out unless an earlier message shows the action as done with its real result.',
    'Before preparing a booking for a specific room, check its availability for the dates. Prepare only one change at a time.',
    `What this user may use: ${input.capabilities.join(', ') || 'nothing'}. If they ask for something outside this, say they do not have access and should ask their Admin. For anything not about this hotel's work in CloudMyHotel, politely say you can only help with hotel operations.`,
  ].join('\n');
}

@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly gemini: GeminiClient,
    private readonly tools: AssistantToolsService,
  ) {}

  async status(auth: BusinessAuthContext): Promise<AssistantStatus> {
    const { configured, transcription, speech } = await this.gemini.availability();
    return {
      available: configured,
      reason: configured ? null : 'The AI Assistant is not set up yet (no Gemini API key). Ask your CloudMyHotel administrator to add it in the Super Admin console.',
      transcription,
      speech,
      capabilities: this.tools.capabilities(auth.permissions),
    };
  }

  // ───────────── Conversations ─────────────

  async conversations(auth: BusinessAuthContext): Promise<AssistantConversationSummary[]> {
    const { businessId, locationId } = locationScope(auth);
    const rows = await this.prisma.assistantConversation.findMany({ where: { businessId, locationId, userId: auth.userId, archivedAt: null }, orderBy: { updatedAt: 'desc' }, take: 50 });
    return rows.map((row) => ({ id: row.id, title: row.title, updatedAt: row.updatedAt.toISOString() }));
  }

  async conversation(auth: BusinessAuthContext, id: string): Promise<AssistantConversationDetail> {
    const row = await this.ownConversation(auth, id);
    const messages = await this.prisma.assistantMessage.findMany({ where: { conversationId: row.id, businessId: row.businessId }, include: { action: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    return { id: row.id, title: row.title, updatedAt: row.updatedAt.toISOString(), messages: messages.map((m) => this.messageView(m)) };
  }

  /** Hides a conversation from the user's list (kept for the audit trail); its pending changes can no longer be confirmed. */
  async archive(auth: BusinessAuthContext, id: string, meta: ClientMeta): Promise<void> {
    const row = await this.ownConversation(auth, id);
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.assistantAction.updateMany({ where: { conversationId: row.id, businessId: row.businessId, status: 'PENDING' }, data: { status: 'CANCELLED', decidedAt: now } }),
      this.prisma.assistantConversation.update({ where: { id: row.id }, data: { archivedAt: now } }),
    ]);
    await this.audit.record({ ...businessUserActor(auth, meta), businessId: row.businessId, locationId: row.locationId, action: 'ai_assistant.conversation_archived', entityType: 'AssistantConversation', entityId: row.id });
  }

  private async ownConversation(auth: BusinessAuthContext, id: string) {
    const { businessId, locationId } = locationScope(auth);
    const row = await this.prisma.assistantConversation.findFirst({ where: { id, businessId, locationId, userId: auth.userId, archivedAt: null } });
    if (!row) throw new NotFoundException('Conversation not found.');
    return row;
  }

  // ───────────── Chat ─────────────

  async chat(auth: BusinessAuthContext, input: { conversationId: string | null; message: string; language?: AssistantLanguage }, meta: ClientMeta): Promise<AssistantChatResponse> {
    const ctx = await this.context(auth, meta);
    const message = input.message.trim().slice(0, ASSISTANT_MAX_TEXT);
    const existing = input.conversationId ? await this.ownConversation(auth, input.conversationId) : null;
    const history = existing ? await this.prisma.assistantMessage.findMany({ where: { conversationId: existing.id, businessId: existing.businessId }, include: { action: true }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: HISTORY }) : [];

    const location = await this.prisma.location.findFirstOrThrow({ where: { id: ctx.scope.locationId, businessId: ctx.scope.businessId }, select: { name: true, timezone: true, business: { select: { name: true } } } });
    const tomorrow = new Date(`${ctx.today}T00:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const system = systemPrompt({
      businessName: location.business.name,
      locationName: location.name,
      today: ctx.today,
      tomorrow: tomorrow.toISOString().slice(0, 10),
      timezone: location.timezone,
      currency: ctx.currency,
      userName: auth.name,
      role: auth.role,
      capabilities: this.tools.capabilities(auth.permissions),
      language: input.language ?? 'auto',
    });
    const contents = alternating([...history.reverse().map((m) => this.historyMessage(m)), { role: 'user', parts: [{ text: message }] }]);
    const definitions = this.tools.definitions(auth.permissions);

    const used = new Set<AssistantCapability>();
    const toolNames: string[] = [];
    let prepared: PreparedAction | null = null;
    let answer = '';
    for (let round = 0; round < MAX_ROUNDS; round += 1) {
      // The last round must answer in words, so a model that keeps calling tools still ends.
      const reply = await this.gemini.chat(system, contents, definitions, round < MAX_ROUNDS - 1);
      if (reply.calls.length === 0) {
        answer = (reply.text ?? '').trim();
        break;
      }
      // The model's turn goes back unchanged (Gemini needs its thought signatures), then all the results in one turn.
      contents.push(reply.content);
      const results: GeminiPart[] = [];
      for (const call of reply.calls) {
        toolNames.push(call.name);
        const capability = this.tools.capabilityOf(call.name);
        let output: unknown;
        try {
          if (prepared && call.name.startsWith('prepare_')) throw new ToolProblem('A change is already prepared in this answer. Prepare only one change at a time.');
          const outcome = await this.tools.run(ctx, call.name, call.args);
          if (capability) used.add(capability);
          if ('prepared' in outcome) {
            prepared = outcome.prepared;
            output = { prepared: true, details: outcome.prepared.details, note: 'Not done yet. Summarise it and tell the user to check the card and press Confirm (or Cancel).' };
          } else {
            output = outcome.data;
          }
        } catch (error) {
          if (!(error instanceof ToolProblem) && !(error instanceof Error && 'getStatus' in error)) this.logger.error(`Assistant tool ${call.name} failed`, error instanceof Error ? error.stack : undefined);
          output = { error: problemText(error) };
        }
        results.push({ functionResponse: { ...(call.id ? { id: call.id } : {}), name: call.name, response: { result: toolResult(output) } } });
      }
      contents.push({ role: 'user', parts: results });
    }
    if (!answer) answer = prepared ? (isMalayalam(message) ? 'വിവരങ്ങൾ താഴെ കാണാം. ശരിയാണെങ്കിൽ Confirm അമർത്തുക.' : 'Please check the details below and press Confirm.') : isMalayalam(message) ? 'ക്ഷമിക്കണം, ഉത്തരം തയ്യാറാക്കാൻ കഴിഞ്ഞില്ല. ഒന്നുകൂടി ചോദിക്കാമോ?' : 'Sorry, I could not prepare an answer. Could you ask again?';

    // Saved together: the conversation, the user's message, the answer, and the prepared change (earlier pending changes of
    // the conversation can no longer be confirmed, so two versions of the same change are never both confirmable).
    const sources = [...used];
    const saved = await this.prisma.$transaction(async (tx) => {
      const conversation = existing
        ? await tx.assistantConversation.update({ where: { id: existing.id }, data: { updatedAt: new Date() } })
        : await tx.assistantConversation.create({ data: { businessId: ctx.scope.businessId, locationId: ctx.scope.locationId, userId: auth.userId, title: titleOf(message) } });
      const userMessage = await tx.assistantMessage.create({ data: { conversationId: conversation.id, businessId: conversation.businessId, role: 'USER', text: message } });
      const assistantMessage = await tx.assistantMessage.create({ data: { conversationId: conversation.id, businessId: conversation.businessId, role: 'ASSISTANT', text: answer, sources } });
      let action: ActionRow | null = null;
      if (prepared) {
        const now = new Date();
        await tx.assistantAction.updateMany({ where: { conversationId: conversation.id, businessId: conversation.businessId, status: 'PENDING' }, data: { status: 'EXPIRED', decidedAt: now } });
        action = await tx.assistantAction.create({
          data: {
            conversationId: conversation.id,
            messageId: assistantMessage.id,
            businessId: conversation.businessId,
            locationId: ctx.scope.locationId,
            userId: auth.userId,
            kind: prepared.kind,
            payload: prepared.payload as unknown as Prisma.InputJsonValue,
            details: prepared.details as unknown as Prisma.InputJsonValue,
            expiresAt: new Date(now.getTime() + ASSISTANT_ACTION_TTL_MINUTES * 60_000),
          },
        });
      }
      await this.audit.record(
        {
          ...ctx.actor,
          businessId: conversation.businessId,
          locationId: ctx.scope.locationId,
          action: prepared ? 'ai_assistant.action_prepared' : 'ai_assistant.chat',
          entityType: prepared ? 'AssistantAction' : 'AssistantConversation',
          entityId: action?.id ?? conversation.id,
          metadata: { conversationId: conversation.id, tools: toolNames, ...(prepared ? { kind: prepared.kind, details: prepared.details } : {}) } as unknown as Prisma.InputJsonValue,
        },
        tx,
      );
      return { conversation, userMessage, assistantMessage: { ...assistantMessage, action } };
    });
    return {
      conversation: { id: saved.conversation.id, title: saved.conversation.title, updatedAt: saved.conversation.updatedAt.toISOString() },
      messages: [this.messageView({ ...saved.userMessage, action: null }), this.messageView(saved.assistantMessage)],
    };
  }

  // ───────────── Confirm and cancel ─────────────

  async confirm(auth: BusinessAuthContext, actionId: string, meta: ClientMeta): Promise<AssistantActionResponse> {
    const action = await this.ownAction(auth, actionId);
    const ctx = await this.context(auth, meta);
    const now = new Date();
    // Claimed once: only one request can move it from PENDING (and only before it expires).
    const claimed = await this.prisma.assistantAction.updateMany({ where: { id: action.id, businessId: action.businessId, userId: auth.userId, status: 'PENDING', expiresAt: { gt: now } }, data: { status: 'CONFIRMED', decidedAt: now } });
    if (claimed.count === 0) {
      if (action.status === 'PENDING' && action.expiresAt <= now) {
        await this.prisma.assistantAction.updateMany({ where: { id: action.id, status: 'PENDING' }, data: { status: 'EXPIRED', decidedAt: now } });
        throw new ConflictException('This change has expired. Ask the assistant again.');
      }
      throw new ConflictException(`This change is already ${statusWord(action.status === 'PENDING' ? 'CONFIRMED' : action.status)}.`);
    }
    const payload = action.payload as unknown as PreparedAction['payload'];
    const malayalam = await this.lastUserWroteMalayalam(action.conversationId, action.businessId);
    let result: ActionResult | null = null;
    let error: string | null = null;
    try {
      result = await this.tools.execute(ctx, action.kind as AssistantActionKind, payload);
    } catch (failure) {
      error = problemText(failure);
      if (!(failure instanceof Error && 'getStatus' in failure)) this.logger.error('Assistant action failed', failure instanceof Error ? failure.stack : undefined);
    }
    const text = result ? `${malayalam ? '✅ പൂർത്തിയായി. ' : '✅ Done. '}${result.text}` : `${malayalam ? '❌ ചെയ്യാൻ കഴിഞ്ഞില്ല: ' : '❌ Could not complete: '}${error}`;
    const saved = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.assistantAction.update({
        where: { id: action.id },
        data: result ? { result: result as unknown as Prisma.InputJsonValue } : { status: 'FAILED', error },
      });
      const message = await tx.assistantMessage.create({ data: { conversationId: action.conversationId, businessId: action.businessId, role: 'ASSISTANT', text } });
      await tx.assistantConversation.update({ where: { id: action.conversationId }, data: { updatedAt: new Date() } });
      await this.audit.record(
        {
          ...ctx.actor,
          businessId: action.businessId,
          locationId: action.locationId,
          action: result ? 'ai_assistant.action_confirmed' : 'ai_assistant.action_failed',
          entityType: 'AssistantAction',
          entityId: action.id,
          metadata: { kind: action.kind, conversationId: action.conversationId, ...(result ? { reference: result.reference, result: result.text } : { error }) } as unknown as Prisma.InputJsonValue,
        },
        tx,
      );
      return { updated, message };
    });
    return { action: this.actionView(saved.updated), message: this.messageView({ ...saved.message, action: null }) };
  }

  async cancel(auth: BusinessAuthContext, actionId: string, meta: ClientMeta): Promise<AssistantActionResponse> {
    const action = await this.ownAction(auth, actionId);
    const now = new Date();
    const claimed = await this.prisma.assistantAction.updateMany({ where: { id: action.id, businessId: action.businessId, userId: auth.userId, status: 'PENDING' }, data: { status: 'CANCELLED', decidedAt: now } });
    if (claimed.count === 0) throw new ConflictException(`This change is already ${statusWord(action.status)}.`);
    const malayalam = await this.lastUserWroteMalayalam(action.conversationId, action.businessId);
    const saved = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.assistantAction.findUniqueOrThrow({ where: { id: action.id } });
      const message = await tx.assistantMessage.create({ data: { conversationId: action.conversationId, businessId: action.businessId, role: 'ASSISTANT', text: malayalam ? 'ശരി, റദ്ദാക്കി. ഒന്നും മാറ്റിയിട്ടില്ല.' : 'Okay, cancelled. Nothing was changed.' } });
      await this.audit.record({ ...businessUserActor(auth, meta), businessId: action.businessId, locationId: action.locationId, action: 'ai_assistant.action_cancelled', entityType: 'AssistantAction', entityId: action.id, metadata: { kind: action.kind, conversationId: action.conversationId } }, tx);
      return { updated, message };
    });
    return { action: this.actionView(saved.updated), message: this.messageView({ ...saved.message, action: null }) };
  }

  // Only the user who asked, at the same business and location, can decide a change.
  private async ownAction(auth: BusinessAuthContext, id: string): Promise<ActionRow> {
    const { businessId, locationId } = locationScope(auth);
    const action = await this.prisma.assistantAction.findFirst({ where: { id, businessId, userId: auth.userId, conversation: { archivedAt: null } } });
    if (!action) throw new NotFoundException('Action not found.');
    if (action.locationId !== locationId) throw new ConflictException('This change was prepared for another location. Switch to that location first.');
    return action;
  }

  private async lastUserWroteMalayalam(conversationId: string, businessId: string): Promise<boolean> {
    const last = await this.prisma.assistantMessage.findFirst({ where: { conversationId, businessId, role: 'USER' }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { text: true } });
    return isMalayalam(last?.text ?? '');
  }

  // ───────────── Helpers ─────────────

  private async context(auth: BusinessAuthContext, meta: ClientMeta): Promise<ToolContext> {
    const scope = locationScope(auth);
    const location = await this.prisma.location.findFirstOrThrow({ where: { id: scope.locationId, businessId: scope.businessId }, select: { timezone: true, currencyCode: true } });
    return {
      auth,
      access: { ...scope, role: auth.role, permissions: auth.permissions },
      scope,
      guestAccess: { ...scope, canSeeNotes: auth.permissions.includes('guests.notes.view') },
      actor: businessUserActor(auth, meta),
      today: todayInTimeZone(location.timezone),
      currency: location.currencyCode,
    };
  }

  // Earlier messages for the model; a prepared change is described with its current status and real result.
  private historyMessage(m: MessageRow): GeminiContent {
    if (m.role === 'USER') return { role: 'user', parts: [{ text: m.text }] };
    let content = m.text;
    if (m.action) {
      const view = this.actionView(m.action);
      content += `\n[Prepared change ${view.kind}: status ${view.status}${view.result ? `; result: ${view.result.text}` : ''}${view.error ? `; error: ${view.error}` : ''}]`;
    }
    return { role: 'model', parts: [{ text: content }] };
  }

  private messageView(m: MessageRow | (Omit<MessageRow, 'action'> & { action: ActionRow | null })): AssistantMessageView {
    return {
      id: m.id,
      role: m.role === 'USER' ? 'user' : 'assistant',
      text: m.text,
      sources: m.sources as AssistantCapability[],
      action: m.action ? this.actionView(m.action) : null,
      createdAt: m.createdAt.toISOString(),
    };
  }

  private actionView(a: ActionRow): AssistantActionView {
    const status: AssistantActionStatus = a.status === 'PENDING' && a.expiresAt.getTime() <= Date.now() ? 'EXPIRED' : (a.status as AssistantActionStatus);
    return {
      id: a.id,
      kind: a.kind as AssistantActionKind,
      status,
      details: a.details as unknown as AssistantActionView['details'],
      result: (a.result as unknown as ActionResult | null) ?? null,
      error: a.error,
      expiresAt: a.expiresAt.toISOString(),
      createdAt: a.createdAt.toISOString(),
    };
  }
}

// The conversation as Gemini expects it: starting with the user, and turns alternating (two saved assistant messages in a
// row, such as an answer and a confirmation result, become one turn).
function alternating(contents: GeminiContent[]): GeminiContent[] {
  const out: GeminiContent[] = [];
  for (const content of contents) {
    if (out.length === 0 && content.role !== 'user') continue;
    const last = out.at(-1);
    if (last && last.role === content.role) last.parts = [...last.parts, ...content.parts];
    else out.push({ role: content.role, parts: [...content.parts] });
  }
  return out;
}

// A tool's output for the model; very long output is cut (as text) so one answer cannot fill the request.
function toolResult(output: unknown): unknown {
  const json = JSON.stringify(output ?? null);
  return json.length > TOOL_RESULT_MAX ? `${json.slice(0, TOOL_RESULT_MAX)}…(more results not shown; ask a narrower question)` : (output ?? null);
}

function titleOf(message: string): string {
  const oneLine = message.replace(/\s+/g, ' ').trim();
  return oneLine.length > 60 ? `${oneLine.slice(0, 57)}…` : oneLine || 'Conversation';
}

function statusWord(status: string): string {
  return { CONFIRMED: 'done', CANCELLED: 'cancelled', FAILED: 'failed', EXPIRED: 'expired', PENDING: 'pending' }[status] ?? status.toLowerCase();
}
