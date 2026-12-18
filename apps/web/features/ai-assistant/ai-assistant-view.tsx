// The AI Assistant page (/ai-assistant, owner request 2026-12-12): chat with CloudMyHotel in Malayalam, English or Manglish,
// by typing or speaking. The assistant looks things up with the user's own permissions (availability, reservations,
// guests, bills, occupancy, housekeeping) and can prepare a change (book, edit, cancel, check in, check out) that is made
// only when the user presses Confirm on its card. Conversations are kept per user and location. Voice: the microphone
// records and the server turns speech into text (or the browser's own speech recognition when the server has no voice
// set up); in Voice mode what is heard is sent at once and replies are read aloud. "Voice call" opens a hands-free call
// screen (voice-call.tsx) that keeps listening and answering aloud. The API checks "assistant.use".
'use client';

import {
  ASSISTANT_ACTION_LABELS,
  ASSISTANT_ACTION_STATUS_LABELS,
  ASSISTANT_CAPABILITY_LABELS,
  ASSISTANT_LANGUAGE_LABELS,
  ASSISTANT_LANGUAGES,
  ASSISTANT_MAX_TEXT,
  ASSISTANT_SPEECH_LANG,
  ASSISTANT_SPEECH_MAX,
  ASSISTANT_SUGGESTIONS,
  type AssistantActionResponse,
  type AssistantActionView,
  type AssistantChatResponse,
  type AssistantConversationDetail,
  type AssistantConversationSummary,
  type AssistantLanguage,
  type AssistantMessageView,
  type AssistantStatus,
} from '@hms/shared';
import Link from 'next/link';
import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { compactInputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { Alert, EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useBusinessSession } from '@/features/business/business-session';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiGet, apiPostBlob, apiRequest, apiUpload, errorMessages } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { VoiceCall } from './voice-call';

type Mode = 'text' | 'voice';
const MODE_KEY = 'hms.assistant.mode';
const LANGUAGE_KEY = 'hms.assistant.language';

const isMalayalam = (text: string) => /[ഀ-ൿ]/.test(text);

// Browser speech recognition (Chrome, Edge, Safari), used only when the server has no voice input.
interface BrowserRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
function browserRecognition(): (new () => BrowserRecognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => BrowserRecognition; webkitSpeechRecognition?: new () => BrowserRecognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function readSetting<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const value = window.localStorage.getItem(key);
    return value && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
  } catch {
    return fallback;
  }
}
function saveSetting(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Settings are a convenience only.
  }
}

export function AiAssistantView() {
  const { info, can } = useBusinessSession();
  if (!info) return <LoadingState />;
  if (!can('assistant.use')) return <EmptyState icon="assistant" message="You do not have access to the AI Assistant." hint="Ask your Admin." />;
  return <AssistantPage />;
}

function AssistantPage() {
  const status = useApiQuery<AssistantStatus>('/assistant/status');
  if (status.error) return <ErrorState error={status.error} onRetry={status.reload} />;
  if (!status.data) return <LoadingState />;
  if (!status.data.available) {
    return (
      <Alert tone="warning" title="AI Assistant is not available">
        {status.data.reason}
      </Alert>
    );
  }
  return <Assistant status={status.data} />;
}

