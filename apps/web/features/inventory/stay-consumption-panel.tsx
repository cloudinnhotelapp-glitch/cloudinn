// "Consumables used" panel of the checkout page (owner request 2026-11-20): the consumable items the guest actually used
// during the stay, with their quantities. Recording a use takes that quantity out of stock at once; a record made by
// mistake can be removed while the guest is in house (the quantity goes back). Checkout deducts nothing more: it only
// finalizes these records. Reusable items (towels, linen) are not listed, because a stay never takes them out of stock.
'use client';

import { useId, useState, type FormEvent } from 'react';
import { INVENTORY_MAX_QUANTITY, type StayConsumptionPanel as Panel } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { FormErrors, inputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { ErrorState } from '@/components/ui/states';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { announceInventoryChanged } from '@/lib/inventory-events';

// Renders the panel for one stay.
export function StayConsumptionPanel({ stayId }: { stayId: string }) {
  const uid = useId();
  const notify = useNotify();
  const panel = useApiQuery<Panel>(`/check-out/stays/${stayId}/consumption`);
  const [itemId, setItemId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const data = panel.data;

  // Records the chosen item and quantity.
  async function record(event: FormEvent) {
    event.preventDefault();
    const amount = Number(quantity.trim());
    const found: string[] = [];
    if (!itemId) found.push('Choose an item.');
    if (!/^\d+$/.test(quantity.trim()) || amount < 1 || amount > INVENTORY_MAX_QUANTITY) found.push(`Enter a quantity from 1 to ${INVENTORY_MAX_QUANTITY}.`);
    setProblems(found);
    if (found.length) return;
    setBusy(true);
    try {
      await apiRequest<Panel>('POST', `/check-out/stays/${stayId}/consumption`, { body: { itemId, quantity: amount } });
      const name = data?.consumables.find((c) => c.id === itemId)?.name ?? 'Item';
      notify(`${name} × ${amount} recorded.`);
      setItemId('');
      setQuantity('1');
      panel.reload();
      announceInventoryChanged();
    } catch (error) {
      setProblems(errorMessages(error));
    } finally {
      setBusy(false);
    }
  }

  // Removes a record made by mistake.
  async function remove(id: string, label: string) {
    setProblems([]);
    try {
      await apiRequest<Panel>('DELETE', `/check-out/stays/${stayId}/consumption/${id}`);
      notify(`${label} removed; the quantity is back in stock.`);
      panel.reload();
      announceInventoryChanged();
    } catch (error) {
      setProblems(errorMessages(error));
    }
  }

  // Checkout takes consumables out of stock by itself, so the section shows only when the hotel has items recorded by hand
  // (0 per adult), or something was recorded for this stay (owner request 2026-12-21).
  if (!panel.error && (!data || (data.records.length === 0 && (data.consumables.length === 0 || !data.editable)))) return null;

  return (
    <section aria-label="Consumables used" className="ui-card p-5">
      <h2 className="ui-section-title m-0 mb-4">Consumables used</h2>
      {panel.error ? <ErrorState error={panel.error} onRetry={panel.reload} /> : null}
      {data && (
        <div className="flex flex-col gap-4">
          {data.records.length === 0 ? (
            <p className="m-0 text-sm text-slate-500">Nothing recorded.</p>
          ) : (
            <ul aria-label="Recorded consumption" className="m-0 flex list-none flex-col gap-2 p-0">
              {data.records.map((r) => (
                <li key={r.id} className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700">
                  <span className="font-semibold">{r.itemName}</span>
                  <span className="tabular-nums text-slate-600 dark:text-slate-300">× {r.quantity}</span>
                  <span className="mr-auto text-xs text-slate-500">by {r.recordedBy}</span>
                  {data.editable && !r.finalized && (
                    <Button variant="ghost" size="sm" aria-label={`Remove ${r.itemName} × ${r.quantity}`} onClick={() => void remove(r.id, `${r.itemName} × ${r.quantity}`)}>
                      <Icon name="trash" className="h-[18px] w-[18px]" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {data.editable &&
            data.consumables.length > 0 && (
              <form onSubmit={record} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[2fr_1fr_auto]" aria-label="Record consumption">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`${uid}-item`} className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Item used
                  </label>
                  <select id={`${uid}-item`} className={inputClass} value={itemId} onChange={(e) => setItemId(e.target.value)}>
                    <option value="">Choose an item</option>
                    {data.consumables.map((c) => (
                      <option key={c.id} value={c.id} disabled={c.stockCount === 0}>
                        {c.name} ({c.stockCount} in stock)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`${uid}-quantity`} className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Quantity
                  </label>
                  <input id={`${uid}-quantity`} className={inputClass} inputMode="numeric" maxLength={4} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
                </div>
                <Button type="submit" variant="secondary" busy={busy}>
                  <Icon name="plus" className="h-[18px] w-[18px]" />
                  Record
                </Button>
              </form>
            )}
          <FormErrors messages={problems} />
        </div>
      )}
    </section>
  );
}
