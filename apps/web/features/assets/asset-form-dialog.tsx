// "Add asset" / "Edit asset" popup of the Assets page (owner request 2026-11-30): what the item is, where it is, the
// purchase and the shop / vendor, and its warranty or guarantee. The warranty end date can be typed, or worked out from
// the purchase date and a period in months. Warranty / guarantee cards, invoices, and photos can be scanned or uploaded in
// the same form (owner request 2026-11-30 "along with warranty/guarantee document scans and upload"): they are listed and
// uploaded right after the asset is saved. The server checks everything again.
'use client';

import { useEffect, useId, useState } from 'react';
import {
  ASSET_CATEGORIES,
  ASSET_CATEGORY_LABELS,
  ASSET_COVERAGE_LABELS,
  ASSET_COVERAGE_TYPES,
  ASSET_DOCUMENT_KIND_LABELS,
  ASSET_DOCUMENT_MAX_PER_ASSET,
  ASSET_STATUS_LABELS,
  ASSET_STATUSES,
  coverageEndFromMonths,
  type AssetCategory,
  type AssetCoverageType,
  type AssetDocumentKind,
  type AssetDocumentView,
  type AssetRoomOption,
  type AssetStatus,
  type AssetView,
} from '@hms/shared';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass, RequiredFields } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { formatBytes } from '@/features/guests/guest-documents-panel';
import { apiRequest, apiUpload, errorMessages, FormValidationError } from '@/lib/api-client';
import { DocumentPicker } from './asset-documents-dialog';
import { PhoneInput } from '@/components/ui/phone-input';

// A document waiting to be uploaded when the asset is saved.
interface PendingDocument {
  key: number;
  kind: AssetDocumentKind;
  file: File;
}

// What happened to the documents added in the form.
export interface DocumentUploadResult {
  uploaded: number;
  /** "Warranty card (card.pdf): The file is larger than 5 MB." */
  failed: string[];
}

// The form's values (all text, as typed).
interface FormValues {
  name: string;
  category: AssetCategory | '';
  brand: string;
  model: string;
  serialNumber: string;
  assetTag: string;
  roomId: string;
  placement: string;
  quantity: string;
  status: AssetStatus;
  vendorName: string;
  vendorPhone: string;
  vendorAddress: string;
  invoiceNumber: string;
  purchaseDate: string;
  purchasePrice: string;
  coverageType: AssetCoverageType | '';
  coverageEndsOn: string;
  serviceContact: string;
  notes: string;
}

const EMPTY: FormValues = {
  name: '',
  category: '',
  brand: '',
  model: '',
  serialNumber: '',
  assetTag: '',
  roomId: '',
  placement: '',
  quantity: '1',
  status: 'IN_USE',
  vendorName: '',
  vendorPhone: '',
  vendorAddress: '',
  invoiceNumber: '',
  purchaseDate: '',
  purchasePrice: '',
  coverageType: '',
  coverageEndsOn: '',
  serviceContact: '',
  notes: '',
};

// The form values of a saved asset.
function fromAsset(asset: AssetView): FormValues {
  return {
    name: asset.name,
    category: asset.category,
    brand: asset.brand ?? '',
    model: asset.model ?? '',
    serialNumber: asset.serialNumber ?? '',
    assetTag: asset.assetTag ?? '',
    roomId: asset.room?.id ?? '',
    placement: asset.placement ?? '',
    quantity: String(asset.quantity),
    status: asset.status,
    vendorName: asset.vendorName ?? '',
    vendorPhone: asset.vendorPhone ?? '',
    vendorAddress: asset.vendorAddress ?? '',
    invoiceNumber: asset.invoiceNumber ?? '',
    purchaseDate: asset.purchaseDate ?? '',
    purchasePrice: asset.purchasePrice ?? '',
    coverageType: asset.coverageType ?? '',
    coverageEndsOn: asset.coverageEndsOn ?? '',
    serviceContact: asset.serviceContact ?? '',
    notes: asset.notes ?? '',
  };
}

// Problems the browser can see before sending (the server checks again).
function problems(v: FormValues): string[] {
  const list: string[] = [];
  if (v.name.trim().length < 2) list.push('Enter the item name (2 to 120 characters).');
  if (!v.category) list.push('Choose the kind of item.');
  // Shop details are required (owner request 2026-12-01).
  if (v.vendorName.trim().length < 2) list.push('Enter the shop / vendor name.');
  if (!v.vendorPhone.trim()) list.push('Enter the shop / vendor phone number.');
  if (v.vendorAddress.trim().length < 2) list.push('Enter the shop / vendor address.');
  if (!/^\d{1,5}$/.test(v.quantity.trim()) || Number(v.quantity) < 1 || Number(v.quantity) > 10000) list.push('Quantity: enter a whole number from 1 to 10000.');
  if (v.purchasePrice.trim() && !/^\d{1,10}(\.\d{1,2})?$/.test(v.purchasePrice.trim().replace(/,/g, ''))) list.push('Purchase price: enter an amount with up to 2 decimals, for example 32500.00.');
  if (v.coverageEndsOn && !v.coverageType) list.push('Choose Warranty or Guarantee for the end date.');
  if (v.coverageType && !v.coverageEndsOn) list.push('Enter the date the warranty / guarantee ends.');
  return list;
}

