// GRC Number Configuration (owner request 2026-12-11: "Implement configurable GRC numbering for each CloudMyHotel business"):
// the standard numbers (location code, financial year, running number) or the business's own prefix, starting number, and
// number of digits, with a preview of the next card's number. Used on the business Admin's Settings ("/grc-numbering")
// and on the Super Admin's business page ("/super-admin/businesses/:id/grc-numbering"). Issued cards never change.
'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { formatCustomGrc, GRC_LIMITS, GRC_NUMBERING_LABELS, GRC_NUMBERING_MODES, GRC_PREFIX_PATTERN, type GrcNumberingMode, type GrcNumberingSettings } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { useNotify } from '@/components/ui/notifications';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';

// The form's values (text as typed).
interface Values {
  mode: GrcNumberingMode;
  prefix: string;
  startNumber: string;
  digits: string;
}

const valuesOf = (saved: GrcNumberingSettings): Values => ({ mode: saved.mode, prefix: saved.prefix, startNumber: String(saved.startNumber), digits: String(saved.digits) });

// Same rules as the server, checked first so mistakes are explained without a round trip.
function problemsOf(values: Values): string[] {
  if (values.mode !== 'CUSTOM') return [];
  const problems: string[] = [];
  if (!GRC_PREFIX_PATTERN.test(values.prefix.trim().toUpperCase())) problems.push(`Prefix: use up to ${GRC_LIMITS.maxPrefixLength} letters, digits, or - / _ . characters.`);
  const start = Number(values.startNumber);
  if (!/^\d{1,9}$/.test(values.startNumber.trim()) || start < GRC_LIMITS.minStart) problems.push(`Starting number: enter a whole number from ${GRC_LIMITS.minStart} to ${GRC_LIMITS.maxStart}.`);
  const digits = Number(values.digits);
  if (!Number.isInteger(digits) || digits < GRC_LIMITS.minDigits || digits > GRC_LIMITS.maxDigits) problems.push(`Number of digits: enter ${GRC_LIMITS.minDigits} to ${GRC_LIMITS.maxDigits}.`);
  return problems;
}

// Renders the configuration form for the business behind `apiPath`.
export function GrcNumberingForm({ apiPath }: { apiPath: string }) {
  const notify = useNotify();
  const { data, error, loading, reload } = useApiQuery<GrcNumberingSettings>(apiPath);
  const [values, setValues] = useState<Values | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fills the form when the saved configuration arrives
    if (data) setValues(valuesOf(data));
  }, [data]);

  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || !data || !values) return <LoadingState label="Loading GRC numbering…" />;

  const set = <K extends keyof Values>(key: K, value: Values[K]) => setValues((current) => (current ? { ...current, [key]: value } : current));
  const custom = values.mode === 'CUSTOM';
  const prefix = values.prefix.trim().toUpperCase();
  const digits = Math.min(Math.max(Number(values.digits) || 1, GRC_LIMITS.minDigits), GRC_LIMITS.maxDigits);
  const start = Number(values.startNumber) || GRC_LIMITS.minStart;
  // With the saved prefix the next number is never below one already used; another prefix starts at its own number.
  const nextValue = prefix === data.prefix ? Math.max(start, data.minimumStart) : start;
  const preview = custom ? formatCustomGrc(prefix, digits, nextValue) : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!values) return;
    const problems = problemsOf(values);
    setErrors(problems);
    if (problems.length > 0) return;
    setBusy(true);
    try {
      const saved = await apiRequest<GrcNumberingSettings>('PUT', apiPath, {
        body: { mode: values.mode, prefix: custom ? prefix : data!.prefix, startNumber: custom ? Number(values.startNumber) : data!.startNumber, digits: custom ? Number(values.digits) : data!.digits },
      });
      setValues(valuesOf(saved));
      setErrors([]);
      notify(saved.mode === 'CUSTOM' ? `GRC numbering saved. Next GRC: ${saved.nextGrcNumber}.` : 'GRC numbering saved. Standard numbers are used.');
      reload();
    } catch (failure) {
      const messages = errorMessages(failure);
      setErrors(messages);
      notify(messages.join(' '), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate aria-label="GRC number configuration">
      <p className="m-0 text-sm text-slate-500">
        Each new Guest Registration Card gets the next number automatically. Changing this affects only cards issued from now on; numbers already used are never given again.
      </p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="md:col-span-2">
          <Field id="grc-mode" label="GRC Number Format" required>
            <select id="grc-mode" className={inputClass} value={values.mode} onChange={(e) => set('mode', e.target.value as GrcNumberingMode)}>
              {GRC_NUMBERING_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {GRC_NUMBERING_LABELS[mode]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {custom ? (
          <>
            <Field id="grc-prefix" label="Prefix" hint="Letters, digits, and - / _ . (up to 20). Leave empty for numbers only.">
              <input id="grc-prefix" className={`${inputClass} uppercase`} value={values.prefix} maxLength={GRC_LIMITS.maxPrefixLength} autoComplete="off" placeholder="GRC-" onChange={(e) => set('prefix', e.target.value)} />
            </Field>
            <Field id="grc-start" label="Starting Number" hint={data.minimumStart > 1 && prefix === data.prefix ? `Numbers below ${data.minimumStart} are already used with this prefix, so the next card gets ${data.minimumStart} or more.` : 'The number of the first card.'} required>
              <input id="grc-start" inputMode="numeric" className={inputClass} value={values.startNumber} maxLength={9} onChange={(e) => set('startNumber', e.target.value.replace(/\D/g, ''))} />
            </Field>
            <Field id="grc-digits" label="Number of Digits" hint="Shorter numbers get leading zeros (5 digits: 00045)." required>
              <select id="grc-digits" className={inputClass} value={values.digits} onChange={(e) => set('digits', e.target.value)}>
                {Array.from({ length: GRC_LIMITS.maxDigits }, (_, index) => index + 1).map((n) => (
                  <option key={n} value={String(n)}>
                    {n}
                  </option>
                ))}
              </select>
            </Field>
            <div className="flex flex-col justify-end">
              <p className="m-0 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm dark:border-emerald-900 dark:bg-emerald-950" data-testid="grc-preview">
                Next GRC number: <strong className="font-mono">{preview}</strong>
              </p>
            </div>
          </>
        ) : (
          <p className="m-0 text-sm text-slate-600 md:col-span-2 dark:text-slate-300" data-testid="grc-preview">
            Standard numbers: location code, financial year, and a running number for the business that starts again every April, for example <strong className="font-mono">CCBLR-2026-2027/12</strong>.
          </p>
        )}
      </div>
      <FormErrors messages={errors} />
      <div>
        <Button type="submit" busy={busy}>
          Save GRC Numbering
        </Button>
      </div>
    </form>
  );
}
