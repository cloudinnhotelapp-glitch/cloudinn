// The hotel's Archived list (/archived, owner request 2026-11-27; no longer linked from Settings at the owner's request):
// archived employees (Admins and Managers), deleted advertisements (Admins), and deleted reservations of the active location (Admins). Only Admins delete
// them permanently.
'use client';

import { BUSINESS_ARCHIVED_KINDS, type ArchivedKind, type Permission } from '@hms/shared';
import { EmptyState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { ArchivedListView } from './archived-list-view';

// What a user must hold to see each kind (the API checks the same).
export const BUSINESS_ARCHIVE_PERMISSIONS: Record<(typeof BUSINESS_ARCHIVED_KINDS)[number], Permission> = {
  EMPLOYEE: 'staff.manage',
  ADVERTISEMENT: 'ads.delete',
  RESERVATION: 'reservations.delete',
  PAYOUT: 'payouts.manage',
  GUEST: 'guests.delete',
};

// The kinds the signed-in user may see.
export function useArchivedKinds(): ArchivedKind[] {
  const { can } = useBusinessSession();
  return BUSINESS_ARCHIVED_KINDS.filter((kind) => can(BUSINESS_ARCHIVE_PERMISSIONS[kind]));
}

// Renders the list, or a plain message for users without access.
export function BusinessArchivedView() {
  const { info, can } = useBusinessSession();
  const kinds = useArchivedKinds();
  if (!info) return <LoadingState />;
  if (kinds.length === 0) return <EmptyState message="You do not have access to archived records." />;
  return (
    <div className="flex flex-col gap-5">
      <h1 className="ui-page-title">Archived</h1>
      <ArchivedListView apiBase="/archived" kinds={kinds} canPurge={can('archive.purge')} />
    </div>
  );
}
