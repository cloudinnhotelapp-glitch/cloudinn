// Help Center → Tutorials player (owner request 2026-12-05). Plays the version recorded in the chosen language (each
// language is its own video with its own narration). Switching language, here or with the banner's switch, loads the
// other video and keeps the position, speed, and playing state; a language the tutorial does not have cannot be chosen,
// and asking for one plays the language it has, with a note. The browser's own controls give play/pause, volume,
// fullscreen, and the progress bar; the buttons below add 10-second skips, speed, and subtitles (when uploaded).
'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { TUTORIAL_LANGUAGES, TUTORIAL_LANGUAGE_LABELS, formatTutorialDuration, tutorialTitle, type TutorialLanguage, type VideoTutorialSummary } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { compactInputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { Alert } from '@/components/ui/states';
import { LanguageSwitch, useTutorialLanguage } from './tutorial-language';

// Playback speeds offered.
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;

// The video with its language switch, skip buttons, speed, and subtitles.
export function TutorialPlayer({ tutorial }: { tutorial: VideoTutorialSummary }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [preferred, setPreferred] = useTutorialLanguage();
  const versions = new Map(tutorial.languages.map((version) => [version.language, version]));
  const available = TUTORIAL_LANGUAGES.filter((code) => versions.has(code));
  const asked = (params.get('lang') ?? preferred) as TutorialLanguage;
  const initial: TutorialLanguage = versions.has(asked) ? asked : available[0]!;
  const [language, setLanguage] = useState<TutorialLanguage>(initial);
  const [notice, setNotice] = useState<string | null>(
    (TUTORIAL_LANGUAGES as readonly string[]).includes(asked) && !versions.has(asked)
      ? `This tutorial is not available in ${TUTORIAL_LANGUAGE_LABELS[asked]} yet, so it plays in ${TUTORIAL_LANGUAGE_LABELS[initial]}.`
      : null,
  );
  const [speed, setSpeed] = useState(1);
  const [subtitlesOn, setSubtitlesOn] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  // Where to continue after a language switch.
  const resume = useRef<{ time: number; playing: boolean } | null>(null);
  // The banner switch's value already handled, so only a new choice there switches the video.
  const seenPreferred = useRef(preferred);
  const version = versions.get(language)!;
  const title = tutorialTitle(tutorial, language);

  // Keeps the chosen speed on the element (also after the source changes).
  useEffect(() => {
    if (video.current) video.current.playbackRate = speed;
  }, [speed, language]);

  // Shows or hides the subtitle track.
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    for (const track of Array.from(element.textTracks)) track.mode = subtitlesOn && version.subtitleUrl ? 'showing' : 'hidden';
  }, [subtitlesOn, version.subtitleUrl, language]);

  // A new choice in the banner's language switch switches the video too.
  useEffect(() => {
    if (seenPreferred.current === preferred) return;
    seenPreferred.current = preferred;
    chooseLanguage(preferred);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs only when the banner's choice changes
  }, [preferred]);

  // Switches to another language version, keeping the position and playing state.
  function chooseLanguage(next: TutorialLanguage) {
    if (next === language) return;
    if (!versions.has(next)) {
      setNotice(`This tutorial is not available in ${TUTORIAL_LANGUAGE_LABELS[next]}. It keeps playing in ${TUTORIAL_LANGUAGE_LABELS[language]}.`);
      return;
    }
    const element = video.current;
    resume.current = element ? { time: element.currentTime, playing: !element.paused && !element.ended } : null;
    setNotice(null);
    setMediaError(false);
    setLanguage(next);
    seenPreferred.current = next;
    setPreferred(next);
    // On the tutorial's own address, the address keeps the language; on the Tutorials start page it stays as it is, so
    // the search and filters there are kept.
    const own = `/help-center/tutorials/${tutorial.id}`;
    if (pathname === own) router.replace(`${own}?lang=${next}`, { scroll: false });
  }

  // After the new version's details load: back to the same moment, same speed, and playing again if it was.
  function onLoadedMetadata() {
    const element = video.current;
    if (!element) return;
    element.playbackRate = speed;
    const at = resume.current;
    resume.current = null;
    if (!at) return;
    if (!Number.isFinite(element.duration) || at.time < element.duration) element.currentTime = at.time;
    if (at.playing) void element.play().catch(() => undefined);
  }

  // Moves the position by the given seconds, within the video.
  function skip(seconds: number) {
    const element = video.current;
    if (!element) return;
    const end = Number.isFinite(element.duration) ? element.duration : Number.MAX_SAFE_INTEGER;
    element.currentTime = Math.min(Math.max(0, element.currentTime + seconds), end);
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-black dark:border-slate-700">
        <video
          key={version.videoUrl}
          ref={video}
          data-testid="tutorial-video"
          data-language={language}
          className="aspect-video w-full bg-black"
          src={version.videoUrl}
          poster={tutorial.thumbnailUrl ?? undefined}
          controls
          playsInline
          preload="metadata"
          onLoadedMetadata={onLoadedMetadata}
          onError={() => setMediaError(true)}
          aria-label={`${title} (${TUTORIAL_LANGUAGE_LABELS[language]})`}
        >
          {version.subtitleUrl && <track kind="subtitles" src={version.subtitleUrl} srcLang={language} label={TUTORIAL_LANGUAGE_LABELS[language]} />}
        </video>
      </div>
      {mediaError && (
        <Alert tone="error" title="The video could not be played.">
          {version.source === 'URL' ? 'The video link may be unavailable. Try again later, or choose the other language.' : 'Check your connection and try again.'}
        </Alert>
      )}
      {notice && <Alert tone="info">{notice}</Alert>}

      <div className="ui-card flex flex-wrap items-center gap-3 p-3" role="group" aria-label="Playback options">
        <LanguageSwitch value={language} onChange={chooseLanguage} available={available} label="Audio language" />
        <div className="flex items-center gap-1">
          <Button variant="secondary" size="sm" onClick={() => skip(-10)} aria-label="Back 10 seconds">
            <Icon name="replay10" className="h-5 w-5" />
          </Button>
          <Button variant="secondary" size="sm" onClick={() => skip(10)} aria-label="Forward 10 seconds">
            <Icon name="forward10" className="h-5 w-5" />
          </Button>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <Icon name="speed" className="h-5 w-5" />
          <span className="sr-only sm:not-sr-only">Speed</span>
          <select aria-label="Playback speed" className={compactInputClass} value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
            {SPEEDS.map((value) => (
              <option key={value} value={value}>
                {value === 1 ? 'Normal' : `${value}×`}
              </option>
            ))}
          </select>
        </label>
        {version.subtitleUrl && (
          <Button variant={subtitlesOn ? 'primary' : 'secondary'} size="sm" aria-pressed={subtitlesOn} onClick={() => setSubtitlesOn((on) => !on)}>
            <Icon name="subtitles" className="h-5 w-5" />
            Subtitles ({TUTORIAL_LANGUAGE_LABELS[language]})
          </Button>
        )}
      </div>
      <dl className="m-0 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <div className="flex gap-2">
          <dt className="text-slate-500">Playing in</dt>
          <dd className="m-0 font-semibold" data-testid="playing-language" lang={language}>
            {TUTORIAL_LANGUAGE_LABELS[language]}
          </dd>
        </div>
        {formatTutorialDuration(version.durationSeconds) && (
          <div className="flex gap-2">
            <dt className="text-slate-500">Duration</dt>
            <dd className="m-0">{formatTutorialDuration(version.durationSeconds)}</dd>
          </div>
        )}
        <div className="flex gap-2">
          <dt className="text-slate-500">Languages</dt>
          <dd className="m-0">{available.map((code) => TUTORIAL_LANGUAGE_LABELS[code]).join(' | ')}</dd>
        </div>
      </dl>
    </div>
  );
}
