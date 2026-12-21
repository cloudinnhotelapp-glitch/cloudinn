// Payouts page (/payouts, owner request 2026-11-27: "payout menu for business admin only like this"): the Payout Details
// form from the owner's screenshot (date, name, mobile, expense and Paid To with "+" to add one, description, with or
// without GST, amount, payment mode) and the location's payouts below it with filters, totals, Edit, and Delete (which
// archives; every new expense needs its bill (JPG, PNG, or PDF), and a bank transfer or UPI payment names the hotel's bank
// account or GPay number it was paid from (owner request 2026-12-21); the "Archived" choice shows archived payouts with Delete permanently). Admins only ("payouts.manage").
'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { accountKindFor, PAYMENT_METHOD_LABELS, PAYMENT_METHODS, paymentAccountLabel, paymentAccountNumberProblem, payoutTotals, type PaymentAccount, type PaymentMethod, type PayoutList, type PayoutOption, type PayoutOptions, type PayoutView } from '@hms/shared';
import { DataTable } from '@/components/ui/data-table';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormDrawer } from '@/components/ui/form-drawer';
import { DeleteRecordDialog, type DeleteTarget } from '@/components/ui/delete-record';
import { compactInputClass, Field, FormErrors, inputClass, SearchField, RequiredFields } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { DEFAULT_PAGE_SIZE, Pagination } from '@/components/ui/pagination';
import { RowActions, RowEditButton } from '@/components/ui/row-actions';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { ArchivedTable } from '@/features/archive/archived-list-view';
import { useBusinessSession } from '@/features/business/business-session';
import { DocumentUpload } from '@/features/documents/document-upload';
import { checkFile } from '@/features/guests/guest-documents-panel';
import { formatDay, formatMoney } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiBlob, apiRequest, apiUpload, errorMessages, FormValidationError } from '@/lib/api-client';
import { PhoneInput } from '@/components/ui/phone-input';
import { formatBytes } from '@/lib/format';
import { cleanMoney } from '@/lib/money-input';

// Same money rule as the server: up to 10 digits and 2 decimals.
const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

// Form values as typed; null date or GST % means "use the default" (today, the location's tax rate).
interface PayoutForm {
  payoutDate: string | null;
  name: string;
  mobile: string;
  expenseTypeId: string;
  payeeId: string;
  description: string;
  withGst: boolean;
  gstRatePercent: string | null;
  amount: string;
  method: '' | PaymentMethod;
  accountId: string;
}

// The message for a missing "Paid from" account.
const ACCOUNT_ERROR = /it was paid from\.$/;

// An empty form.
const EMPTY: PayoutForm = { payoutDate: null, name: '', mobile: '', expenseTypeId: '', payeeId: '', description: '', withGst: false, gstRatePercent: null, amount: '', method: '', accountId: '' };

// The form filled from a saved payout (for Edit).
function formOf(payout: PayoutView): PayoutForm {
  return {
    payoutDate: payout.payoutDate,
    name: payout.name,
    mobile: payout.mobile ?? '',
    expenseTypeId: payout.expenseType.id,
    payeeId: payout.payee.id,
    description: payout.description ?? '',
    withGst: payout.withGst,
    gstRatePercent: payout.withGst ? payout.gstRatePercent : null,
    amount: payout.amount,
    method: payout.method,
    accountId: payout.account?.id ?? '',
  };
}

// Renders the page for Admins, or a plain message for others.
export function PayoutsView() {
  const { info, can } = useBusinessSession();
  const allowed = can('payouts.manage');
  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="Only Admins can see expenses." />;
  return <PayoutsPage />;
}

