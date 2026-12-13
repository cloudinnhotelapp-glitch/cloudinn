// AI Assistant settings in the Super Admin console (/super-admin/ai-assistant, owner request 2026-12-12: "add option to
// set apikey in super admin"). The Super Admin pastes the Google Gemini API key (owner request 2026-12-12: "use Google
// Gemini API instead of other api"; saved encrypted on the server, afterwards only "AIza…abcd" is shown), can test it with
// Gemini before saving, remove it, and choose the chat model, voice input, spoken
// replies, and the voice. A key saved here is used instead of the server's GEMINI_API_KEY; changes apply within seconds.
// "Show full key" (owner request 2026-12-13 "view full key display here") shows the saved key after the Super Admin
// re-enters their password; it hides again after a minute, and every showing is audited on the server.
'use client';

import { ASSISTANT_CHAT_MODELS, ASSISTANT_TTS_VOICES, type AssistantKeyReveal, type AssistantKeyTestResult, type AssistantSettingsView as Settings } from '@hms/shared';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { PasswordInput } from '@/components/ui/password-input';
import { Alert, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { Panel } from '@/components/ui/summary-card';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';

const SOURCE_TEXT: Record<Settings['keySource'], string> = {
  console: 'Key saved here',
  server: 'Key from the server settings (GEMINI_API_KEY)',
  none: 'No key yet',
};

export function AssistantSettingsView() {
  const settings = useApiQuery<Settings>('/super-admin/ai-assistant/settings');
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="ui-page-title">AI Assistant</h1>
        {settings.data && <StatusBadge status={settings.data.configured ? 'ACTIVE' : 'INACTIVE'} label={settings.data.configured ? 'On' : 'Not set up'} />}
      </div>
      {settings.error ? <ErrorState error={settings.error} onRetry={settings.reload} /> : !settings.data ? <LoadingState /> : <SettingsForm key={settings.data.updatedAt ?? 'new'} settings={settings.data} onSaved={settings.reload} />}
    </section>
  );
}

