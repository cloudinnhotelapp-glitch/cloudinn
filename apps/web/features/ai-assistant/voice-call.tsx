// Hands-free voice conversation with the AI Assistant (owner request 2026-12-12: "i need chatbot and speaking like this",
// with a picture of a dark call screen: a round assistant badge with a sound meter, a hint line, the conversation as
// bubbles, and Mute and End buttons). The user just talks: the microphone stays open, the end of a sentence is found by
// the pause after it, the speech is written down by the server (or the browser's own recognition), sent, and the answer
// is read aloud; then it listens again. Tapping the badge sends at once (useful in a noisy lobby) or stops the reading.
// A prepared change still needs a tap on Confirm in its card: nothing is changed by voice alone. It covers the whole screen
// in black again (owner request 2026-12-13 "change ai voice call section like previous one black screen full"; it had
// been moved inside the chat box on a white background on 2026-12-12). Because the chat header is covered, the call has
// its own top bar with the language for replies and voice (owner report 2026-12-12: "tab is missing").
'use client';

import { ASSISTANT_LANGUAGE_LABELS, ASSISTANT_LANGUAGES, ASSISTANT_SPEECH_LANG, type AssistantActionView, type AssistantLanguage, type AssistantMessageView } from '@hms/shared';
import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { Icon } from '@/components/ui/icons';
import { apiUpload, errorMessages } from '@/lib/api-client';

type Phase = 'starting' | 'listening' | 'hearing' | 'thinking' | 'speaking' | 'muted' | 'unavailable';

const PHASE_TEXT: Record<Phase, string> = {
  starting: 'Connecting…',
  listening: 'Listening…',
  hearing: 'Listening…',
  thinking: 'Thinking…',
  speaking: 'Speaking…',
  muted: 'Muted',
  unavailable: 'Voice is not available',
};

// A pause this long after speech ends the sentence; very long speech is sent anyway.
const PAUSE_MS = 1300;
// Background noise must not send messages (owner report 2026-12-12: "if am not asking anything automatically send
// message"): speech counts only after this much sustained voice, and a sentence is sent only with this much voice in it;
// shorter sounds (a cough, a door, a word from across the room) are thrown away.
const START_VOICE_MS = 300;
const MIN_VOICE_MS = 700;
const MIN_LEVEL = 0.035;
// A short quiet moment after the assistant speaks, so the end of its own voice is not picked up.
const AFTER_SPEAKING_MS = 600;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const MAX_SPEECH_MS = 30_000;
// Without speech, the recording starts over now and then so it never grows large.
const IDLE_RESTART_MS = 15_000;
const BARS = 5;

