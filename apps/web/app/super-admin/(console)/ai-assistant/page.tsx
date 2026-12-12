// AI Assistant settings page of the Super Admin console (/super-admin/ai-assistant, owner request 2026-12-12): the Gemini
// API key, chat model, and voice settings.
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui/states';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { AssistantSettingsView } from '@/features/super-admin/ai-assistant/assistant-settings-view';

// The page body sits inside Suspense, because it reads request-time data.
export default function AssistantSettingsPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InteractiveAfterHydration>
        <AssistantSettingsView />
      </InteractiveAfterHydration>
    </Suspense>
  );
}