function SettingsForm({ settings, onSaved }: { settings: Settings; onSaved: () => void }) {
  const notify = useNotify();
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState(settings.model);
  const [voiceInput, setVoiceInput] = useState(settings.voiceInput);
  const [spokenReplies, setSpokenReplies] = useState(settings.spokenReplies);
  const [voice, setVoice] = useState(settings.voice);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [test, setTest] = useState<AssistantKeyTestResult | null>(null);
  // Showing the full saved key: the password dialog, and the key while it is shown.
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState('');
  const [fullKey, setFullKey] = useState<string | null>(null);

  // The shown key hides again by itself after a minute.
  useEffect(() => {
    if (!fullKey) return;
    const timer = window.setTimeout(() => setFullKey(null), 60_000);
    return () => window.clearTimeout(timer);
  }, [fullKey]);

  async function reveal() {
    const result = await apiRequest<AssistantKeyReveal>('POST', '/super-admin/ai-assistant/settings/reveal-key', { body: { password } });
    setPassword('');
    setFullKey(result.apiKey);
  }

  async function copyKey() {
    if (!fullKey) return;
    try {
      await navigator.clipboard.writeText(fullKey);
      notify('Key copied.', 'success');
    } catch {
      notify('Could not copy. Select the key and copy it.', 'error');
    }
  }
  const models: string[] = (ASSISTANT_CHAT_MODELS as readonly string[]).includes(model) ? [...ASSISTANT_CHAT_MODELS] : [model, ...ASSISTANT_CHAT_MODELS];
  const voices: string[] = (ASSISTANT_TTS_VOICES as readonly string[]).includes(voice) ? [...ASSISTANT_TTS_VOICES] : [voice, ...ASSISTANT_TTS_VOICES];

  async function save(removeKey = false) {
    if (removeKey) setRemoving(true);
    else setSaving(true);
    setErrors([]);
    try {
      await apiRequest('PUT', '/super-admin/ai-assistant/settings', { body: { apiKey: removeKey ? '' : apiKey.trim(), removeKey, model, voiceInput, spokenReplies, voice } });
      notify(removeKey ? 'The saved key was removed.' : 'AI Assistant settings saved.', 'success');
      setApiKey('');
      setTest(null);
      onSaved();
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setSaving(false);
      setRemoving(false);
    }
  }

  async function runTest() {
    setTesting(true);
    setErrors([]);
    setTest(null);
    try {
      setTest(await apiRequest<AssistantKeyTestResult>('POST', '/super-admin/ai-assistant/settings/test', { body: { apiKey: apiKey.trim() } }));
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setTesting(false);
    }
  }

  return (
    <>
    <form
      className="flex flex-col gap-4"
      aria-label="AI Assistant settings"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <FormErrors messages={errors} />
      {settings.keyUnreadable && (
        <Alert tone="warning" title="The saved key cannot be read">
          The server&apos;s secret changed since the key was saved. Paste the key again and save.
        </Alert>
      )}

      <Panel title="Google Gemini API Key" icon="key">
        <dl className="m-0 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
          <dt className="text-slate-500 dark:text-slate-400">Key in use</dt>
          <dd className="m-0 font-medium text-slate-900 dark:text-white" data-testid="assistant-key-status">
            {fullKey ? (
              <span className="font-mono break-all" data-testid="assistant-full-key">
                {fullKey}
              </span>
            ) : settings.keyHint ? (
              <span className="font-mono">{settings.keyHint}</span>
            ) : (
              '—'
            )}{' '}
            <span className="font-normal text-slate-500">({SOURCE_TEXT[settings.keySource]})</span>
            {settings.keySource === 'console' && (
              <span className="mt-1 flex flex-wrap gap-2">
                {fullKey ? (
                  <>
                    <Button variant="secondary" size="sm" onClick={() => void copyKey()}>
                      <Icon name="copy" className="mr-1.5 h-4 w-4" /> Copy key
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setFullKey(null)}>
                      <Icon name="eyeOff" className="mr-1.5 h-4 w-4" /> Hide key
                    </Button>
                  </>
                ) : (
                  <Button variant="secondary" size="sm" onClick={() => setAsking(true)}>
                    <Icon name="eye" className="mr-1.5 h-4 w-4" /> Show full key
                  </Button>
                )}
              </span>
            )}
          </dd>
          {settings.updatedAt && (
            <>
              <dt className="text-slate-500 dark:text-slate-400">Last saved</dt>
              <dd className="m-0 text-slate-700 dark:text-slate-200">
                {formatDateTime(settings.updatedAt)}
                {settings.updatedBy ? ` by ${settings.updatedBy}` : ''}
              </dd>
            </>
          )}
        </dl>
        <Field id="assistant-api-key" label={settings.keySource === 'console' ? 'New API key (leave empty to keep the saved key)' : 'API key'} hint="Create one at aistudio.google.com/apikey (it starts with AIza or AQ.). It is saved encrypted; Show full key displays it after your password.">
          <PasswordInput id="assistant-api-key" className={inputClass} value={apiKey} onChange={(event) => setApiKey(event.target.value)} autoComplete="off" spellCheck={false} placeholder="AIza..." />
        </Field>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" busy={testing} disabled={testing || (!apiKey.trim() && !settings.configured)} onClick={() => void runTest()}>
            <Icon name="sync" className="mr-1.5 h-4 w-4" /> {apiKey.trim() ? 'Test this key' : 'Test the key in use'}
          </Button>
          {settings.keySource === 'console' && (
            <Button variant="softDanger" busy={removing} disabled={removing || saving} onClick={() => void save(true)}>
              <Icon name="trash" className="mr-1.5 h-4 w-4" /> Remove saved key
            </Button>
          )}
          {test && (
            <p role="status" className={`m-0 flex items-center gap-1 text-sm ${test.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-600 dark:text-red-400'}`}>
              <Icon name={test.ok ? 'checkCircle' : 'error'} className="h-4 w-4" /> {test.message}
            </p>
          )}
        </div>
      </Panel>

      <Panel title="Model and Voice" icon="assistant">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="assistant-model" label="Chat model" hint="gemini-3.5-flash-lite is the fastest and lowest-cost; gemini-3.6-flash and gemini-3.8-flash give stronger answers but cost more." required>
            <select id="assistant-model" className={inputClass} value={model} onChange={(event) => setModel(event.target.value)}>
              {models.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </Field>
          <Field id="assistant-voice" label="Voice for spoken replies" required>
            <select id="assistant-voice" className={inputClass} value={voice} onChange={(event) => setVoice(event.target.value)} disabled={!spokenReplies}>
              {voices.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-1 h-4 w-4" checked={voiceInput} onChange={(event) => setVoiceInput(event.target.checked)} />
          <span>
            <span className="block font-semibold text-slate-900 dark:text-white">Voice input (speech to text)</span>
            <span className="block text-slate-500">Hotel users can speak in Malayalam or English. When off, browsers that support it use their own speech recognition.</span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-1 h-4 w-4" checked={spokenReplies} onChange={(event) => setSpokenReplies(event.target.checked)} />
          <span>
            <span className="block font-semibold text-slate-900 dark:text-white">Spoken replies (text to speech)</span>
            <span className="block text-slate-500">Replies are read aloud with natural Malayalam. When off, the browser&apos;s own voice is used.</span>
          </span>
        </label>
      </Panel>

      <p className="m-0 text-xs text-slate-500 dark:text-slate-400">Google charges the key&apos;s Google Cloud project for use beyond the free tier (Google AI Studio → Billing). A business sees the assistant when its “AI Assistant” feature is on.</p>
      <div>
        <Button type="submit" busy={saving} disabled={saving || removing}>
          Save settings
        </Button>
      </div>
    </form>
    {/* Outside the form, so Enter in the password box does not save the settings. */}
    <ConfirmDialog
      open={asking}
      title="Show the full API key?"
      description="Enter your password to see the saved Gemini key. It hides again after a minute, and the showing is recorded in the audit log."
      confirmLabel="Show key"
      icon="key"
      confirmDisabled={!password}
      onConfirm={reveal}
      onClose={() => {
        setAsking(false);
        setPassword('');
      }}
    >
      <Field id="assistant-reveal-password" label="Your password">
        <PasswordInput id="assistant-reveal-password" className={inputClass} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" />
      </Field>
    </ConfirmDialog>
    </>
  );
}
