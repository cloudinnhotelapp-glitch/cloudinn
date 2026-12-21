'use client';
// The Super Admin's Partner Expenses page (/super-admin/partner-expenses, owner request 2026-12-09 "Partner-wise expense
// management in Super Admin"): CloudMyHotel's own business costs, each with the partner who paid it. For a chosen period it
// shows per partner what they paid, what subscription payments they received, and the balance (received − paid); below,
// the expenses themselves, which can be filtered, added, edited, and deleted.
import { useState } from 'react';
import {
  PARTNER_EXPENSE_DESCRIPTION_MAX,
  SUBSCRIPTION_CURRENCIES,
  SUBSCRIPTION_PAYMENT_METHOD_LABELS,
  SUBSCRIPTION_PAYMENT_METHODS,
  SUBSCRIPTION_PERSON_MAX,
  type CurrencyAmount,
  type PartnerExpenseInput,
  type PartnerExpenseList,
  type PartnerExpenseRow,
  type PartnerSummary,
  type SubscriptionCurrency,
  type SubscriptionPaymentMethod,
} from '@hms/shared';
import { DataTable } from '@/components/ui/data-table';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { RowActions } from '@/components/ui/row-actions';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { SummaryCard } from '@/components/ui/summary-card';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest } from '@/lib/api-client';
import { formatDay } from '@/features/reservations/reservation-format';
import { todayLocal } from '@/features/resellers/reseller-format';
import { formatAmounts, formatMoney } from './subscriptions/subscription-format';
import { ListStates, PageTitle, SearchBox, usePaged } from './resellers/reseller-console-views';

const API = '/super-admin/partner-expenses';

// The form's values (the amount as typed).
interface FormValues {
  expenseDate: string;
  description: string;
  amount: string;
  currency: SubscriptionCurrency;
  paidBy: string;
  method: SubscriptionPaymentMethod;
  referenceNumber: string;
  notes: string;
}

const emptyForm = (): FormValues => ({
  expenseDate: todayLocal(),
  description: '',
  amount: '',
  currency: 'INR',
  paidBy: '',
  method: 'UPI',
  referenceNumber: '',
  notes: '',
});

const formOf = (row: PartnerExpenseRow): FormValues => ({
  expenseDate: row.expenseDate,
  description: row.description,
  amount: row.amount,
  currency: row.currency,
  paidBy: row.paidBy,
  method: row.method,
  referenceNumber: row.referenceNumber ?? '',
  notes: row.notes ?? '',
});