function Assistant({ status }: { status: AssistantStatus }) {
  const notify = useNotify();
  const conversations = useApiQuery<AssistantConversationSummary[]>('/assistant/conversations');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AssistantMessageView[]>([]);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [mode, setMode] = useState<Mode>('text');
  const [language, setLanguage] = useState<AssistantLanguage>('auto');
  const [showList, setShowList] = useState(false);
  const [calling, setCalling] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const speaker = useSpeaker(status.speech, language);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the saved settings once in the browser
    setMode(readSetting<Mode>(MODE_KEY, ['text', 'voice'], 'text'));
    setLanguage(readSetting<AssistantLanguage>(LANGUAGE_KEY, ASSISTANT_LANGUAGES, 'auto'));
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [messages, sending]);

  const open = useCallback(
    async (id: string | null) => {
      speaker.stop();
      setShowList(false);
      setConversationId(id);
      if (!id) {
        setMessages([]);
        input.current?.focus();
        return;
      }
      setLoadingConversation(true);
      try {
        const detail = await apiGet<AssistantConversationDetail>(`/assistant/conversations/${id}`);
        setMessages(detail.messages);
      } catch (error) {
        notify(errorMessages(error).join(' '), 'error');
      } finally {
        setLoadingConversation(false);
      }
    },
    [notify, speaker],
  );

  // Sends a message; resolves with the assistant's answer (null when it failed). speakReply: read the answer aloud here.
  const send = useCallback(
    async (text: string, speakReply = mode === 'voice'): Promise<AssistantMessageView | null> => {
      const message = text.trim();
      if (!message || sending) return null;
      speaker.stop();
      setSending(true);
      setDraft('');
      const pending: AssistantMessageView = { id: `pending-${Date.now()}`, role: 'user', text: message, sources: [], action: null, createdAt: new Date().toISOString() };
      setMessages((current) => [...current, pending]);
      try {
        const reply = await apiRequest<AssistantChatResponse>('POST', '/assistant/chat', { body: { conversationId, message, language } });
        setConversationId(reply.conversation.id);
        setMessages((current) => [...current.filter((m) => m.id !== pending.id), ...reply.messages]);
        conversations.reload();
        const answer = reply.messages.find((m) => m.role === 'assistant');
        if (answer && speakReply) speaker.speak(answer.text);
        return answer ?? null;
      } catch (error) {
        setMessages((current) => current.filter((m) => m.id !== pending.id));
        setDraft(message);
        notify(errorMessages(error).join(' '), 'error');
        return null;
      } finally {
        setSending(false);
      }
    },
    [conversationId, conversations, language, mode, notify, sending, speaker],
  );

  const decide = useCallback(
    async (action: AssistantActionView, decision: 'confirm' | 'cancel', speakReply = mode === 'voice'): Promise<AssistantMessageView | null> => {
      try {
        const reply = await apiRequest<AssistantActionResponse>('POST', `/assistant/actions/${action.id}/${decision}`);
        setMessages((current) => [...current.map((m) => (m.action?.id === action.id ? { ...m, action: reply.action } : m)), reply.message]);
        if (decision === 'confirm') notify(reply.action.status === 'CONFIRMED' ? (reply.action.result?.text ?? 'Done.') : (reply.action.error ?? 'Could not complete.'), reply.action.status === 'CONFIRMED' ? 'success' : 'error');
        if (speakReply) speaker.speak(reply.message.text);
        conversations.reload();
        return reply.message;
      } catch (error) {
        notify(errorMessages(error).join(' '), 'error');
        if (conversationId) void open(conversationId);
        return null;
      }
    },
    [conversationId, conversations, mode, notify, open, speaker],
  );

  const remove = useCallback(
    async (id: string) => {
      try {
        await apiRequest('DELETE', `/assistant/conversations/${id}`);
        if (id === conversationId) void open(null);
        conversations.reload();
      } catch (error) {
        notify(errorMessages(error).join(' '), 'error');
      }
    },
    [conversationId, conversations, notify, open],
  );

  const recorder = useRecorder({
    server: status.transcription,
    language,
    onText: (text) => {
      if (mode === 'voice') void send(text, true);
      else {
        setDraft((current) => (current ? `${current} ${text}` : text).slice(0, ASSISTANT_MAX_TEXT));
        input.current?.focus();
      }
    },
    onError: (message) => notify(message, 'error'),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(draft);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send(draft);
    }
  };
  const suggestions = ASSISTANT_SUGGESTIONS.filter((s) => status.capabilities.includes(s.capability));
  const list = conversations.data ?? [];

  return (
    <section className="grid min-h-0 gap-4 lg:grid-cols-[260px_minmax(0,1fr)]" aria-label="AI Assistant">
      <aside className={`${showList ? 'flex' : 'hidden'} min-w-0 flex-col gap-3 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm lg:flex dark:border-slate-800 dark:bg-slate-900`} aria-label="Conversations">
        <Button onClick={() => void open(null)}>
          <Icon name="plus" className="mr-1.5 h-4 w-4" /> New chat
        </Button>
        <h2 className="m-0 mt-1 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">History</h2>
        {list.length === 0 ? (
          <p className="m-0 text-sm text-slate-500 dark:text-slate-400">No conversations yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {list.map((c) => (
              <li key={c.id} className={`group flex items-center gap-1 rounded-xl ${c.id === conversationId ? 'bg-brand-50 dark:bg-brand-950' : 'hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
                <button type="button" onClick={() => void open(c.id)} className="min-w-0 flex-1 px-3 py-2 text-left" aria-current={c.id === conversationId ? 'true' : undefined}>
                  <span className="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">{c.title}</span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">{formatDateTime(c.updatedAt)}</span>
                </button>
                <button type="button" onClick={() => void remove(c.id)} className="mr-1 rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-red-500 dark:hover:bg-slate-900" aria-label={`Remove conversation ${c.title}`}>
                  <Icon name="trash" className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>

      <div className="relative flex min-h-[70vh] min-w-0 flex-col rounded-2xl border border-slate-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <header className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-950 dark:text-brand-300">
            <Icon name="assistant" className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1 basis-[calc(100%-3rem)] sm:basis-auto">
            <h2 className="m-0 text-base font-bold text-slate-900 dark:text-white">CloudMyHotel AI Assistant</h2>
            <p className="m-0 text-xs text-slate-500 dark:text-slate-400">മലയാളം · English · Manglish — type or speak</p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {calling ? (
            <Button size="sm" variant="danger" onClick={() => setCalling(false)}>
              <Icon name="stop" className="mr-1 h-4 w-4" /> End call
            </Button>
          ) : (
            <Button
              size="sm"
              onClick={() => {
                speaker.stop();
                recorder.stop();
                setCalling(true);
              }}
              disabled={!recorder.supported}
              title={recorder.supported ? 'Talk hands-free: it listens and answers aloud' : 'Voice is not available in this browser'}
            >
              <Icon name="mic" className="mr-1 h-4 w-4" /> Voice call
            </Button>
          )}
          <Button variant="secondary" size="sm" className="lg:hidden" onClick={() => setShowList((v) => !v)} aria-expanded={showList}>
            <Icon name="list" className="mr-1 h-4 w-4" /> History
          </Button>
          <div role="radiogroup" aria-label="Reply mode" className="flex rounded-full border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
            {(['text', 'voice'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => {
                  setMode(m);
                  // Text ends a voice call; the call follows the language menu as it changes.
                  if (m === 'text') setCalling(false);
                  saveSetting(MODE_KEY, m);
                  if (m === 'text') speaker.stop();
                }}
                className={`flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${mode === m ? 'bg-white text-brand-700 shadow-sm dark:bg-slate-900 dark:text-brand-300' : 'text-slate-500 dark:text-slate-400'}`}
              >
                <Icon name={m === 'text' ? 'chat' : 'mic'} className="h-4 w-4" /> {m === 'text' ? 'Text' : 'Voice'}
              </button>
            ))}
          </div>
          <label htmlFor="assistant-language" className="sr-only">
            Language for replies and voice
          </label>
          <select
            id="assistant-language"
            className={compactInputClass}
            value={language}
            onChange={(event) => {
              const value = event.target.value as AssistantLanguage;
              setLanguage(value);
              saveSetting(LANGUAGE_KEY, value);
            }}
          >
            {ASSISTANT_LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {l === 'auto' ? 'Auto language' : ASSISTANT_LANGUAGE_LABELS[l]}
              </option>
            ))}
          </select>
          </div>
        </header>

        {/* The messages and the box below the header. The voice call covers the whole screen (owner request 2026-12-13)
            and has its own language menu, so nothing in this header is needed during a call. */}
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div ref={scroller} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4" aria-live="polite" aria-busy={sending || loadingConversation}>
            {loadingConversation ? (
              <LoadingState />
            ) : messages.length === 0 ? (
              <Welcome status={status} suggestions={suggestions.map((s) => s.text)} onPick={(text) => void send(text)} />
            ) : (
              messages.map((m) => <Message key={m.id} message={m} onDecide={async (action, decision) => void (await decide(action, decision))} onListen={speaker.speak} speaking={speaker.speakingText === m.text} />)
            )}
            {sending && (
              <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400" role="status">
                <Icon name="spinner" className="h-4 w-4 animate-spin" /> Thinking…
              </div>
            )}
          </div>

          <form onSubmit={submit} className="flex items-end gap-2 border-t border-slate-100 p-3 dark:border-slate-800">
            <Button
              variant={recorder.recording ? 'danger' : 'soft'}
              className="!h-11 !w-11 shrink-0 !rounded-full !p-0"
              onClick={() => (recorder.recording ? recorder.stop() : recorder.start())}
              disabled={!recorder.supported || recorder.transcribing || sending}
              aria-label={recorder.recording ? 'Stop recording' : 'Speak'}
              aria-pressed={recorder.recording}
              title={recorder.supported ? (recorder.recording ? 'Stop recording' : 'Speak') : 'Voice input is not available in this browser'}
            >
              <Icon name={recorder.transcribing ? 'spinner' : recorder.recording ? 'stop' : 'mic'} className={`h-5 w-5 ${recorder.transcribing ? 'animate-spin' : ''}`} />
            </Button>
            <label htmlFor="assistant-message" className="sr-only">
              Message
            </label>
            <textarea
              id="assistant-message"
              ref={input}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              maxLength={ASSISTANT_MAX_TEXT}
              rows={1}
              placeholder={recorder.recording ? 'Listening… press stop when done' : 'Ask in Malayalam or English…'}
              className="ui-input ui-search max-h-40 min-h-11 flex-1 resize-none rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-brand-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            {speaker.speakingText && (
              <Button variant="ghost" className="!h-11 !w-11 shrink-0 !rounded-full !p-0" onClick={speaker.stop} aria-label="Stop speaking">
                <Icon name="volumeOff" className="h-5 w-5" />
              </Button>
            )}
            <Button type="submit" className="!h-11 shrink-0 !rounded-full" disabled={!draft.trim() || sending} aria-label="Send">
              <Icon name="send" className="h-5 w-5" />
            </Button>
          </form>
          {/* The voice call covers the whole screen in black (owner request 2026-12-13; it was inside the chat box from 2026-12-12). */}
          {calling && (
            <VoiceCall
              server={status.transcription}
              language={language}
              messages={messages}
              onSend={(text) => send(text, false)}
              onDecide={(action, decision) => decide(action, decision, false)}
              speak={speaker.speakAndWait}
              stopSpeaking={speaker.stop}
              onError={(message) => notify(message, 'error')}
              actionCard={ActionCard}
              onClose={() => setCalling(false)}
              onLanguageChange={(value) => {
                setLanguage(value);
                saveSetting(LANGUAGE_KEY, value);
              }}
            />
          )}
        </div>
      </div>
    </section>
  );
}

function Welcome({ status, suggestions, onPick }: { status: AssistantStatus; suggestions: string[]; onPick: (text: string) => void }) {
  return (
    <div className="m-auto flex max-w-xl flex-col items-center gap-4 py-6 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-950 dark:text-brand-300">
        <Icon name="assistant" className="h-8 w-8" />
      </span>
      <div>
        <h3 className="m-0 text-lg font-bold text-slate-900 dark:text-white">നമസ്കാരം! How can I help?</h3>
        <p className="m-0 mt-1 text-sm text-slate-500 dark:text-slate-400">I check live hotel data. Bookings, cancellations, check-ins and check-outs happen only after you press Confirm.</p>
      </div>
      {suggestions.length > 0 && (
        <ul className="m-0 flex list-none flex-wrap justify-center gap-2 p-0" aria-label="Suggested questions">
          {suggestions.map((text) => (
            <li key={text}>
              <button type="button" onClick={() => onPick(text)} className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 hover:border-brand-400 hover:bg-brand-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-brand-950">
                {text}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="m-0 text-xs text-slate-400 dark:text-slate-500">You can ask about: {status.capabilities.map((c) => ASSISTANT_CAPABILITY_LABELS[c]).join(', ') || 'nothing yet'}.</p>
    </div>
  );
}

function Message({ message, onDecide, onListen, speaking }: { message: AssistantMessageView; onDecide: (action: AssistantActionView, decision: 'confirm' | 'cancel') => Promise<void>; onListen: (text: string) => void; speaking: boolean }) {
  const mine = message.role === 'user';
  return (
    <div className={`flex flex-col gap-2 ${mine ? 'items-end' : 'items-start'}`} data-testid={`assistant-message-${message.role}`}>
      <div className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${mine ? 'rounded-br-md bg-brand-600 text-white' : 'rounded-bl-md bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100'}`}>
        {mine ? message.text : <RichText text={message.text} />}
      </div>
      {!mine && (
        <button type="button" onClick={() => onListen(message.text)} className="flex items-center gap-1 text-xs text-slate-400 hover:text-brand-600" aria-label="Listen to this reply">
          <Icon name="volumeUp" className={`h-4 w-4 ${speaking ? 'text-brand-600' : ''}`} /> Listen
        </button>
      )}
      {message.action && <ActionCard action={message.action} onDecide={onDecide} />}
    </div>
  );
}

// Bold (**text**) in the assistant's replies; everything else is shown as plain text.
function RichText({ text }: { text: string }) {
  const parts: ReactNode[] = text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => (part.startsWith('**') && part.endsWith('**') && part.length > 4 ? <strong key={index}>{part.slice(2, -2)}</strong> : <Fragment key={index}>{part}</Fragment>));
  return <>{parts}</>;
}

function ActionCard({ action, onDecide }: { action: AssistantActionView; onDecide: (action: AssistantActionView, decision: 'confirm' | 'cancel') => Promise<void> }) {
  const [busy, setBusy] = useState<'confirm' | 'cancel' | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (action.status !== 'PENDING') return;
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [action.status]);
  const status = action.status === 'PENDING' && new Date(action.expiresAt).getTime() <= now ? 'EXPIRED' : action.status;
  const decide = async (decision: 'confirm' | 'cancel') => {
    setBusy(decision);
    try {
      await onDecide(action, decision);
    } finally {
      setBusy(null);
    }
  };
  return (
    <section aria-label={ASSISTANT_ACTION_LABELS[action.kind]} className="w-full max-w-md rounded-2xl border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-900 dark:bg-amber-950/30" data-testid="assistant-action">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="m-0 text-sm font-bold text-slate-900 dark:text-white">{ASSISTANT_ACTION_LABELS[action.kind]}</h4>
        <StatusBadge status={status} label={ASSISTANT_ACTION_STATUS_LABELS[status]} />
      </div>
      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
        {action.details.map((detail) => (
          <Fragment key={detail.label}>
            <dt className="text-slate-500 dark:text-slate-400">{detail.label}</dt>
            <dd className="m-0 break-words font-medium text-slate-800 dark:text-slate-100">{detail.value}</dd>
          </Fragment>
        ))}
      </dl>
      {status === 'PENDING' && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="sm" busy={busy === 'confirm'} disabled={busy !== null} onClick={() => void decide('confirm')}>
            <Icon name="check" className="mr-1 h-4 w-4" /> Confirm
          </Button>
          <Button size="sm" variant="secondary" busy={busy === 'cancel'} disabled={busy !== null} onClick={() => void decide('cancel')}>
            Cancel
          </Button>
        </div>
      )}
      {status === 'CONFIRMED' && action.result && (
        <p className="m-0 mt-3 text-sm text-emerald-700 dark:text-emerald-300">
          {action.result.text}{' '}
          {action.result.link && (
            <Link href={action.result.link} className="font-semibold underline">
              Open {action.result.reference ?? ''}
            </Link>
          )}
        </p>
      )}
      {status === 'FAILED' && action.error && <p className="m-0 mt-3 text-sm text-red-600 dark:text-red-400">{action.error}</p>}
      {status === 'EXPIRED' && <p className="m-0 mt-3 text-sm text-slate-500 dark:text-slate-400">This change expired. Ask again to prepare it.</p>}
    </section>
  );
}

// Reads replies aloud: the server's voice when set up (good Malayalam), else the browser's speech synthesis. speakAndWait
// resolves when the reply has been read out (or was stopped), so the voice call knows when to listen again.
export function useSpeaker(server: boolean, language: AssistantLanguage) {
  const [speakingText, setSpeakingText] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const abort = useRef<AbortController | null>(null);
  const finished = useRef<(() => void) | null>(null);

  const settle = useCallback(() => {
    const resolve = finished.current;
    finished.current = null;
    resolve?.();
  }, []);

  const stop = useCallback(() => {
    abort.current?.abort();
    abort.current = null;
    if (audio.current) {
      audio.current.pause();
      URL.revokeObjectURL(audio.current.src);
      audio.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    setSpeakingText(null);
    settle();
  }, [settle]);

  const speak = useCallback(
    async (text: string, done: () => void) => {
      stop();
      const clean = text.replace(/\*\*/g, '').replace(/[✅❌]/g, '').slice(0, ASSISTANT_SPEECH_MAX).trim();
      if (!clean) return done();
      finished.current = done;
      const end = () => {
        setSpeakingText(null);
        settle();
      };
      setSpeakingText(text);
      if (server) {
        const controller = new AbortController();
        abort.current = controller;
        try {
          const blob = await apiPostBlob('/assistant/speech', { text: clean, language }, controller.signal);
          if (controller.signal.aborted) return;
          const player = new Audio(URL.createObjectURL(blob));
          audio.current = player;
          player.onended = end;
          player.onerror = end;
          await player.play();
          return;
        } catch {
          if (controller.signal.aborted) return;
          // Fall back to the browser voice below.
        }
      }
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return end();
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.lang = language === 'en' ? 'en-IN' : language === 'ml' || isMalayalam(clean) ? 'ml-IN' : 'en-IN';
      utterance.onend = end;
      utterance.onerror = end;
      window.speechSynthesis.speak(utterance);
    },
    [language, server, settle, stop],
  );

  const speakAndWait = useCallback((text: string) => new Promise<void>((resolve) => void speak(text, resolve)), [speak]);
  useEffect(() => stop, [stop]);
  return { speak: (text: string) => void speak(text, () => undefined), speakAndWait, stop, speakingText };
}

// The microphone: records and sends the audio to the server for speech to text; without server voice input, uses the
// browser's own speech recognition.
function useRecorder({ server, language, onText, onError }: { server: boolean; language: AssistantLanguage; onText: (text: string) => void; onError: (message: string) => void }) {
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [supported, setSupported] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const recognition = useRef<BrowserRecognition | null>(null);
  const callbacks = useRef({ onText, onError });
  useEffect(() => {
    callbacks.current = { onText, onError };
  });

  useEffect(() => {
    const canRecord = server && typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads what the browser supports once it is loaded
    setSupported(canRecord || browserRecognition() !== null);
  }, [server]);

  const start = async () => {
    const canRecord = server && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
    if (canRecord) {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        callbacks.current.onError('Allow the microphone for this site to speak to the assistant.');
        return;
      }
      const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported(t));
      const media = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const chunks: Blob[] = [];
      media.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      media.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        const blob = new Blob(chunks, { type: media.mimeType || 'audio/webm' });
        if (blob.size === 0) return;
        setTranscribing(true);
        try {
          const form = new FormData();
          form.append('language', language);
          form.append('audio', blob, `speech.${blob.type.includes('mp4') ? 'mp4' : blob.type.includes('ogg') ? 'ogg' : 'webm'}`);
          const { text } = await apiUpload<{ text: string }>('/assistant/transcribe', form);
          if (text.trim()) callbacks.current.onText(text.trim());
          else callbacks.current.onError('Nothing was heard. Please try again.');
        } catch (error) {
          callbacks.current.onError(errorMessages(error).join(' '));
        } finally {
          setTranscribing(false);
        }
      };
      recorder.current = media;
      media.start();
      setRecording(true);
      return;
    }
    const Recognition = browserRecognition();
    if (!Recognition) return;
    const listener = new Recognition();
    listener.lang = ASSISTANT_SPEECH_LANG[language];
    listener.interimResults = false;
    listener.maxAlternatives = 1;
    listener.onresult = (event) => {
      const text = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? '')
        .join(' ')
        .trim();
      if (text) callbacks.current.onText(text);
    };
    listener.onerror = (event) => {
      if (event.error !== 'no-speech' && event.error !== 'aborted') callbacks.current.onError(event.error === 'not-allowed' ? 'Allow the microphone for this site to speak to the assistant.' : 'Voice input stopped. Please try again.');
    };
    listener.onend = () => setRecording(false);
    recognition.current = listener;
    listener.start();
    setRecording(true);
  };

  const stop = () => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
    recorder.current = null;
    recognition.current?.stop();
    recognition.current = null;
  };

  useEffect(
    () => () => {
      recorder.current?.stream.getTracks().forEach((track) => track.stop());
      recognition.current?.stop();
    },
    [],
  );

  return { recording, transcribing, supported, start: () => void start(), stop };
}
