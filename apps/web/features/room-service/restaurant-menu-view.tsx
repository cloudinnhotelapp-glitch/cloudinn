// Restaurant Menu page (/restaurant-menu, owner request 2026-12-24): restaurant outlets, food categories, food items, and
// the hotel's one common room service QR code. Admins and Managers ("restaurant.manage"). Items can be marked
// temporarily unavailable without deleting them; guests then see them greyed out and cannot order them.
'use client';
/* eslint-disable @next/next/no-img-element -- menu pictures come from the API's private image routes */

import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  FOOD_TYPE_LABELS,
  FOOD_TYPES,
  type FoodCategoryView,
  type FoodImageUpload,
  type FoodItemView,
  type FoodType,
  type RestaurantMenuAdmin,
  type RestaurantOutletView,
  type RoomServiceQrView,
} from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { FormDrawer } from '@/components/ui/form-drawer';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useBusinessSession } from '@/features/business/business-session';
import { formatMoney } from '@/features/reservations/reservation-format';
import { useQrCode } from '@/features/website/qr-code';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, apiUpload, errorMessages } from '@/lib/api-client';
import { printQr, qrPdf, saveFile } from './qr-print';

type Tab = 'outlets' | 'categories' | 'items' | 'qr';
const TABS: { id: Tab; label: string; icon: 'storefront' | 'category' | 'restaurant' | 'qrCode' }[] = [
  { id: 'outlets', label: 'Outlets', icon: 'storefront' },
  { id: 'categories', label: 'Categories', icon: 'category' },
  { id: 'items', label: 'Food Items', icon: 'restaurant' },
  { id: 'qr', label: 'QR Code', icon: 'qrCode' },
];

/** The green or red square mark of veg and non-veg food. */
export function FoodTypeMark({ type }: { type: FoodType }) {
  const colour = type === 'VEG' ? 'border-emerald-600 after:bg-emerald-600' : 'border-red-600 after:bg-red-600';
  return <span role="img" aria-label={FOOD_TYPE_LABELS[type]} title={FOOD_TYPE_LABELS[type]} className={`relative inline-block h-4 w-4 shrink-0 rounded-[3px] border-2 bg-white after:absolute after:top-1/2 after:left-1/2 after:h-2 after:w-2 after:-translate-x-1/2 after:-translate-y-1/2 after:rounded-full ${colour}`} />;
}