// The form and the list.
function PayoutsPage() {
  const notify = useNotify();
  const options = useApiQuery<PayoutOptions>('/payouts/options');
  const [form, setForm] = useState<PayoutForm>(EMPTY);
  const [editing, setEditing] = useState<PayoutView | null>(null);
  // The list comes first; "New expense" or a row's Edit opens the form in a side panel (owner request 2026-12-19).
  const [formOpen, setFormOpen] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<'expense' | 'payee' | 'account' | null>(null);
  const [newName, setNewName] = useState('');
  const [newNumber, setNewNumber] = useState('');
  // The bill chosen in the form, and the expense whose bill is being looked at.
  const [bill, setBill] = useState<File | null>(null);
  const [viewing, setViewing] = useState<PayoutView | null>(null);

  // List filters (search is applied with the Search button), what to show, and paging.
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [expenseFilter, setExpenseFilter] = useState('');
  const [payeeFilter, setPayeeFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [show, setShow] = useState<'' | 'ARCHIVED'>('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);
  const list = useApiQuery<PayoutList>(show === 'ARCHIVED' ? null : '/payouts', { from, to, expenseTypeId: expenseFilter, payeeId: payeeFilter, method: methodFilter, search });

  const o = options.data;
  // Bank transfer: the hotel's bank accounts; UPI: its GPay numbers; other modes: no account.
  const accountKind = accountKindFor(form.method);
  const accounts = (o?.accounts ?? []).filter((account) => account.kind === accountKind);
  const today = o?.today ?? '';
  const date = form.payoutDate ?? today;
  const rate = form.gstRatePercent ?? o?.taxRatePercent ?? '0';
  const preview = MONEY.test(form.amount.trim()) ? payoutTotals(form.amount.trim(), form.withGst, MONEY.test(rate.trim()) ? rate.trim() : '0') : null;
  const currency = o?.currencyCode ?? list.data?.currencyCode ?? 'INR';
  const money = (amount: string) => formatMoney(amount, currency);
  const items = useMemo(() => list.data?.items ?? [], [list.data]);
  const lastPage = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(page, lastPage);
  const paged = items.slice((current - 1) * pageSize, current * pageSize);

  // Updates one form field.
  const set = <K extends keyof PayoutForm>(key: K, value: PayoutForm[K]) => setForm((value_) => ({ ...value_, [key]: value }));

  // Removes messages that a new choice has answered.
  const clearErrors = (pattern: RegExp) => setErrors((messages) => messages.filter((message) => !pattern.test(message)));

  // Applies a list filter and returns to the first page.
  const filter = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setPage(1);
  };

  // Clears the form and closes the panel (after saving, Cancel, or closing the panel).
  function reset() {
    setForm(EMPTY);
    setBill(null);
    setEditing(null);
    setErrors([]);
    setFormOpen(false);
  }

  // Opens an empty form for a new expense.
  function add() {
    setForm(EMPTY);
    setBill(null);
    setEditing(null);
    setErrors([]);
    setFormOpen(true);
  }

  // Validates and saves the payout.
  async function save(event: FormEvent) {
    event.preventDefault();
    const problems: string[] = [];
    if (!date) problems.push('Choose the expense date.');
    else if (today && date > today) problems.push('The expense date cannot be in the future.');
    if (form.name.trim().length < 2) problems.push('Enter the recipient’s name (2 to 120 characters).');
    if (form.mobile.trim() && !/^\+?[0-9][0-9 -]{5,19}$/.test(form.mobile.trim())) problems.push('Enter a valid mobile number (digits, spaces, dashes, optional +).');
    if (!form.expenseTypeId) problems.push('Choose the expense.');
    if (!form.payeeId) problems.push('Choose who was paid (Paid To).');
    if (form.withGst && (!MONEY.test(rate.trim()) || Number(rate) > 100)) problems.push('GST %: enter a rate from 0 to 100, for example 18.');
    if (!MONEY.test(form.amount.trim()) || Number(form.amount) <= 0) problems.push('Amount: enter an amount above 0, for example 2500.');
    if (!form.method) problems.push('Choose the payment mode.');
    if (accountKind && !form.accountId) problems.push(accountKind === 'BANK' ? 'Choose the bank account it was paid from.' : 'Choose the GPay number it was paid from.');
    if (bill) problems.push(...checkFile(bill).map((problem) => `Bill: ${problem}`));
    else if (!editing) problems.push('Upload the bill (JPG, PNG, or PDF).');
    setErrors(problems);
    if (problems.length > 0) return;
    const values: Record<string, string> = {
      payoutDate: date,
      name: form.name.trim(),
      mobile: form.mobile.trim(),
      expenseTypeId: form.expenseTypeId,
      payeeId: form.payeeId,
      description: form.description.trim(),
      withGst: String(form.withGst),
      ...(form.withGst ? { gstRatePercent: rate.trim() } : {}),
      amount: form.amount.trim(),
      method: form.method,
      ...(accountKind ? { accountId: form.accountId } : {}),
    };
    const body = new FormData();
    for (const [key, value] of Object.entries(values)) body.append(key, value);
    if (bill) body.append('bill', bill);
    setBusy(true);
    try {
      if (editing) await apiUpload(`/payouts/${editing.id}`, body, undefined, 'PATCH');
      else await apiUpload('/payouts', body);
      notify(editing ? 'Expense saved.' : 'Expense recorded.');
      reset();
      list.reload();
    } catch (failure) {
      setErrors(errorMessages(failure));
    } finally {
      setBusy(false);
    }
  }

  // Opens a "+" popup.
  function openAdd(what: 'expense' | 'payee' | 'account') {
    setNewName('');
    setNewNumber('');
    setAdding(what);
  }

  // Adds an expense type, a payee, or an account from the "+" popup and selects it.
  async function addOption() {
    const name = newName.trim();
    const problems = name.length < 2 || name.length > 80 ? ['Enter a name of 2 to 80 characters.'] : [];
    if (adding === 'account' && accountKind) {
      const number = newNumber.trim();
      const problem = paymentAccountNumberProblem(accountKind, number);
      if (problem) problems.push(problem);
      if (problems.length > 0) throw new FormValidationError(problems);
      const account = await apiRequest<PaymentAccount>('POST', '/payouts/accounts', { body: { kind: accountKind, name, number } });
      notify(`${paymentAccountLabel(account)} added.`);
      set('accountId', account.id);
      clearErrors(ACCOUNT_ERROR);
      options.reload();
      return;
    }
    if (problems.length > 0) throw new FormValidationError(problems);
    const created = await apiRequest<PayoutOption>('POST', adding === 'expense' ? '/payouts/expense-types' : '/payouts/payees', { body: { name } });
    notify(adding === 'expense' ? `Expense "${created.name}" added.` : `"${created.name}" added to Paid To.`);
    set(adding === 'expense' ? 'expenseTypeId' : 'payeeId', created.id);
    options.reload();
  }

  // Opens a payout in the form for editing.
  function edit(payout: PayoutView) {
    setForm(formOf(payout));
    setBill(null);
    setEditing(payout);
    setErrors([]);
    setFormOpen(true);
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="ui-page-title">Expenses</h1>
        <Button onClick={add}>
          <Icon name="plus" className="h-[18px] w-[18px]" />
          New expense
        </Button>
      </div>

      <FormDrawer open={formOpen} title={editing ? `Edit expense paid to ${editing.name}` : 'Expense Details'} onClose={reset}>
        {options.error ? <ErrorState error={options.error} onRetry={options.reload} /> : null}
        <form onSubmit={save} noValidate className="flex flex-col gap-4" aria-label="Expense details">
          {/* Every required field first, in one box (owner request 2026-12-13 "required fields at top of the form and make it
              one box"); the optional mobile and description follow. */}
          <RequiredFields className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field id="payout-date" label="Date" required>
              <input id="payout-date" type="date" className={inputClass} max={today || undefined} value={date} onChange={(e) => set('payoutDate', e.target.value)} />
            </Field>
            <Field id="payout-name" label="Recipient Name" required hint="The person who received the money.">
              <input id="payout-name" className={inputClass} maxLength={120} value={form.name} onChange={(e) => set('name', e.target.value)} />
            </Field>
            <OptionSelect id="payout-expense" label="Expense" options={o?.expenseTypes ?? []} value={form.expenseTypeId} onChange={(value) => set('expenseTypeId', value)} onAdd={() => openAdd('expense')} addLabel="Add expense" />
            <OptionSelect id="payout-payee" label="Paid To" options={o?.payees ?? []} value={form.payeeId} onChange={(value) => set('payeeId', value)} onAdd={() => openAdd('payee')} addLabel="Add Paid To" />
            <Field id="payout-gst" label="GST" required>
              <select id="payout-gst" className={inputClass} value={form.withGst ? 'WITH' : 'WITHOUT'} onChange={(e) => set('withGst', e.target.value === 'WITH')}>
                <option value="WITHOUT">Without GST</option>
                <option value="WITH">With GST</option>
              </select>
            </Field>
            {form.withGst && (
              <Field id="payout-gst-rate" label="GST %" required>
                <input id="payout-gst-rate" inputMode="decimal" className={inputClass} value={rate} onChange={(e) => set('gstRatePercent', e.target.value)} />
              </Field>
            )}
            <Field id="payout-amount" label="Amount" required hint={form.withGst ? 'Before GST.' : undefined}>
              <input id="payout-amount" inputMode="decimal" className={inputClass} value={form.amount} onChange={(e) => set('amount', cleanMoney(e.target.value))} />
            </Field>
            <Field id="payout-method" label="Payment mode" required>
              <select id="payout-method" className={inputClass} value={form.method} onChange={(e) => { setForm((value) => ({ ...value, method: e.target.value as PayoutForm['method'], accountId: '' })); clearErrors(ACCOUNT_ERROR); }}>
                <option value="">Select</option>
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {PAYMENT_METHOD_LABELS[method]}
                  </option>
                ))}
              </select>
            </Field>
            {accountKind && (
              <OptionSelect
                id="payout-account"
                label={accountKind === 'BANK' ? 'Paid from bank account' : 'Paid from GPay number'}
                options={accounts.map((account) => ({ id: account.id, name: paymentAccountLabel(account) }))}
                value={form.accountId}
                onChange={(value) => {
                  set('accountId', value);
                  clearErrors(ACCOUNT_ERROR);
                }}
                onAdd={() => openAdd('account')}
                addLabel={accountKind === 'BANK' ? 'Add bank account' : 'Add GPay number'}
              />
            )}
            <div className="md:col-span-2">
              <DocumentUpload
                id="payout-bill"
                label={editing?.bill ? 'Replace bill' : 'Bill'}
                required={!editing}
                name="bill"
                active={formOpen}
                hint={editing?.bill ? `Saved: ${editing.bill.fileName} (${formatBytes(editing.bill.sizeBytes)}). Choose a file only to replace it.` : 'JPG, PNG, or PDF, up to 5 MB.'}
                files={[bill]}
                onChange={([file]) => {
                  setBill(file ?? null);
                  clearErrors(/^(Bill:|Upload the bill)/);
                }}
              />
            </div>
          </RequiredFields>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Optional fields after the required ones (owner request 2026-12-01). */}
            <Field id="payout-mobile" label="Mobile">
              <PhoneInput id="payout-mobile" maxLength={20} value={form.mobile} onChange={(value) => set('mobile', value)} />
            </Field>
            <div className="md:col-span-2">
              <Field id="payout-description" label="Description">
                <textarea id="payout-description" rows={3} className={inputClass} maxLength={500} value={form.description} onChange={(e) => set('description', e.target.value)} />
              </Field>
            </div>
          </div>
          {preview && (
            <p className="m-0 text-sm text-slate-600 dark:text-slate-300" data-testid="payout-preview">
              {form.withGst ? `GST ${money(preview.gstAmount)} · ` : ''}Total <span className="font-bold text-slate-900 dark:text-white">{money(preview.total)}</span>
            </p>
          )}
          <FormErrors messages={errors} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" busy={busy}>
              <Icon name="check" className="h-[18px] w-[18px]" />
              {editing ? 'Save expense' : 'Save'}
            </Button>
            <Button type="button" variant="secondary" onClick={reset}>
              Cancel
            </Button>
          </div>
        </form>
      </FormDrawer>

      <section aria-labelledby="payout-list-heading" className="ui-list-panel">
        <div className="ui-list-header">
          <h2 id="payout-list-heading" className="ui-section-title">
            Expenses
          </h2>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <form
            role="search"
            className="flex gap-2 sm:col-span-2"
            onSubmit={(e) => {
              e.preventDefault();
              setSearch(searchInput.trim());
              setPage(1);
            }}
          >
            <SearchField id="payout-search" label="Search expenses" className="flex-1" placeholder="Search name, mobile, description…" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
            <Button type="submit" variant="secondary">
              Search
            </Button>
          </form>
          <FilterSelect id="payout-show" label="Show" value={show} onChange={(value) => { setShow(value as '' | 'ARCHIVED'); setPage(1); }} options={[['', 'Current expenses'], ['ARCHIVED', 'Archived']]} />
          <FilterSelect id="payout-method-filter" label="Payment mode" value={methodFilter} onChange={filter(setMethodFilter)} options={[['', 'All payment modes'], ...PAYMENT_METHODS.map((method) => [method, PAYMENT_METHOD_LABELS[method]] as [string, string])]} />
          <FilterSelect id="payout-expense-filter" label="Expense" value={expenseFilter} onChange={filter(setExpenseFilter)} options={[['', 'All expenses'], ...(o?.expenseTypes ?? []).map((item) => [item.id, item.name] as [string, string])]} />
          <FilterSelect id="payout-payee-filter" label="Paid To" value={payeeFilter} onChange={filter(setPayeeFilter)} options={[['', 'Everyone paid'], ...(o?.payees ?? []).map((item) => [item.id, item.name] as [string, string])]} />
          <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            From
            <input id="payout-from" type="date" aria-label="From date" className={`${compactInputClass} flex-1`} value={from} onChange={(e) => filter(setFrom)(e.target.value)} />
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            To
            <input id="payout-to" type="date" aria-label="To date" className={`${compactInputClass} flex-1`} value={to} onChange={(e) => filter(setTo)(e.target.value)} />
          </label>
        </div>

        {show === 'ARCHIVED' ? (
          <ArchivedTable apiBase="/archived" kind="PAYOUT" search={search} canPurge />
        ) : (
          <>
            {list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : null}
            {list.loading && !list.data ? <LoadingState /> : null}
            {list.data && (
              <p className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600 dark:text-slate-300" data-testid="payout-totals">
                <span>
                  <span className="font-semibold text-slate-900 dark:text-white">{list.data.totals.count}</span> expense{list.data.totals.count === 1 ? '' : 's'}
                </span>
                <span>Amount {money(list.data.totals.amount)}</span>
                <span>GST {money(list.data.totals.gstAmount)}</span>
                <span>
                  Total <span className="font-bold text-slate-900 dark:text-white">{money(list.data.totals.total)}</span>
                </span>
              </p>
            )}
            {list.data?.truncated && <p className="m-0 text-xs text-slate-500">Showing the newest 500 expenses; the totals cover all of them.</p>}
            {list.data && items.length === 0 && <EmptyState message="No expenses match these filters." />}
            {paged.length > 0 && (
              <div className="ui-table-wrap">
                <DataTable
                  aria-label="Expenses"
                  bulkDelete={{
                    kind: ['expense', 'expenses'],
                    rows: paged.map((payout) => ({ id: payout.id, name: `${payout.name} · ${money(payout.total)}`, path: `/payouts/${payout.id}` })),
                    check: 'deletion-check',
                    onDeleted: (ids) => {
                      if (editing && ids.includes(editing.id)) reset();
                      list.reload();
                    },
                  }}
                >
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Recipient Name</th>
                      <th>Expense</th>
                      <th>Paid To</th>
                      <th>Description</th>
                      <th className="text-right">Amount</th>
                      <th className="text-right">GST</th>
                      <th className="text-right">Total</th>
                      <th>Mode</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map((payout) => (
                      <tr key={payout.id} data-testid="payout-row">
                        <td className="whitespace-nowrap">{formatDay(payout.payoutDate)}</td>
                        <td>
                          <span className="font-medium">{payout.name}</span>
                          {payout.mobile && <span className="block text-xs text-slate-500">{payout.mobile}</span>}
                        </td>
                        <td>{payout.expenseType.name}</td>
                        <td>{payout.payee.name}</td>
                        <td className="max-w-[16rem] text-slate-600 dark:text-slate-300">{payout.description ?? '—'}</td>
                        <td className="whitespace-nowrap text-right tabular-nums">{money(payout.amount)}</td>
                        <td className="whitespace-nowrap text-right tabular-nums">{payout.withGst ? `${money(payout.gstAmount)} (${Number(payout.gstRatePercent)}%)` : '—'}</td>
                        <td className="whitespace-nowrap text-right font-semibold tabular-nums">{money(payout.total)}</td>
                        <td className="whitespace-nowrap">
                          {PAYMENT_METHOD_LABELS[payout.method]}
                          {payout.account && <span className="block text-xs text-slate-500">{paymentAccountLabel(payout.account)}</span>}
                        </td>
                        <td className="text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <RowEditButton label={`Edit expense paid to ${payout.name}`} onClick={() => edit(payout)} />
                            <RowActions
                              label={`Actions for expense paid to ${payout.name}`}
                              actions={[
                                ...(payout.bill ? [{ label: 'View bill', icon: 'eye' as const, tone: 'blue' as const, onSelect: () => setViewing(payout) }] : []),
                                {
                                  label: 'Delete expense',
                                  icon: 'trash',
                                  tone: 'red',
                                  onSelect: () =>
                                    setDeleting({
                                      kind: 'expense',
                                      name: `${payout.name} · ${money(payout.total)}`,
                                      details: [formatDay(payout.payoutDate), payout.expenseType.name, `Paid to ${payout.payee.name}`],
                                      checkPath: `/payouts/${payout.id}/deletion-check`,
                                      deletePath: `/payouts/${payout.id}`,
                                    }),
                                },
                              ]}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              </div>
            )}
            <Pagination
              page={current}
              pageSize={pageSize}
              total={items.length}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          </>
        )}
      </section>

      <ConfirmDialog
        open={adding !== null}
        title={adding === 'expense' ? 'Add expense' : adding === 'payee' ? 'Add Paid To' : accountKind === 'BANK' ? 'Add bank account' : 'Add GPay number'}
        description={
          adding === 'expense'
            ? 'A kind of expense, for example Electricity or Laundry.'
            : adding === 'payee'
              ? 'Who is paid, for example a supplier or vendor.'
              : accountKind === 'BANK'
                ? 'A bank account of the hotel that expenses are paid from.'
                : 'A GPay number or UPI ID of the hotel that expenses are paid from.'
        }
        confirmLabel="Add"
        onClose={() => setAdding(null)}
        onConfirm={addOption}
      >
        <div className="flex flex-col gap-4">
          <Field id="payout-new-option" label={adding === 'account' && accountKind === 'BANK' ? 'Bank name' : 'Name'} required>
            <input id="payout-new-option" className={inputClass} maxLength={80} value={newName} onChange={(e) => setNewName(e.target.value)} />
          </Field>
          {adding === 'account' && (
            <Field id="payout-new-number" label={accountKind === 'BANK' ? 'Account number' : 'GPay number or UPI ID'} required>
              <input id="payout-new-number" className={inputClass} maxLength={80} autoComplete="off" value={newNumber} onChange={(e) => setNewNumber(e.target.value)} />
            </Field>
          )}
        </div>
      </ConfirmDialog>
      <FormDrawer open={viewing !== null} title={viewing ? `Bill · ${viewing.name}` : 'Bill'} size="xl" onClose={() => setViewing(null)}>
        {viewing && <BillPreview key={viewing.id} payout={viewing} />}
      </FormDrawer>
      <DeleteRecordDialog
        target={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={() => {
          if (editing && deleting?.deletePath === `/payouts/${editing.id}`) reset();
          setDeleting(null);
          list.reload();
        }}
      />
    </div>
  );
}

// The bill of an expense: a picture directly, a PDF in the browser's viewer. It is loaded through the authorized API into a
// temporary in-memory link, released when the panel closes.
function BillPreview({ payout }: { payout: PayoutView }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    apiBlob(`/payouts/${payout.id}/bill`)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [payout.id]);

  if (error) return <ErrorState error={error} />;
  if (!url) return <LoadingState label="Loading the bill…" />;
  return (
    <div className="flex flex-col gap-4">
      <a href={url} download={payout.bill?.fileName} className="inline-flex items-center gap-2 self-start text-sm font-semibold text-brand-700 dark:text-brand-300">
        <Icon name="download" className="h-[18px] w-[18px]" />
        Download
      </a>
      {payout.bill?.contentType === 'application/pdf' ? (
        <iframe title={`Bill of ${payout.name}`} src={url} className="h-[70vh] w-full rounded-lg border-0 bg-white" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- a private in-memory image, not an optimizable public asset
        <img src={url} alt={`Bill of ${payout.name}`} className="max-w-full rounded-lg object-contain" />
      )}
    </div>
  );
}

// A form drop-down with a "+" button that adds a new choice.
function OptionSelect({ id, label, options, value, onChange, onAdd, addLabel }: { id: string; label: string; options: PayoutOption[]; value: string; onChange: (value: string) => void; onAdd: () => void; addLabel: string }) {
  return (
    <Field id={id} label={label} required>
      <div className="flex gap-2">
        <select id={id} className={`${inputClass} flex-1`} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Select</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={onAdd}
          aria-label={addLabel}
          title={addLabel}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100 dark:border-brand-900 dark:bg-brand-950 dark:text-brand-200"
        >
          <Icon name="plus" className="h-5 w-5" />
        </button>
      </div>
    </Field>
  );
}

// A labelled filter drop-down (the label is for screen readers).
function FilterSelect({ id, label, value, onChange, options }: { id: string; label: string; value: string; onChange: (value: string) => void; options: [string, string][] }) {
  return (
    <div>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select id={id} className={`${compactInputClass} w-full`} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([optionValue, text]) => (
          <option key={optionValue} value={optionValue}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}
