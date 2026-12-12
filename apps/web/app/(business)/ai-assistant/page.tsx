// AI Assistant page of the hotel app (/ai-assistant, owner request 2026-12-12): chat in Malayalam, English or Manglish,
// by text or voice, with changes made only after the user confirms them.
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { AiAssistantView } from '@/features/ai-assistant/ai-assistant-view';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';

// Renders the page body inside Suspense, because it reads request-time data.
export default function AiAssistantPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <AiAssistantView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
