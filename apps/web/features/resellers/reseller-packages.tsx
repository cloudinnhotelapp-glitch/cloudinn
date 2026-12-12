// Reseller packages (owner request 2026-12-11): the units a reseller bought, and using one for a location. Shared by the
// Super Admin console and the reseller portal.
'use client';

import { useState, type ReactNode } from 'react';
import { SUBSCRIPTION_PLAN_LABELS, type AllocatableLocation, type ResellerPackagePurchaseView } from '@hms/shared';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass } from '@/components/ui/fields';
import { useNotify } from '@/components/ui/notifications';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest } from '@/lib/api-client';
import { formatDay } from '@/features/reservations/reservation-format';
import { money } from './reseller-format';

/** Assigned packages with their units and the locations each unit activated. */
export function PurchaseTable({ rows, showReseller = false, action }: { rows: ResellerPackagePurchaseView[]; showReseller?: boolean; action?: (row: ResellerPackagePurchaseView) => ReactNode }) {
  return (
    <div className="ui-table-wrap">
      <table className="ui-table">
        <thead>
          <tr>
            <th>Package</th>
            {showReseller && <th>Reseller</th>}
            <th className="text-right">Units used / total</th>
            <th>Duration</th>
            <th>Use by</th>
            <th>Status</th>
            {action && <th className="text-right">Action</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td className="font-medium">
                {row.package.name}
                <p className="m-0 text-xs text-slate-400">
                  {money(row.currency, row.price)} · {formatDay(row.purchaseDate)}
                  {row.commissionEnabled ? ' · Commission on' : ''}
                </p>
                {row.allocations.length > 0 && (
                  <details className="mt-1 text-xs">
                    <summary className="cursor-pointer text-brand-600">Allocated locations ({row.allocations.length})</summary>
                    <ul className="m-0 mt-1 list-none p-0">
                      {row.allocations.map((a) => (
                        <li key={a.id}>
                          {a.business.name} · {a.location.name} ({formatDay(a.startDate)} – {formatDay(a.endDate)})
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </td>
              {showReseller && <td>{row.reseller.name}</td>}
              <td className="text-right tabular-nums">
                {row.allocatedUnits} / {row.units}
                <p className="m-0 text-xs text-slate-400">{row.remainingUnits} left</p>
              </td>
              <td>{SUBSCRIPTION_PLAN_LABELS[row.plan]}</td>
              <td>{formatDay(row.expiresOn)}</td>
              <td>
                <StatusBadge status={row.status === 'CANCELLED' ? 'CANCELLED' : row.usable ? 'ACTIVE' : 'EXPIRED'} label={row.status === 'CANCELLED' ? 'Cancelled' : row.usable ? 'Active' : 'Expired'} />
                {row.cancelReason && <p className="m-0 mt-1 text-xs text-slate-500">{row.cancelReason}</p>}
              </td>
              {action && <td className="text-right">{action(row)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Uses one unit of a package for a location of one of the reseller's businesses (Super Admin or the reseller). */
export function AllocateUnitDialog({ purchase, locationsPath, allocatePath, onClose, onDone }: { purchase: ResellerPackagePurchaseView | null; locationsPath: string | null; allocatePath: string; onClose: () => void; onDone: () => void }) {
  const notify = useNotify();
  const locations = useApiQuery<AllocatableLocation[]>(locationsPath);
  const [locationId, setLocationId] = useState('');
  return (
    <ConfirmDialog
      open={purchase !== null}
      title="Allocate a unit"
      description={purchase ? `${purchase.package.name}: ${purchase.remainingUnits} of ${purchase.units} units left. The location is activated for ${SUBSCRIPTION_PLAN_LABELS[purchase.plan].toLowerCase()} from today.` : undefined}
      confirmLabel="Allocate"
      size="lg"
      confirmDisabled={!locationId}
      onClose={() => {
        setLocationId('');
        onClose();
      }}
      onConfirm={async () => {
        if (!purchase) return;
        await apiRequest('POST', allocatePath, { body: { purchaseId: purchase.id, locationId } });
        notify('Unit allocated; the location is active.');
        setLocationId('');
        onDone();
      }}
    >
      {locations.error ? (
        <ErrorState error={locations.error} onRetry={locations.reload} />
      ) : !locations.data ? (
        <LoadingState />
      ) : locations.data.length === 0 ? (
        <EmptyState message="No location is waiting for a subscription." icon="mapPin" />
      ) : (
        <Field id="allocate-location" label="Location" required>
          <select id="allocate-location" className={inputClass} value={locationId} onChange={(e) => setLocationId(e.target.value)}>
            <option value="">Choose a location</option>
            {locations.data.map((l) => (
              <option key={l.locationId} value={l.locationId}>
                {l.businessName} · {l.locationName}
                {l.pendingSubscriptionId ? ' (payment pending)' : ''}
              </option>
            ))}
          </select>
        </Field>
      )}
    </ConfirmDialog>
  );
}