export function RestaurantMenuView() {
  const { info, can } = useBusinessSession();
  const allowed = can('restaurant.manage');
  const menu = useApiQuery<RestaurantMenuAdmin>(allowed ? '/restaurant' : null);
  const [tab, setTab] = useState<Tab>('items');

  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="You do not have access to the restaurant menu." />;

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="ui-page-title">Restaurant Menu</h1>
      </div>
      <div role="tablist" aria-label="Restaurant menu sections" className="flex flex-wrap gap-2">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors ${tab === item.id ? 'border-brand-500 bg-brand-500 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'}`}
          >
            <Icon name={item.icon} className="h-[18px] w-[18px]" />
            {item.label}
          </button>
        ))}
      </div>
      {menu.error ? <ErrorState error={menu.error} onRetry={menu.reload} /> : null}
      {!menu.data && !menu.error ? <LoadingState /> : null}
      {menu.data && (
        <div role="tabpanel" aria-label={TABS.find((item) => item.id === tab)!.label}>
          {tab === 'outlets' && <OutletsTab menu={menu.data} reload={menu.reload} />}
          {tab === 'categories' && <CategoriesTab menu={menu.data} reload={menu.reload} />}
          {tab === 'items' && <ItemsTab menu={menu.data} reload={menu.reload} />}
          {tab === 'qr' && <QrTab menu={menu.data} reload={menu.reload} />}
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------------------------------------------------

function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="ui-list-panel">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="ui-section-title m-0 mr-auto">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Thumb({ url, label }: { url: string | null; label: string }) {
  return url ? (
    <img src={url} alt={label} className="h-11 w-11 shrink-0 rounded-lg object-cover" />
  ) : (
    <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-400 dark:bg-slate-800">
      <Icon name="image" className="h-5 w-5" />
    </span>
  );
}

function RowButtons({ name, onEdit, onDelete }: { name: string; onEdit: () => void; onDelete: () => void }) {
  return (
    <div className="flex justify-end gap-1">
      <button type="button" className="grid h-9 w-9 place-items-center rounded-full text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800" aria-label={`Edit ${name}`} onClick={onEdit}>
        <Icon name="edit" className="h-5 w-5" />
      </button>
      <button type="button" className="grid h-9 w-9 place-items-center rounded-full text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40" aria-label={`Delete ${name}`} onClick={onDelete}>
        <Icon name="trash" className="h-5 w-5" />
      </button>
    </div>
  );
}

function Toggle({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-slate-700 dark:text-slate-200">
      <input id={id} type="checkbox" className="h-5 w-5 accent-brand-500" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

// A picture field: click, drag and drop, or paste (the page-wide paste handler finds the zone).
function ImageField({ id, label, imageId, url, onChange }: { id: string; label: string; imageId: string | null; url: string | null; onChange: (imageId: string | null, url: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('image', file);
      const saved = await apiUpload<FoodImageUpload>('/restaurant/images', form);
      onChange(saved.imageId, saved.url);
    } catch (problem) {
      setError(errorMessages(problem)[0] ?? 'The picture could not be uploaded.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Field id={id} label={label} error={error ?? undefined}>
      <div data-upload-zone="" {...(imageId ? { 'data-upload-filled': '' } : {})} className="flex items-center gap-3 rounded-xl border border-dashed border-slate-300 p-3 dark:border-slate-600">
        <Thumb url={url} label={label} />
        <div className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-slate-500">
          <label htmlFor={id} className="cursor-pointer font-semibold text-brand-600">
            {busy ? 'Uploading…' : imageId ? 'Change picture' : 'Upload picture'}
          </label>
          <span>JPG or PNG. Click, drag and drop, or paste.</span>
          <input id={id} type="file" accept="image/jpeg,image/png" className="sr-only" onChange={(e) => void upload(e.target.files?.[0])} />
        </div>
        {imageId && (
          <Button variant="softDanger" size="sm" onClick={() => onChange(null, null)}>
            Remove
          </Button>
        )}
      </div>
    </Field>
  );
}

function useSaver(reload: () => void, done: () => void) {
  const notify = useNotify();
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    setErrors([]);
    try {
      await action();
      notify(message, 'success');
      reload();
      done();
    } catch (problem) {
      setErrors(errorMessages(problem));
    } finally {
      setBusy(false);
    }
  }
  return { errors, busy, run, setErrors };
}

function DeleteDialog({ target, kind, description, onClose, onDeleted }: { target: { name: string; path: string } | null; kind: string; description: string; onClose: () => void; onDeleted: () => void }) {
  const notify = useNotify();
  return (
    <ConfirmDialog
      open={target !== null}
      title={`Delete ${kind}?`}
      description={target ? `${target.name}: ${description}` : undefined}
      confirmLabel="Delete"
      tone="danger"
      onClose={onClose}
      onConfirm={async () => {
        await apiRequest('DELETE', target!.path);
        notify(`${target!.name} was deleted.`, 'success');
        onDeleted();
        onClose();
      }}
    />
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Outlets
// ---------------------------------------------------------------------------------------------------------------------

function OutletsTab({ menu, reload }: { menu: RestaurantMenuAdmin; reload: () => void }) {
  const [editing, setEditing] = useState<RestaurantOutletView | 'new' | null>(null);
  const [deleting, setDeleting] = useState<RestaurantOutletView | null>(null);
  return (
    <Panel
      title="Restaurant outlets"
      action={
        <Button onClick={() => setEditing('new')}>
          <Icon name="plus" className="h-5 w-5" />
          Add Outlet
        </Button>
      }
    >
      {menu.outlets.length === 0 ? (
        <EmptyState message="No outlets yet. Add your restaurant first, for example Main Restaurant." />
      ) : (
        <div className="ui-table-wrap">
          <table className="ui-table" aria-label="Outlets">
            <thead>
              <tr>
                <th>Name</th>
                <th>Description</th>
                <th className="text-right">Order</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {menu.outlets.map((outlet) => (
                <tr key={outlet.id}>
                  <td className="font-semibold">{outlet.name}</td>
                  <td className="text-slate-500">{outlet.description ?? '—'}</td>
                  <td className="text-right">{outlet.sortOrder}</td>
                  <td>
                    <StatusBadge status={outlet.isActive ? 'ACTIVE' : 'INACTIVE'} />
                  </td>
                  <td>
                    <RowButtons name={outlet.name} onEdit={() => setEditing(outlet)} onDelete={() => setDeleting(outlet)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <FormDrawer open={editing !== null} title={editing === 'new' ? 'Add outlet' : 'Edit outlet'} onClose={() => setEditing(null)}>
        {editing !== null && <OutletForm key={editing === 'new' ? 'new' : editing.id} outlet={editing === 'new' ? null : editing} reload={reload} done={() => setEditing(null)} />}
      </FormDrawer>
      <DeleteDialog target={deleting && { name: deleting.name, path: `/restaurant/outlets/${deleting.id}` }} kind="outlet" description="its categories and items are deleted too." onClose={() => setDeleting(null)} onDeleted={reload} />
    </Panel>
  );
}

function OutletForm({ outlet, reload, done }: { outlet: RestaurantOutletView | null; reload: () => void; done: () => void }) {
  const [name, setName] = useState(outlet?.name ?? '');
  const [description, setDescription] = useState(outlet?.description ?? '');
  const [sortOrder, setSortOrder] = useState(String(outlet?.sortOrder ?? 0));
  const [isActive, setIsActive] = useState(outlet?.isActive ?? true);
  const saver = useSaver(reload, done);
  function submit(event: FormEvent) {
    event.preventDefault();
    const body = { name, description: description || null, sortOrder: Number(sortOrder) || 0, isActive };
    void saver.run(() => (outlet ? apiRequest('PUT', `/restaurant/outlets/${outlet.id}`, { body }) : apiRequest('POST', '/restaurant/outlets', { body })), outlet ? 'Outlet saved.' : 'Outlet added.');
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <FormErrors messages={saver.errors} />
      <Field id="outlet-name" label="Outlet name" required>
        <input id="outlet-name" className={inputClass} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field id="outlet-description" label="Description">
        <textarea id="outlet-description" className={inputClass} rows={3} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <Field id="outlet-order" label="Display order">
        <input id="outlet-order" className={inputClass} inputMode="numeric" value={sortOrder} onChange={(e) => setSortOrder(e.target.value.replace(/\D/g, ''))} />
      </Field>
      <Toggle id="outlet-active" label="Active" checked={isActive} onChange={setIsActive} />
      <Button type="submit" busy={saver.busy} className="min-h-11">
        Save
      </Button>
    </form>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------------------------------------------------

function CategoriesTab({ menu, reload }: { menu: RestaurantMenuAdmin; reload: () => void }) {
  const [editing, setEditing] = useState<FoodCategoryView | 'new' | null>(null);
  const [deleting, setDeleting] = useState<FoodCategoryView | null>(null);
  const outletName = (id: string) => menu.outlets.find((outlet) => outlet.id === id)?.name ?? '—';
  return (
    <Panel
      title="Food categories"
      action={
        <Button onClick={() => setEditing('new')} disabled={menu.outlets.length === 0}>
          <Icon name="plus" className="h-5 w-5" />
          Add Category
        </Button>
      }
    >
      {menu.outlets.length === 0 && <EmptyState message="Add an outlet first." />}
      {menu.outlets.length > 0 && menu.categories.length === 0 && <EmptyState message="No categories yet, for example Breakfast, Starters, Main Course, Beverages." />}
      {menu.categories.length > 0 && (
        <div className="ui-table-wrap">
          <table className="ui-table" aria-label="Categories">
            <thead>
              <tr>
                <th>Category</th>
                <th>Outlet</th>
                <th className="text-right">Items</th>
                <th className="text-right">Order</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {menu.categories.map((category) => (
                <tr key={category.id}>
                  <td>
                    <span className="flex items-center gap-3">
                      <Thumb url={category.imageUrl} label={category.name} />
                      <span>
                        <span className="block font-semibold">{category.name}</span>
                        {category.description && <span className="block text-xs text-slate-500">{category.description}</span>}
                      </span>
                    </span>
                  </td>
                  <td>{outletName(category.outletId)}</td>
                  <td className="text-right">{menu.items.filter((item) => item.categoryId === category.id).length}</td>
                  <td className="text-right">{category.sortOrder}</td>
                  <td>
                    <StatusBadge status={category.isActive ? 'ACTIVE' : 'INACTIVE'} />
                  </td>
                  <td>
                    <RowButtons name={category.name} onEdit={() => setEditing(category)} onDelete={() => setDeleting(category)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <FormDrawer open={editing !== null} title={editing === 'new' ? 'Add category' : 'Edit category'} onClose={() => setEditing(null)}>
        {editing !== null && <CategoryForm key={editing === 'new' ? 'new' : editing.id} menu={menu} category={editing === 'new' ? null : editing} reload={reload} done={() => setEditing(null)} />}
      </FormDrawer>
      <DeleteDialog target={deleting && { name: deleting.name, path: `/restaurant/categories/${deleting.id}` }} kind="category" description="its items are deleted too. Past orders keep their details." onClose={() => setDeleting(null)} onDeleted={reload} />
    </Panel>
  );
}

function CategoryForm({ menu, category, reload, done }: { menu: RestaurantMenuAdmin; category: FoodCategoryView | null; reload: () => void; done: () => void }) {
  const [outletId, setOutletId] = useState(category?.outletId ?? menu.outlets[0]?.id ?? '');
  const [name, setName] = useState(category?.name ?? '');
  const [description, setDescription] = useState(category?.description ?? '');
  const [image, setImage] = useState<{ id: string | null; url: string | null }>({ id: category?.imageId ?? null, url: category?.imageUrl ?? null });
  const [sortOrder, setSortOrder] = useState(String(category?.sortOrder ?? 0));
  const [isActive, setIsActive] = useState(category?.isActive ?? true);
  const saver = useSaver(reload, done);
  function submit(event: FormEvent) {
    event.preventDefault();
    const body = { outletId, name, description: description || null, imageId: image.id, sortOrder: Number(sortOrder) || 0, isActive };
    void saver.run(() => (category ? apiRequest('PUT', `/restaurant/categories/${category.id}`, { body }) : apiRequest('POST', '/restaurant/categories', { body })), category ? 'Category saved.' : 'Category added.');
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <FormErrors messages={saver.errors} />
      <Field id="category-outlet" label="Outlet" required>
        <select id="category-outlet" className={inputClass} value={outletId} onChange={(e) => setOutletId(e.target.value)}>
          {menu.outlets.map((outlet) => (
            <option key={outlet.id} value={outlet.id}>
              {outlet.name}
            </option>
          ))}
        </select>
      </Field>
      <Field id="category-name" label="Category name" required>
        <input id="category-name" className={inputClass} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field id="category-description" label="Description">
        <textarea id="category-description" className={inputClass} rows={2} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <ImageField id="category-image" label="Picture" imageId={image.id} url={image.url} onChange={(id, url) => setImage({ id, url })} />
      <Field id="category-order" label="Display order">
        <input id="category-order" className={inputClass} inputMode="numeric" value={sortOrder} onChange={(e) => setSortOrder(e.target.value.replace(/\D/g, ''))} />
      </Field>
      <Toggle id="category-active" label="Active" checked={isActive} onChange={setIsActive} />
      <Button type="submit" busy={saver.busy} className="min-h-11">
        Save
      </Button>
    </form>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------------------------------------------------

function ItemsTab({ menu, reload }: { menu: RestaurantMenuAdmin; reload: () => void }) {
  const notify = useNotify();
  const [editing, setEditing] = useState<FoodItemView | 'new' | null>(null);
  const [deleting, setDeleting] = useState<FoodItemView | null>(null);
  const [categoryId, setCategoryId] = useState('');
  const [search, setSearch] = useState('');
  const categoryName = (id: string) => menu.categories.find((category) => category.id === id)?.name ?? '—';
  const rows = useMemo(
    () => menu.items.filter((item) => (!categoryId || item.categoryId === categoryId) && (!search || item.name.toLowerCase().includes(search.trim().toLowerCase()))),
    [menu.items, categoryId, search],
  );

  async function setAvailable(item: FoodItemView, isAvailable: boolean) {
    try {
      await apiRequest('PATCH', `/restaurant/items/${item.id}/availability`, { body: { isAvailable } });
      notify(isAvailable ? `${item.name} is available again.` : `${item.name} is marked unavailable.`, 'success');
      reload();
    } catch (problem) {
      notify(errorMessages(problem)[0] ?? 'Could not change the item.', 'error');
    }
  }

  return (
    <Panel
      title="Food items"
      action={
        <>
          <label htmlFor="items-category" className="sr-only">
            Category
          </label>
          <select id="items-category" className={`${inputClass} w-auto! py-2!`} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">All categories</option>
            {menu.categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          <label htmlFor="items-search" className="sr-only">
            Search items
          </label>
          <input id="items-search" className={`${inputClass} w-auto! py-2!`} placeholder="Search items" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Button onClick={() => setEditing('new')} disabled={menu.categories.length === 0}>
            <Icon name="plus" className="h-5 w-5" />
            Add Item
          </Button>
        </>
      }
    >
      {menu.categories.length === 0 && <EmptyState message="Add an outlet and a category first." />}
      {menu.categories.length > 0 && rows.length === 0 && <EmptyState message={menu.items.length ? 'No items match.' : 'No food items yet.'} />}
      {rows.length > 0 && (
        <div className="ui-table-wrap">
          <table className="ui-table" aria-label="Food items">
            <thead>
              <tr>
                <th>Item</th>
                <th>Category</th>
                <th className="text-right">Price</th>
                <th className="text-right">Tax</th>
                <th className="text-right">Prep time</th>
                <th>Availability</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.id}>
                  <td>
                    <span className="flex items-center gap-3">
                      <Thumb url={item.imageUrl} label={item.name} />
                      <span className="min-w-0">
                        <span className="flex items-center gap-2 font-semibold">
                          <FoodTypeMark type={item.foodType} />
                          {item.name}
                        </span>
                        {item.description && <span className="block max-w-xs truncate text-xs text-slate-500">{item.description}</span>}
                      </span>
                    </span>
                  </td>
                  <td>{categoryName(item.categoryId)}</td>
                  <td className="text-right font-semibold">{formatMoney(item.price, menu.currencyCode)}</td>
                  <td className="text-right">{Number(item.taxRatePercent)}%</td>
                  <td className="text-right">{item.prepMinutes ? `${item.prepMinutes} min` : '—'}</td>
                  <td>
                    <Button size="sm" variant={item.isAvailable ? 'soft' : 'softDanger'} aria-label={`${item.name}: ${item.isAvailable ? 'available, mark unavailable' : 'unavailable, mark available'}`} onClick={() => void setAvailable(item, !item.isAvailable)}>
                      {item.isAvailable ? 'Available' : 'Unavailable'}
                    </Button>
                  </td>
                  <td>
                    <StatusBadge status={item.isActive ? 'ACTIVE' : 'INACTIVE'} />
                  </td>
                  <td>
                    <RowButtons name={item.name} onEdit={() => setEditing(item)} onDelete={() => setDeleting(item)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <FormDrawer open={editing !== null} title={editing === 'new' ? 'Add food item' : 'Edit food item'} onClose={() => setEditing(null)}>
        {editing !== null && <ItemForm key={editing === 'new' ? 'new' : editing.id} menu={menu} item={editing === 'new' ? null : editing} defaultCategory={categoryId} reload={reload} done={() => setEditing(null)} />}
      </FormDrawer>
      <DeleteDialog target={deleting && { name: deleting.name, path: `/restaurant/items/${deleting.id}` }} kind="item" description="past orders keep their details. To hide it for a while, mark it unavailable instead." onClose={() => setDeleting(null)} onDeleted={reload} />
    </Panel>
  );
}

function ItemForm({ menu, item, defaultCategory, reload, done }: { menu: RestaurantMenuAdmin; item: FoodItemView | null; defaultCategory: string; reload: () => void; done: () => void }) {
  const [categoryId, setCategoryId] = useState(item?.categoryId ?? (defaultCategory || menu.categories[0]?.id || ''));
  const [name, setName] = useState(item?.name ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [image, setImage] = useState<{ id: string | null; url: string | null }>({ id: item?.imageId ?? null, url: item?.imageUrl ?? null });
  const [price, setPrice] = useState(item ? String(Number(item.price)) : '');
  const [tax, setTax] = useState(item ? String(Number(item.taxRatePercent)) : '0');
  const [foodType, setFoodType] = useState<FoodType>(item?.foodType ?? 'VEG');
  const [prep, setPrep] = useState(item?.prepMinutes ? String(item.prepMinutes) : '');
  const [isAvailable, setIsAvailable] = useState(item?.isAvailable ?? true);
  const [isActive, setIsActive] = useState(item?.isActive ?? true);
  const [allowInstructions, setAllowInstructions] = useState(item?.allowInstructions ?? true);
  const [sortOrder, setSortOrder] = useState(String(item?.sortOrder ?? 0));
  const saver = useSaver(reload, done);
  function submit(event: FormEvent) {
    event.preventDefault();
    const body = { categoryId, name, description: description || null, imageId: image.id, price, taxRatePercent: tax || '0', foodType, prepMinutes: prep ? Number(prep) : null, isAvailable, isActive, allowInstructions, sortOrder: Number(sortOrder) || 0 };
    void saver.run(() => (item ? apiRequest('PUT', `/restaurant/items/${item.id}`, { body }) : apiRequest('POST', '/restaurant/items', { body })), item ? 'Item saved.' : 'Item added.');
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <FormErrors messages={saver.errors} />
      <Field id="item-category" label="Category" required>
        <select id="item-category" className={inputClass} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          {menu.categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </Field>
      <Field id="item-name" label="Item name" required>
        <input id="item-name" className={inputClass} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field id="item-description" label="Description">
        <textarea id="item-description" className={inputClass} rows={2} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <ImageField id="item-image" label="Picture" imageId={image.id} url={image.url} onChange={(id, url) => setImage({ id, url })} />
      <div className="grid grid-cols-2 gap-3">
        <Field id="item-price" label={`Price (${menu.currencyCode})`} required>
          <input id="item-price" className={inputClass} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ''))} />
        </Field>
        <Field id="item-tax" label="Tax %">
          <input id="item-tax" className={inputClass} inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value.replace(/[^\d.]/g, ''))} />
        </Field>
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">Food type</legend>
        <div className="flex gap-3">
          {FOOD_TYPES.map((type) => (
            <label key={type} className={`flex min-h-11 flex-1 cursor-pointer items-center gap-2 rounded-xl border-2 px-3 text-sm font-semibold ${foodType === type ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/40' : 'border-slate-200 dark:border-slate-700'}`}>
              <input type="radio" name="item-food-type" className="sr-only" checked={foodType === type} onChange={() => setFoodType(type)} />
              <FoodTypeMark type={type} />
              {FOOD_TYPE_LABELS[type]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <Field id="item-prep" label="Preparation time (minutes)">
          <input id="item-prep" className={inputClass} inputMode="numeric" value={prep} onChange={(e) => setPrep(e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Field id="item-order" label="Display order">
          <input id="item-order" className={inputClass} inputMode="numeric" value={sortOrder} onChange={(e) => setSortOrder(e.target.value.replace(/\D/g, ''))} />
        </Field>
      </div>
      <Toggle id="item-available" label="Available now" checked={isAvailable} onChange={setIsAvailable} />
      <Toggle id="item-instructions" label="Guests can add special instructions" checked={allowInstructions} onChange={setAllowInstructions} />
      <Toggle id="item-active" label="Active (shown on the menu)" checked={isActive} onChange={setIsActive} />
      <Button type="submit" busy={saver.busy} className="min-h-11">
        Save
      </Button>
    </form>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// QR code
// ---------------------------------------------------------------------------------------------------------------------

function QrTab({ menu, reload }: { menu: RestaurantMenuAdmin; reload: () => void }) {
  const qr: RoomServiceQrView = menu.qr;
  const png = useQrCode(qr.url, 1024);
  const notify = useNotify();
  const [name, setName] = useState(qr.name);
  const [outletId, setOutletId] = useState(qr.outletId ?? '');
  const [isActive, setIsActive] = useState(qr.isActive);
  const saver = useSaver(reload, () => undefined);
  const fileBase = qr.hotelName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'hotel';

  function submit(event: FormEvent) {
    event.preventDefault();
    void saver.run(() => apiRequest('PUT', '/restaurant/qr', { body: { name, outletId: outletId || null, isActive } }), 'QR code saved.');
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,22rem)_1fr]">
      <section aria-label="Room service QR code" className="ui-list-panel items-center text-center">
        <p className="m-0 text-lg font-bold">{qr.name}</p>
        <p className="m-0 text-sm text-slate-500">{qr.hotelName}</p>
        {png ? <img src={png} alt={`QR code of ${qr.url}`} width={240} height={240} className="mx-auto rounded-xl border border-slate-200" data-testid="room-service-qr" /> : <LoadingState />}
        {!qr.isActive && <StatusBadge status="INACTIVE" label="Inactive: guests cannot order" />}
        <p className="m-0 text-xs break-all text-slate-500">{qr.url}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="soft" size="sm" disabled={!png} onClick={() => png && saveFile(png, `${fileBase}-room-service-qr.png`)}>
            <Icon name="download" className="h-4 w-4" />
            PNG
          </Button>
          <Button
            variant="soft"
            size="sm"
            disabled={!png}
            onClick={async () => {
              if (!png) return;
              try {
                saveFile(await qrPdf(png, qr.name, qr.hotelName, qr.url), `${fileBase}-room-service-qr.pdf`);
              } catch {
                notify('The PDF could not be made.', 'error');
              }
            }}
          >
            <Icon name="download" className="h-4 w-4" />
            PDF
          </Button>
          <Button variant="soft" size="sm" disabled={!png} onClick={() => png && printQr(png, qr.name, qr.hotelName, qr.url)}>
            <Icon name="print" className="h-4 w-4" />
            Print
          </Button>
          <Button
            variant="soft"
            size="sm"
            onClick={async () => {
              await navigator.clipboard?.writeText(qr.url).catch(() => undefined);
              notify('Link copied.', 'success');
            }}
          >
            <Icon name="copy" className="h-4 w-4" />
            Copy link
          </Button>
          <a href={qr.path} target="_blank" rel="noreferrer" className="ui-btn inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold text-brand-600 hover:underline">
            Open menu
          </a>
        </div>
      </section>
      <Panel title="QR code settings">
        <form onSubmit={submit} className="flex max-w-lg flex-col gap-4" noValidate>
          <FormErrors messages={saver.errors} />
          <dl className="m-0 grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
            <dt className="text-slate-500">Type</dt>
            <dd className="m-0 font-semibold">{qr.typeLabel}</dd>
            <dt className="text-slate-500">Hotel</dt>
            <dd className="m-0 font-semibold">{qr.hotelName}</dd>
          </dl>
          <p className="m-0 text-sm text-slate-600 dark:text-slate-300">One QR code for every room. Guests verify their room number before ordering, and the food is added to their room bill, paid at checkout.</p>
          <Field id="qr-name" label="QR code name" required>
            <input id="qr-name" className={inputClass} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field id="qr-outlet" label="Restaurant outlet">
            <select id="qr-outlet" className={inputClass} value={outletId} onChange={(e) => setOutletId(e.target.value)}>
              <option value="">First active outlet</option>
              {menu.outlets.map((outlet) => (
                <option key={outlet.id} value={outlet.id}>
                  {outlet.name}
                </option>
              ))}
            </select>
          </Field>
          <Toggle id="qr-active" label="Active (guests can order)" checked={isActive} onChange={setIsActive} />
          <Button type="submit" busy={saver.busy} className="min-h-11 self-start">
            Save
          </Button>
        </form>
      </Panel>
    </div>
  );
}