// A section heading inside the form.
function Section({ title }: { title: string }) {
  return <h3 className="m-0 mt-1 border-b border-slate-100 pb-1 text-sm font-bold text-slate-700 dark:border-slate-800 dark:text-slate-200">{title}</h3>;
}

// The popup; `asset` is null to add a new one.
export function AssetFormDialog({
  open,
  asset,
  rooms,
  onClose,
  onSaved,
}: {
  open: boolean;
  asset: AssetView | null;
  rooms: AssetRoomOption[];
  onClose: () => void;
  onSaved: (asset: AssetView, created: boolean, documents: DocumentUploadResult) => void;
}) {
  const uid = useId();
  const [v, setV] = useState<FormValues>(EMPTY);
  const [months, setMonths] = useState('');
  const [pending, setPending] = useState<PendingDocument[]>([]);
  // Starts the document picker afresh each time the popup opens.
  const [round, setRound] = useState(0);
  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => setV((old) => ({ ...old, [key]: value }));

  // Fills the form each time the popup opens.
  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fills the form when the popup is opened
    setV(asset ? fromAsset(asset) : EMPTY);
    setMonths('');
    setPending([]);
    setRound((value) => value + 1);
  }, [open, asset]);

  // Works out the end date from the purchase date and the period.
  function applyMonths(value: string) {
    setMonths(value);
    const count = Number(value);
    if (v.purchaseDate && Number.isInteger(count) && count > 0 && count <= 240) {
      setV((old) => ({ ...old, coverageEndsOn: coverageEndFromMonths(old.purchaseDate, count), coverageType: old.coverageType || 'WARRANTY' }));
    }
  }

  // Sends the form.
  async function save() {
    const found = problems(v);
    if (found.length > 0) throw new FormValidationError(found);
    const body = {
      ...v,
      quantity: Number(v.quantity),
      purchasePrice: v.purchasePrice.trim().replace(/,/g, '') || null,
      roomId: v.roomId || null,
      coverageType: v.coverageType || null,
      coverageEndsOn: v.coverageEndsOn || null,
      purchaseDate: v.purchaseDate || null,
    };
    const saved = asset ? await apiRequest<AssetView>('PUT', `/assets/${asset.id}`, { body }) : await apiRequest<AssetView>('POST', '/assets', { body });
    // Then the documents added in the form, one after another. The asset is already saved, so a refused file is reported
    // (and can be added again under Documents) instead of keeping the form open.
    const result: DocumentUploadResult = { uploaded: 0, failed: [] };
    for (const doc of pending) {
      const form = new FormData();
      form.append('kind', doc.kind);
      form.append('file', doc.file);
      try {
        await apiUpload<AssetDocumentView>(`/assets/${saved.id}/documents`, form);
        result.uploaded += 1;
      } catch (error) {
        result.failed.push(`${ASSET_DOCUMENT_KIND_LABELS[doc.kind]} (${doc.file.name}): ${errorMessages(error).join(' ')}`);
      }
    }
    onSaved({ ...saved, documentCount: saved.documentCount + result.uploaded }, asset === null, result);
  }

  const id = (name: string) => `${uid}-${name}`;
  const text = (name: keyof FormValues, label: string, options: { max: number; placeholder?: string; required?: boolean; hint?: string; type?: string } = { max: 120 }) => (
    <Field id={id(name)} label={label} required={options.required} hint={options.hint}>
      {options.type === 'tel' ? (
        <PhoneInput id={id(name)} maxLength={options.max} value={v[name] as string} onChange={(value) => set(name, value as never)} />
      ) : (
        <input
          id={id(name)}
          type={options.type ?? 'text'}
          className={inputClass}
          maxLength={options.max}
          placeholder={options.placeholder}
          value={v[name] as string}
          onChange={(e) => set(name, e.target.value as never)}
        />
      )}
    </Field>
  );

  return (
    <ConfirmDialog open={open} size="xl" title={asset ? `Edit ${asset.name}` : 'Add asset'} confirmLabel={asset ? 'Save changes' : 'Add asset'} onClose={onClose} onConfirm={save}>
      {/* Every required field first, in one box (owner requests 2026-12-01 and 2026-12-13 "required fields at top of the form
          and make it one box"): Item name, Kind of item, and Quantity on the first row, then the shop / vendor name, phone,
          and address. The optional purchase details follow. */}
      <RequiredFields className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,0.8fr)]" data-testid="asset-required">
          {text('name', 'Item name', { max: 120, placeholder: 'Split AC 1.5 ton', required: true })}
          <Field id={id('category')} label="Kind of item" required>
            <select id={id('category')} className={inputClass} value={v.category} onChange={(e) => set('category', e.target.value as AssetCategory)}>
              <option value="">Choose</option>
              {ASSET_CATEGORIES.map((value) => (
                <option key={value} value={value}>
                  {ASSET_CATEGORY_LABELS[value]}
                </option>
              ))}
            </select>
          </Field>
          {text('quantity', 'Quantity', { max: 5, type: 'number', required: true })}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {text('vendorName', 'Shop / vendor name', { max: 120, placeholder: 'Sri Lakshmi Electronics', required: true })}
          {text('vendorPhone', 'Shop / vendor phone', { max: 20, type: 'tel', placeholder: '+91 98450 11223', required: true })}
          <div className="sm:col-span-2">{text('vendorAddress', 'Shop / vendor address', { max: 300, required: true })}</div>
        </div>
      </RequiredFields>

      <Section title="Purchase" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {text('invoiceNumber', 'Invoice / bill number', { max: 60 })}
        {text('purchaseDate', 'Purchase date', { max: 10, type: 'date' })}
        {text('purchasePrice', 'Purchase price (total)', { max: 14, placeholder: '32500.00' })}
      </div>

      {/* Documents near the top, after the item and shop details (owner requests 2026-12-01 "move to top"). */}
      <Section title="Documents" />
      {asset && asset.documentCount > 0 && (
        <p className="m-0 text-xs text-slate-500">
          This item already has {asset.documentCount} document{asset.documentCount === 1 ? '' : 's'} (view or delete them under Documents). Files added here are uploaded when you save.
        </p>
      )}
      {pending.length > 0 && (
        <ul aria-label="Documents to upload" className="m-0 flex list-none flex-col gap-2 p-0">
          {pending.map((doc) => (
            <li key={doc.key} className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700">
              <Icon name={doc.file.type === 'application/pdf' ? 'file' : 'image'} className="h-5 w-5 shrink-0 text-slate-500" />
              <span className="min-w-0 flex-1 truncate text-sm">
                <span className="font-semibold">{ASSET_DOCUMENT_KIND_LABELS[doc.kind]}</span>
                <span className="text-slate-500">
                  {' '}
                  · {doc.file.name} ({formatBytes(doc.file.size)})
                </span>
              </span>
              <button
                type="button"
                aria-label={`Remove ${doc.file.name}`}
                onClick={() => setPending((list) => list.filter((item) => item.key !== doc.key))}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Icon name="close" className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {/* Only while the popup is open, so the camera turns off when it closes. */}
      {open && (
        <DocumentPicker
          key={round}
          title="Scan or upload a document"
          actionLabel="Add document"
          full={(asset?.documentCount ?? 0) + pending.length >= ASSET_DOCUMENT_MAX_PER_ASSET}
          onSubmit={async (kind, file) => {
            setPending((list) => [...list, { key: Date.now() + list.length, kind, file }]);
          }}
        />
      )}

      <Section title="Item details" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {text('brand', 'Brand', { max: 80, placeholder: 'Voltas' })}
        {text('model', 'Model', { max: 80, placeholder: '183V CZT' })}
        {text('serialNumber', 'Serial number', { max: 80 })}
        {text('assetTag', 'Asset tag / label no.', { max: 40, placeholder: 'AC-101', hint: 'The hotel’s own number on the item.' })}
      </div>

      <Section title="Where" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id={id('room')} label="Room">
          <select id={id('room')} className={inputClass} value={v.roomId} onChange={(e) => set('roomId', e.target.value)}>
            <option value="">Not in a room</option>
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>
                Room {room.roomNumber}
              </option>
            ))}
          </select>
        </Field>
        {text('placement', 'Other place in the hotel', { max: 120, placeholder: 'Lobby, Kitchen, Reception' })}
        <Field id={id('status')} label="Condition">
          <select id={id('status')} className={inputClass} value={v.status} onChange={(e) => set('status', e.target.value as AssetStatus)}>
            {ASSET_STATUSES.map((value) => (
              <option key={value} value={value}>
                {ASSET_STATUS_LABELS[value]}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Section title="Warranty / guarantee" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id={id('coverage')} label="Warranty or guarantee">
          <select id={id('coverage')} className={inputClass} value={v.coverageType} onChange={(e) => set('coverageType', e.target.value as AssetCoverageType | '')}>
            <option value="">None</option>
            {ASSET_COVERAGE_TYPES.map((value) => (
              <option key={value} value={value}>
                {ASSET_COVERAGE_LABELS[value]}
              </option>
            ))}
          </select>
        </Field>
        <Field id={id('months')} label="Period (months)" hint={v.purchaseDate ? 'Fills the end date from the purchase date.' : 'Enter the purchase date first to fill the end date.'}>
          <input id={id('months')} type="number" min={1} max={240} className={inputClass} placeholder="12" value={months} onChange={(e) => applyMonths(e.target.value)} />
        </Field>
        {text('coverageEndsOn', 'Ends on', { max: 10, type: 'date' })}
        {text('serviceContact', 'Service centre / technician', { max: 200, placeholder: 'Voltas care 1800 425 4555' })}
      </div>

      <Field id={id('notes')} label="Notes">
        <textarea id={id('notes')} className={`${inputClass} min-h-16`} maxLength={1000} value={v.notes} onChange={(e) => set('notes', e.target.value)} />
      </Field>
    </ConfirmDialog>
  );
}