interface BrowserRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
function browserRecognition(): (new () => BrowserRecognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => BrowserRecognition; webkitSpeechRecognition?: new () => BrowserRecognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export interface VoiceCallProps {
  /** The server writes speech down (else the browser's own recognition is used). */
  server: boolean;
  language: AssistantLanguage;
  messages: AssistantMessageView[];
  /** Sends what was said; resolves with the assistant's answer (null when it failed; the page shows the error). */
  onSend: (text: string) => Promise<AssistantMessageView | null>;
  /** Confirms or cancels a prepared change; resolves with the assistant's follow-up message. */
  onDecide: (action: AssistantActionView, decision: 'confirm' | 'cancel') => Promise<AssistantMessageView | null>;
  speak: (text: string) => Promise<void>;
  stopSpeaking: () => void;
  onError: (message: string) => void;
  /** The card of a prepared change (with its Confirm and Cancel buttons). */
  actionCard: ComponentType<{ action: AssistantActionView; onDecide: (action: AssistantActionView, decision: 'confirm' | 'cancel') => Promise<void> }>;
  onClose: () => void;
  /** Changes the language for replies and voice (the menu in the call's top bar). */
  onLanguageChange: (language: AssistantLanguage) => void;
}

export function VoiceCall({ server, language, messages, onSend, onDecide, speak, stopSpeaking, onError, actionCard: ActionCard, onClose, onLanguageChange }: VoiceCallProps) {
  const [phase, setPhaseState] = useState<Phase>('starting');
  const [muted, setMuted] = useState(false);
  const phaseRef = useRef<Phase>('starting');
  const active = useRef(true);
  const mutedRef = useRef(false);
  const stream = useRef<MediaStream | null>(null);
  const audioContext = useRef<AudioContext | null>(null);
  const analyser = useRef<AnalyserNode | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const discard = useRef(false);
  const recognition = useRef<BrowserRecognition | null>(null);
  const timing = useRef({ started: 0, voiceStart: 0, lastVoice: 0, lastFrame: 0, voiced: 0, heard: false, floor: 0.01 });
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  const ring = useRef<HTMLDivElement | null>(null);
  const transcript = useRef<HTMLDivElement | null>(null);
  const muteButton = useRef<HTMLButtonElement | null>(null);
  // The latest props, for the long-lived microphone callbacks.
  const props = useRef({ onSend, onDecide, speak, stopSpeaking, onError, language });
  useEffect(() => {
    props.current = { onSend, onDecide, speak, stopSpeaking, onError, language };
  });

  const setPhase = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhaseState(next);
  }, []);

  // Stops the current recording; its audio is thrown away unless `send` is true.
  const stopRecording = useCallback(
    (send: boolean) => {
      discard.current = !send;
      if (recorder.current && recorder.current.state === 'recording') {
        recorder.current.stop();
        if (send) setPhase('thinking');
      } else recorder.current = null;
      // The browser's recognition gives its result when stopped; aborting throws it away.
      if (send) recognition.current?.stop();
      else recognition.current?.abort();
      recognition.current = null;
    },
    [setPhase],
  );

  const listenRef = useRef<() => void>(() => undefined);

  // What was said → the assistant → read aloud → listen again.
  const handleText = useCallback(
    async (text: string) => {
      if (!active.current) return;
      setPhase('thinking');
      const answer = await props.current.onSend(text);
      if (!active.current) return;
      if (answer?.text) {
        setPhase('speaking');
        await props.current.speak(answer.text);
        await pause(AFTER_SPEAKING_MS);
      }
      listenRef.current();
    },
    [setPhase],
  );

  const listen = useCallback(() => {
    if (!active.current) return;
    if (mutedRef.current) return setPhase('muted');
    timing.current = { ...timing.current, started: performance.now(), voiceStart: 0, lastVoice: 0, lastFrame: performance.now(), voiced: 0, heard: false };
    if (server && stream.current) {
      const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported(t));
      const media = new MediaRecorder(stream.current, type ? { mimeType: type } : undefined);
      const chunks: Blob[] = [];
      media.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      media.onstop = async () => {
        if (recorder.current === media) recorder.current = null;
        if (discard.current || !active.current) return;
        const blob = new Blob(chunks, { type: media.mimeType || 'audio/webm' });
        setPhase('thinking');
        try {
          const form = new FormData();
          form.append('language', props.current.language);
          form.append('audio', blob, `speech.${blob.type.includes('mp4') ? 'mp4' : blob.type.includes('ogg') ? 'ogg' : 'webm'}`);
          const { text } = await apiUpload<{ text: string }>('/assistant/transcribe', form);
          if (text.trim()) return void handleText(text.trim());
        } catch (error) {
          props.current.onError(errorMessages(error).join(' '));
        }
        listenRef.current();
      };
      discard.current = false;
      recorder.current = media;
      media.start(250);
      setPhase('listening');
      return;
    }
    const Recognition = browserRecognition();
    if (!Recognition) return setPhase('unavailable');
    const listener = new Recognition();
    let heard = false;
    listener.lang = ASSISTANT_SPEECH_LANG[props.current.language];
    listener.interimResults = false;
    listener.maxAlternatives = 1;
    listener.onresult = (event) => {
      const text = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? '')
        .join(' ')
        .trim();
      if (text) {
        heard = true;
        void handleText(text);
      }
    };
    listener.onerror = (event) => {
      if (event.error === 'not-allowed') {
        props.current.onError('Allow the microphone for this site to talk to the assistant.');
        setPhase('unavailable');
      }
    };
    // The browser stops after a while without speech: start again while the call is open.
    listener.onend = () => {
      if (recognition.current === listener) recognition.current = null;
      if (!heard && active.current && phaseRef.current === 'listening') listenRef.current();
    };
    recognition.current = listener;
    listener.start();
    setPhase('listening');
  }, [handleText, server, setPhase]);

  useEffect(() => {
    listenRef.current = listen;
  }, [listen]);

  // Opens the microphone once, and draws the sound meter.
  useEffect(() => {
    active.current = true;
    let frame = 0;
    const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const samples = new Float32Array(1024);

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const current = phaseRef.current;
      let level = 0;
      if (analyser.current && (current === 'listening' || current === 'hearing')) {
        analyser.current.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) sum += sample * sample;
        level = Math.sqrt(sum / samples.length);
        const t = timing.current;
        const step = Math.min(Math.max(now - t.lastFrame, 0), 100);
        t.lastFrame = now;
        const threshold = Math.max(MIN_LEVEL, t.floor * 3.5);
        if (level > threshold) {
          t.voiced += step;
          t.lastVoice = now;
          if (!t.heard && t.voiced >= START_VOICE_MS) {
            t.heard = true;
            t.voiceStart = now;
            setPhase('hearing');
          }
        } else if (!t.heard) {
          // Scattered short sounds fade away instead of adding up to "speech".
          t.voiced = Math.max(0, t.voiced - step * 0.5);
          t.floor = t.floor * 0.97 + level * 0.03;
        }
        if (t.heard && now - t.voiceStart > MAX_SPEECH_MS) stopRecording(true);
        else if (t.heard && now - t.lastVoice > PAUSE_MS) {
          if (t.voiced >= MIN_VOICE_MS) stopRecording(true);
          else {
            // Too little voice to be a question: start listening afresh without sending anything.
            stopRecording(false);
            listenRef.current();
          }
        } else if (!t.heard && now - t.started > IDLE_RESTART_MS && recorder.current) {
          stopRecording(false);
          listenRef.current();
        }
      }
      // The meter: the voice level while listening, a gentle wave while speaking or thinking, flat when muted.
      const heights = Array.from({ length: BARS }, (_, i) => {
        if (reduceMotion) return 0.35;
        if (current === 'listening' || current === 'hearing') return Math.min(1, 0.15 + level * 9 * (1 - Math.abs(i - 2) * 0.18));
        if (current === 'speaking') return 0.35 + 0.45 * Math.abs(Math.sin(now / 160 + i * 0.9));
        if (current === 'thinking' || current === 'starting') return 0.2 + 0.25 * (0.5 + 0.5 * Math.sin(now / 300 - i * 0.7));
        return 0.12;
      });
      heights.forEach((h, i) => {
        const bar = bars.current[i];
        if (bar) bar.style.transform = `scaleY(${h.toFixed(3)})`;
      });
      if (ring.current) ring.current.style.transform = `scale(${(1 + (reduceMotion ? 0 : Math.min(level * 3, 0.12))).toFixed(3)})`;
    };
    frame = requestAnimationFrame(draw);

    void (async () => {
      if (server && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
        try {
          const media = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
          if (!active.current) return media.getTracks().forEach((track) => track.stop());
          stream.current = media;
          const context = new AudioContext();
          const node = context.createAnalyser();
          node.fftSize = 2048;
          context.createMediaStreamSource(media).connect(node);
          audioContext.current = context;
          analyser.current = node;
        } catch {
          props.current.onError('Allow the microphone for this site to talk to the assistant.');
          return setPhase('unavailable');
        }
      }
      listenRef.current();
    })();

    return () => {
      active.current = false;
      cancelAnimationFrame(frame);
      discard.current = true;
      if (recorder.current?.state === 'recording') recorder.current.stop();
      recognition.current?.abort();
      stream.current?.getTracks().forEach((track) => track.stop());
      void audioContext.current?.close();
      props.current.stopSpeaking();
    };
  }, [server, setPhase, stopRecording]);

  useEffect(() => {
    muteButton.current?.focus();
  }, []);

  useEffect(() => {
    transcript.current?.scrollTo({ top: transcript.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  const end = useCallback(() => {
    active.current = false;
    onClose();
  }, [onClose]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') end();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [end]);

  const toggleMute = () => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (next) {
      if (phaseRef.current === 'listening' || phaseRef.current === 'hearing') {
        stopRecording(false);
        setPhase('muted');
      }
    } else if (phaseRef.current === 'muted') {
      listenRef.current();
    }
  };

  // The badge: sends what was said now, or stops the reading and listens.
  const tapBadge = () => {
    if (phaseRef.current === 'speaking') props.current.stopSpeaking();
    else if (phaseRef.current === 'listening' || phaseRef.current === 'hearing') stopRecording(true);
  };

  const decide = async (action: AssistantActionView, decision: 'confirm' | 'cancel') => {
    stopRecording(false);
    props.current.stopSpeaking();
    setPhase('thinking');
    const message = await props.current.onDecide(action, decision);
    if (!active.current) return;
    if (message?.text) {
      setPhase('speaking');
      await props.current.speak(message.text);
      await pause(AFTER_SPEAKING_MS);
    }
    listenRef.current();
  };

  // The page behind does not scroll while the call covers the screen.
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  const listening = phase === 'listening' || phase === 'hearing';
  const badgeLabel = phase === 'speaking' ? 'Stop speaking' : listening ? 'Done speaking' : PHASE_TEXT[phase];
  const recent = messages.slice(-8);

  return (
    <div role="dialog" aria-modal="true" aria-label="Voice conversation" className="fixed inset-0 z-[60] flex flex-col items-center overflow-y-auto bg-gradient-to-b from-slate-900 via-slate-950 to-black px-4 pb-6 text-white">
      {/* Top bar: what this is, and the language for replies and voice. */}
      <div className="flex w-full max-w-xl shrink-0 items-center justify-between gap-3 py-3">
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Icon name="assistant" className="h-5 w-5 text-sky-300" /> AI Assistant · Voice call
        </span>
        <label htmlFor="voice-call-language" className="sr-only">
          Language for replies and voice
        </label>
        <select
          id="voice-call-language"
          value={language}
          onChange={(event) => onLanguageChange(event.target.value as AssistantLanguage)}
          className="h-9 rounded-full border border-white/20 bg-white/10 px-3 text-sm text-white outline-none focus-visible:ring-4 focus-visible:ring-sky-400/50 [&>option]:text-slate-900"
        >
          {ASSISTANT_LANGUAGES.map((l) => (
            <option key={l} value={l}>
              {l === 'auto' ? 'Auto language' : ASSISTANT_LANGUAGE_LABELS[l]}
            </option>
          ))}
        </select>
      </div>

      <button
        type="button"
        onClick={tapBadge}
        disabled={!listening && phase !== 'speaking'}
        aria-label={badgeLabel}
        className="relative mt-6 flex h-36 w-36 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-4 focus-visible:ring-sky-400/60 sm:mt-10 sm:h-40 sm:w-40"
      >
        <div ref={ring} className={`absolute inset-0 rounded-full border-2 transition-colors duration-300 ${phase === 'muted' ? 'border-slate-600' : phase === 'speaking' ? 'border-sky-300 shadow-[0_0_60px_rgba(56,189,248,0.45)]' : 'border-sky-400/70 shadow-[0_0_44px_rgba(56,189,248,0.3)]'}`} />
        <div className="absolute inset-3 rounded-full border border-white/10 bg-slate-950" />
        <span className="relative flex flex-col items-center gap-2">
          <Icon name="assistant" className="h-11 w-11 text-sky-300" />
          <span className="flex h-6 items-end gap-1" aria-hidden="true">
            {Array.from({ length: BARS }, (_, i) => (
              <span
                key={i}
                ref={(element) => {
                  bars.current[i] = element;
                }}
                className={`h-6 w-1.5 origin-bottom rounded-full ${phase === 'muted' ? 'bg-slate-500' : 'bg-sky-300'}`}
                style={{ transform: 'scaleY(0.15)' }}
              />
            ))}
          </span>
        </span>
      </button>

      <p className="m-0 mt-5 text-lg font-semibold" role="status" aria-live="polite">
        {PHASE_TEXT[phase]}
      </p>
      <p className="m-0 mt-1 max-w-sm text-center text-sm text-slate-400">
        {phase === 'unavailable'
          ? 'Allow the microphone, or use a browser that supports voice (Chrome, Edge or Safari).'
          : phase === 'speaking'
            ? 'Tap the circle to interrupt.'
            : listening
              ? 'Ask about rooms, bookings, check-ins, bills or occupancy — in Malayalam or English. Tap the circle when you finish.'
              : 'Talk in Malayalam, English or Manglish.'}
      </p>

      <div ref={transcript} className="mt-6 flex max-h-[45vh] w-full max-w-xl flex-col gap-2 overflow-y-auto rounded-2xl border border-white/10 bg-white/[0.04] p-3 sm:p-4" aria-label="Conversation" aria-live="polite">
        {recent.length === 0 ? (
          <p className="m-0 py-6 text-center text-sm text-slate-400">ഹലോ! എന്താണ് അറിയേണ്ടത്? — Hello, how can I help?</p>
        ) : (
          recent.map((m) => (
            <div key={m.id} className={`flex flex-col gap-2 ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
              <p className={`m-0 max-w-[85%] whitespace-pre-line rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${m.role === 'user' ? 'rounded-br-md bg-sky-500 text-white' : 'rounded-bl-md bg-white/10 text-slate-100'}`} data-testid={`voice-call-${m.role}`}>
                {m.text.replace(/\*\*/g, '')}
              </p>
              {m.action && <div className="w-full max-w-md text-slate-900 dark:text-slate-100"><ActionCard action={m.action} onDecide={decide} /></div>}
            </div>
          ))
        )}
      </div>

      <div className="mt-6 flex shrink-0 items-center gap-4">
        <button
          ref={muteButton}
          type="button"
          onClick={toggleMute}
          aria-pressed={muted}
          disabled={phase === 'unavailable'}
          className={`flex h-11 items-center gap-2 rounded-full border px-5 text-sm font-semibold outline-none focus-visible:ring-4 focus-visible:ring-sky-400/50 disabled:opacity-50 ${muted ? 'border-amber-300/60 bg-amber-300/15 text-amber-200' : 'border-white/20 bg-white/10 text-white hover:bg-white/15'}`}
        >
          <Icon name={muted ? 'volumeOff' : 'mic'} className="h-4 w-4" /> {muted ? 'Unmute' : 'Mute'}
        </button>
        <button type="button" onClick={end} className="flex h-11 items-center gap-2 rounded-full bg-red-600 px-6 text-sm font-semibold text-white outline-none hover:bg-red-500 focus-visible:ring-4 focus-visible:ring-red-400/50">
          <Icon name="stop" className="h-4 w-4" /> End
        </button>
      </div>
    </div>
  );
}