// Amounts, each coloured: green when positive, red when negative (for the balance).
function SignedAmounts({ amounts }: { amounts: readonly CurrencyAmount[] }) {
  if (amounts.length === 0) return <span className="block text-slate-400">—</span>;
  return (
    <span className="flex flex-col">
      {amounts.map((a) => (
        <span key={a.currency} className={`font-semibold ${Number(a.amount) < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
          {formatMoney(a.currency, a.amount)}
        </span>
      ))}
    </span>
  );
}

// Amounts one per line, or a dash.
function Amounts({ amounts }: { amounts: readonly CurrencyAmount[] }) {
  if (amounts.length === 0) return <span className="block text-slate-400">—</span>;
  return (
    <span className="flex flex-col">
      {amounts.map((a) => (
        <span key={a.currency}>{formatMoney(a.currency, a.amount)}</span>
      ))}
    </span>
  );
}

export function PartnerExpensesView() {
  const notify = useNotify();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [partner, setPartner] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<{ row: PartnerExpenseRow | null; form: FormValues } | null>(null);
  const [deleting, setDeleting] = useState<PartnerExpenseRow | null>(null);

  const periodFilters = { from: from || undefined, to: to || undefined };
  const summary = useApiQuery<PartnerSummary>(`${API}/summary`, periodFilters);
  const names = useApiQuery<string[]>(`${API}/partners`);
  const list = usePaged<PartnerExpenseRow>(API, { ...periodFilters, partner: partner || undefined, search: search || undefined });
  const listData = list.data as PartnerExpenseList | undefined;

  const reloadAll = () => {
    list.reload();
    summary.reload();
    names.reload();
  };
  const setField = <K extends keyof FormValues>(key: K, value: FormValues[K]) => setEditing((current) => (current ? { ...current, form: { ...current.form, [key]: value } } : current));

  async function save() {
    const form = editing!.form;
    const body: PartnerExpenseInput = {
      expenseDate: form.expenseDate,
      description: form.description,
      amount: form.amount.trim(),
      currency: form.currency,
      paidBy: form.paidBy,
      method: form.method,
      referenceNumber: form.referenceNumber.trim() || null,
      notes: form.notes.trim() || null,
    };
    if (editing!.row) {
      await apiRequest('PUT', `${API}/${editing!.row.id}`, { body });
      notify('Expense saved.');
    } else {
      await apiRequest('POST', API, { body });
      notify('Expense added.');
    }
    reloadAll();
  }

  async function remove() {
    await apiRequest('DELETE', `${API}/${deleting!.id}`);
    notify('Expense deleted.');
    reloadAll();
  }

  // Shows one partner's expenses in the list below.
  function showPartner(name: string) {
    setPartner(name);
    list.firstPage();
    document.getElementById('partner-expense-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <section className="flex flex-col gap-4">
      <PageTitle
        title="Expenses"
        action={
          <Button onClick={() => setEditing({ row: null, form: emptyForm() })}>
            <Icon name="plus" className="h-4 w-4" />
            Add expense
          </Button>
        }
      />
      <p className="m-0 text-sm text-slate-500">CloudMyHotel&apos;s own expenses and who paid them. The partner summary also counts the subscription payments each partner received.</p>

      {/* The period for the summary and the list. */}
      <div role="group" aria-label="Period" className="flex flex-wrap items-end gap-3">
        <Field id="pe-from" label="From">
          <input id="pe-from" type="date" className={inputClass} value={from} max={to || undefined} onChange={(e) => (setFrom(e.target.value), list.firstPage())} />
        </Field>
        <Field id="pe-to" label="To">
          <input id="pe-to" type="date" className={inputClass} value={to} min={from || undefined} onChange={(e) => (setTo(e.target.value), list.firstPage())} />
        </Field>
        {(from || to) && (
          <Button variant="secondary" onClick={() => (setFrom(''), setTo(''), list.firstPage())}>
            All dates
          </Button>
        )}
      </div>

      {summary.error ? (
        <ErrorState error={summary.error} onRetry={summary.reload} />
      ) : !summary.data ? (
        <LoadingState />
      ) : (
        <>
          <dl className="m-0 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <SummaryCard label="Total Expenses" value={formatAmounts(summary.data.totalExpenses)} icon="receipt" tone="rose" detail="Paid by the partners" />
            <SummaryCard label="Payments Received" value={formatAmounts(summary.data.totalReceived)} icon="payments" tone="green" detail="Subscription payments, refunds left out" />
            <SummaryCard label="Partners" value={summary.data.partners.length} icon="groups" tone="violet" detail="With expenses or payments in this period" />
          </dl>

          <div className="ui-list-panel">
            <h2 className="m-0 text-base font-bold text-slate-900 dark:text-white">Partner-wise summary</h2>
            {summary.data.partners.length === 0 ? (
              <EmptyState message="No expenses or payments in this period." />
            ) : (
              <div className="ui-table-wrap">
                <table className="ui-table" aria-label="Partner-wise summary">
                  <thead>
                    <tr>
                      <th>Partner</th>
                      <th>Expenses paid</th>
                      <th>Payments received</th>
                      <th>Balance (received − paid)</th>
                      <th className="text-right">Expenses</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.data.partners.map((row) => (
                      <tr key={row.partner}>
                        <td className="font-semibold">{row.partner}</td>
                        <td className="tabular-nums">
                          <Amounts amounts={row.expensesPaid} />
                          <span className="block text-xs text-slate-400">
                            {row.expenseCount} {row.expenseCount === 1 ? 'expense' : 'expenses'}
                          </span>
                        </td>
                        <td className="tabular-nums">
                          <Amounts amounts={row.paymentsReceived} />
                          <span className="block text-xs text-slate-400">
                            {row.paymentCount} {row.paymentCount === 1 ? 'payment' : 'payments'}
                          </span>
                        </td>
                        <td className="tabular-nums">
                          <SignedAmounts amounts={row.balance} />
                        </td>
                        <td className="text-right">
                          <Button variant="secondary" size="sm" aria-label={`Show expenses paid by ${row.partner}`} onClick={() => showPartner(row.partner)} disabled={row.expenseCount === 0}>
                            View
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="m-0 text-xs text-slate-500">
              A positive balance is money the partner holds for CloudMyHotel; a negative balance is what CloudMyHotel owes the partner.
              {summary.data.receivedUnassigned.length > 0 && ` Payments with no "received by" (${formatAmounts(summary.data.receivedUnassigned)}) are in the total but not under a partner.`}
            </p>
          </div>
        </>
      )}

      <div id="partner-expense-list" className="ui-list-panel scroll-mt-20">
        <h2 className="m-0 text-base font-bold text-slate-900 dark:text-white">Expenses</h2>
        <div className="flex flex-wrap items-end gap-3">
          <Field id="pe-partner" label="Paid by">
            <select id="pe-partner" className={inputClass} value={partner} onChange={(e) => (setPartner(e.target.value), list.firstPage())}>
              <option value="">All partners</option>
              {(names.data ?? []).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
              {partner && !(names.data ?? []).includes(partner) && <option value={partner}>{partner}</option>}
            </select>
          </Field>
          <SearchBox
            id="pe-search"
            label="Search description, reference, or notes"
            onSearch={(value) => {
              setSearch(value);
              list.firstPage();
            }}
          />
        </div>
        <ListStates state={list} empty="No expenses match these filters." />
        {listData && listData.items.length > 0 && (
          <>
            <div className="ui-table-wrap">
              <DataTable
                aria-label="Expenses"
                bulkDelete={{
                  kind: ['expense', 'expenses'],
                  rows: listData.items.map((row) => ({ id: row.id, name: `${row.description} · ${formatMoney(row.currency, row.amount)}`, path: `${API}/${row.id}` })),
                  onDeleted: reloadAll,
                }}
              >
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Expense</th>
                    <th>Paid by</th>
                    <th>Paid with</th>
                    <th className="text-right">Amount</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {listData.items.map((row) => (
                    <tr key={row.id}>
                      <td className="whitespace-nowrap">{formatDay(row.expenseDate)}</td>
                      <td>
                        <span className="font-medium">{row.description}</span>
                        {row.notes && <p className="m-0 text-xs text-slate-400">{row.notes}</p>}
                      </td>
                      <td>{row.paidBy}</td>
                      <td>
                        {SUBSCRIPTION_PAYMENT_METHOD_LABELS[row.method]}
                        {row.referenceNumber && <p className="m-0 text-xs text-slate-400">{row.referenceNumber}</p>}
                      </td>
                      <td className="text-right font-semibold tabular-nums">{formatMoney(row.currency, row.amount)}</td>
                      <td className="text-right">
                        <RowActions
                          label={`Actions for ${row.description}`}
                          actions={[
                            { label: 'Edit expense', icon: 'edit', tone: 'amber', onSelect: () => setEditing({ row, form: formOf(row) }) },
                            { label: 'Delete expense', icon: 'trash', tone: 'red', onSelect: () => setDeleting(row) },
                          ]}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={4} className="font-bold">
                      Total of {listData.total} {listData.total === 1 ? 'expense' : 'expenses'}
                    </td>
                    <td className="text-right font-bold tabular-nums" data-testid="expense-total">
                      {formatAmounts(listData.totals)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </DataTable>
            </div>
            {list.pagination}
          </>
        )}
      </div>

      <ConfirmDialog
        open={editing !== null}
        title={editing?.row ? 'Edit expense' : 'Add expense'}
        confirmLabel={editing?.row ? 'Save' : 'Add expense'}
        size="lg"
        onConfirm={save}
        onClose={() => setEditing(null)}
      >
        {editing && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field id="pe-date" label="Date" required>
              <input id="pe-date" type="date" className={inputClass} max={todayLocal()} value={editing.form.expenseDate} onChange={(e) => setField('expenseDate', e.target.value)} />
            </Field>
            <Field id="pe-paid-by" label="Paid by (partner)" required>
              <input id="pe-paid-by" className={inputClass} list="pe-partner-names" maxLength={SUBSCRIPTION_PERSON_MAX} placeholder="Partner's name" autoComplete="off" value={editing.form.paidBy} onChange={(e) => setField('paidBy', e.target.value)} />
            </Field>
            <div className="sm:col-span-2">
              <Field id="pe-description" label="What was it for?" required>
                <input id="pe-description" className={inputClass} maxLength={PARTNER_EXPENSE_DESCRIPTION_MAX} placeholder="For example: Server for December" value={editing.form.description} onChange={(e) => setField('description', e.target.value)} />
              </Field>
            </div>
            <Field id="pe-amount" label="Amount" required>
              <input id="pe-amount" className={inputClass} inputMode="decimal" placeholder="0.00" value={editing.form.amount} onChange={(e) => setField('amount', e.target.value)} />
            </Field>
            <Field id="pe-currency" label="Currency" required>
              <select id="pe-currency" className={inputClass} value={editing.form.currency} onChange={(e) => setField('currency', e.target.value as SubscriptionCurrency)}>
                {SUBSCRIPTION_CURRENCIES.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </Field>
            <datalist id="pe-partner-names">
              {(names.data ?? []).map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
            <Field id="pe-method" label="Paid with" required>
              <select id="pe-method" className={inputClass} value={editing.form.method} onChange={(e) => setField('method', e.target.value as SubscriptionPaymentMethod)}>
                {SUBSCRIPTION_PAYMENT_METHODS.map((value) => (
                  <option key={value} value={value}>
                    {SUBSCRIPTION_PAYMENT_METHOD_LABELS[value]}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="pe-reference" label="Reference or bill number">
              <input id="pe-reference" className={inputClass} maxLength={120} value={editing.form.referenceNumber} onChange={(e) => setField('referenceNumber', e.target.value)} />
            </Field>
            <div className="sm:col-span-2">
              <Field id="pe-notes" label="Notes">
                <textarea id="pe-notes" className={`${inputClass} min-h-20`} maxLength={1000} value={editing.form.notes} onChange={(e) => setField('notes', e.target.value)} />
              </Field>
            </div>
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={deleting !== null}
        tone="danger"
        icon="trash"
        title="Delete this expense?"
        description={deleting ? `${deleting.description}, ${formatMoney(deleting.currency, deleting.amount)}, paid by ${deleting.paidBy} on ${formatDay(deleting.expenseDate)}. It leaves the list and the totals; the audit log keeps it.` : undefined}
        confirmLabel="Delete expense"
        onConfirm={remove}
        onClose={() => setDeleting(null)}
      />
    </section>
  );
}
