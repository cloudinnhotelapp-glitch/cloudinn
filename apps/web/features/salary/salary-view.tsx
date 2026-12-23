// Salary Details (/salary) for Admins and Managers, laid out like the owner's reference (2026-12-21): the month and Excel at
// the top, three totals, department, designation, and staff filters, then a table of staff ID, name, department, basic
// salary, allowances, deductions, and net salary. "Details" opens the full breakdown (with working days and leave) of one person's month below the table, where a finished month is
// finalized or recalculated. Everything is calculated by the server from attendance and the settings made in Staff
// Settings → Basic Salary; nothing is calculated or stored in the browser.
'use client';

import { useState } from 'react';
import { PagedRows } from '@/components/ui/paged-rows';
import Link from 'next/link';
import { SALARY_COMPONENT_FIELDS, SALARY_TYPE_LABELS, type LateDeductionMode, type SalaryReport, type SalaryRow, type StaffDepartmentSummary } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass } from '@/components/ui/fields';
import { useNotify } from '@/components/ui/notifications';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { DataTransferButtons } from '@/features/data-transfer/data-transfer-buttons';
import { SalaryTabs } from '@/features/staff-portal/page-tabs';
import { SalaryTotals } from '@/features/staff-portal/salary-totals';
import { FilterSelect, HeaderDate, PersonCell, ResetFilters, StaffPageHeader } from '@/features/staff-portal/staff-page';
import { formatMoney, hotelToday } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, FormValidationError } from '@/lib/api-client';
import { titleCase } from '@/lib/format';
import { formatDuration as hoursMinutes } from '@/features/attendance/attendance-parts';

// Where salaries are set.
const SETTINGS_HREF = '/staff-management/settings?tab=basic-salary';

// The filters above the table; they apply at once.
interface Filters {
  departmentId: string;
  designationId: string;
  userId: string;
}
const NO_FILTERS: Filters = { departmentId: '', designationId: '', userId: '' };

// Waits for the session, then renders the page for the active location.
export function SalaryView() {
  const { info, can } = useBusinessSession();
  if (!info) return <LoadingState />;
  if (!can('salary.manage')) return <EmptyState message="You do not have access to salary information." />;
  const timezone = info.locations.find((location) => location.id === info.activeLocationId)?.timezone;
  return <Salary key={info.activeLocationId} currentMonth={hotelToday(timezone).slice(0, 7)} />;
}

// The figures of one row as the table shows them: a finalized month's own figures, otherwise the live calculation.
function tableFigures({ statement, settings, calculation }: SalaryRow) {
  const figures = statement ?? calculation;
  return { base: statement?.baseSalary ?? settings?.baseSalary ?? null, additions: figures?.additions ?? null, deductions: figures?.totalDeduction ?? null, net: figures?.finalSalary ?? null };
}

// The filters, the table, and the chosen person's details.
function Salary({ currentMonth }: { currentMonth: string }) {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [period, setPeriod] = useState(currentMonth);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [closing, setClosing] = useState<SalaryRow | null>(null);
  const report = useApiQuery<SalaryReport>('/salary', { period });
  const departments = useApiQuery<StaffDepartmentSummary[]>('/staff-settings/departments');
  const data = report.data;
  const allRows = data?.rows ?? [];
  const designations = departments.data?.find((department) => department.id === filters.departmentId)?.designations ?? [];
  // The staff offered in the filter follow the chosen department and designation.
  const staffChoices = allRows.filter((row) => (!filters.departmentId || row.user.departmentId === filters.departmentId) && (!filters.designationId || row.user.designationId === filters.designationId));
  const rows = staffChoices.filter((row) => !filters.userId || row.user.id === filters.userId);
  const selected = rows.find((row) => row.user.id === selectedId) ?? null;
  const money = (amount: string | null) => (amount === null || !data ? '—' : formatMoney(amount, data.currencyCode));
  const monthLabel = (period: string) => new Date(`${period}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  return (
    <section className="flex flex-col gap-5">
      <StaffPageHeader title="Salary" subtitle="View staff salary details and generate reports">
        <HeaderDate
          id="find-period"
          label="Month"
          type="month"
          value={period}
          max={currentMonth}
          onChange={(month) => {
            if (!/^\d{4}-\d{2}$/.test(month) || month > currentMonth) return;
            setPeriod(month);
            setSelectedId(null);
          }}
        />
        <DataTransferButtons kind="salary" month={period} exportOnly />
      </StaffPageHeader>
      <SalaryTabs current="/salary" />

      {data && allRows.length > 0 && <SalaryTotals rows={rows} currency={data.currencyCode} />}

      <section aria-label="Salary Details" className="ui-list-panel">
        <div role="search" aria-label="Find salaries" className="flex flex-wrap items-center gap-2">
          <FilterSelect id="find-department" label="Department" value={filters.departmentId} onChange={(id) => setFilters({ ...NO_FILTERS, departmentId: id })}>
            <option value="">All departments</option>
            {departments.data?.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect id="find-designation" label="Designation" value={filters.designationId} disabled={!filters.departmentId} onChange={(id) => setFilters((current) => ({ ...current, designationId: id, userId: '' }))}>
            <option value="">All designations</option>
            {designations.map((designation) => (
              <option key={designation.id} value={designation.id}>
                {designation.name}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect id="find-staff" label="Staff" value={filters.userId} onChange={(id) => setFilters((current) => ({ ...current, userId: id }))}>
            <option value="">All staff</option>
            {staffChoices.map((row) => (
              <option key={row.user.id} value={row.user.id}>
                {row.user.name}
              </option>
            ))}
          </FilterSelect>
          <ResetFilters disabled={!filters.departmentId && !filters.designationId && !filters.userId} onReset={() => setFilters(NO_FILTERS)} />
          {data && (
            <p className="m-0 text-sm font-semibold text-slate-700 sm:ml-auto dark:text-slate-200" data-testid="salary-month">
              {monthLabel(data.period)}
            </p>
          )}
        </div>

        {report.error ? <ErrorState error={report.error} onRetry={report.reload} /> : null}
        {report.loading && !data ? <LoadingState /> : null}
        {data && rows.length === 0 && <EmptyState message={allRows.length === 0 ? 'No staff are assigned to this location.' : 'No staff match these filters.'} />}
        {data && rows.length > 0 && (
          <>
            <PagedRows items={rows}>
              {(pageRows) => (
                <div className="ui-table-wrap relative">
                  <table className="ui-table" aria-label="Staff salaries">
                    <thead>
                      <tr>
                        <th>Staff ID</th>
                        <th>Name</th>
                        <th>Department</th>
                        <th>Basic salary</th>
                        <th>Allowances</th>
                        <th>Deductions</th>
                        <th>Net salary</th>
                        <th>
                          <span className="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((row) => {
                        const figures = tableFigures(row);
                        return (
                          <tr key={row.user.id} aria-label={row.user.name}>
                            <td className="whitespace-nowrap">{row.user.employeeCode ?? '—'}</td>
                            <td>
                              <PersonCell name={row.user.name}>
                                <span className="block text-[11px] text-slate-500">{row.user.designation ?? titleCase(row.user.role)}</span>
                              </PersonCell>
                            </td>
                            <td>{row.user.department ?? '—'}</td>
                            <td className="whitespace-nowrap tabular-nums">{money(figures.base)}</td>
                            <td className="whitespace-nowrap tabular-nums">{money(figures.additions)}</td>
                            <td className="whitespace-nowrap tabular-nums">{money(figures.deductions)}</td>
                            <td className="whitespace-nowrap tabular-nums font-semibold">
                              {figures.net !== null ? (
                                <>
                                  {formatMoney(figures.net, data.currencyCode)}
                                  {row.statement && <span className="block text-xs font-normal text-emerald-700 dark:text-emerald-300">Finalized</span>}
                                </>
                              ) : (
                                <Link href={SETTINGS_HREF} aria-label={`Set salary for ${row.user.name}`} className="text-sm font-semibold text-emerald-700 underline dark:text-emerald-300">
                                  Set salary
                                </Link>
                              )}
                            </td>
                            <td>
                              <Button variant="secondary" size="sm" aria-label={`Details for ${row.user.name}`} aria-expanded={row.user.id === selectedId} onClick={() => setSelectedId(row.user.id === selectedId ? null : row.user.id)}>
                                Details
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </PagedRows>
            <p className="m-0 border-t border-gray-100 text-xs text-slate-500 dark:border-slate-800">Deductions cover unpaid absence, late arrival, ESI, PF, and advance. Net salary is the final payable salary. Details shows working days and leave.</p>
          </>
        )}
      </section>

      {selected && data && <SalaryDetails row={selected} currency={data.currencyCode} period={data.period} monthEnded={data.period < currentMonth} onFinalize={() => setClosing(selected)} onClose={() => setSelectedId(null)} />}
      {closing && data && <FinalizeDialog row={closing} period={data.period} onClose={() => setClosing(null)} onSaved={report.reload} />}
    </section>
  );
}

// The late deduction's label: with the per-hour rule it names the time cut and the rate (owner request 2026-12-14);
// a finalized month shows only the rule, as its rate may have changed since. With the day-share rule (owner request
// 2026-12-22) it names the share and how many late days make one cut, plus the cuts made while the month is open.
function lateDeductionLabel(mode: LateDeductionMode, perHour: string | null, chargedMinutes: number, currency: string, dayShare: { every: number | null; share: string | null; cuts: number | null }): string {
  if (mode === 'DAY_SHARE') {
    if (!dayShare.every || !dayShare.share) return 'Late deduction (day’s pay)';
    const rule = `${Number(dayShare.share) === 1 ? '1 day’s' : '½ day’s'} pay per ${dayShare.every} late day${dayShare.every === 1 ? '' : 's'}`;
    return dayShare.cuts === null ? `Late deduction (${rule})` : `Late deduction (${dayShare.cuts} × ${rule})`;
  }
  if (mode !== 'PER_HOUR') return 'Late deduction';
  return perHour ? `Late deduction (${hoursMinutes(chargedMinutes)} at ${formatMoney(perHour, currency)}/hour)` : 'Late deduction (per hour late)';
}

// One label and value.
function Fact({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className={`m-0 tabular-nums ${strong ? 'text-lg font-black text-slate-900 dark:text-white' : 'text-sm font-semibold text-slate-800 dark:text-slate-100'}`}>{value}</dd>
    </div>
  );
}

// The full breakdown of one staff member's month.
function SalaryDetails({ row, currency, period, monthEnded, onFinalize, onClose }: { row: SalaryRow; currency: string; period: string; monthEnded: boolean; onFinalize: () => void; onClose: () => void }) {
  const { settings, calculation, statement } = row;
  const salaryType = statement?.salaryType ?? settings?.salaryType ?? 'MONTHLY';
  return (
    <section aria-label={`Salary details: ${row.user.name}`} className="ui-card flex flex-col gap-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="m-0 truncate text-lg font-bold text-slate-900 dark:text-white">{row.user.name}</h2>
          <p className="m-0 text-xs text-slate-500">{[row.user.designation ?? titleCase(row.user.role), row.user.department].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="flex gap-2">
          <Link href={SETTINGS_HREF} aria-label={`Salary settings for ${row.user.name}`} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 no-underline hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
            {settings ? 'Edit salary' : 'Set salary'}
          </Link>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
      {settings && calculation ? (
        <dl className="m-0 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          <Fact label="Pay period" value={new Date(`${period}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })} />
          <Fact label="Salary type" value={SALARY_TYPE_LABELS[salaryType]} />
          <Fact label={salaryType === 'DAILY' ? 'Pay per day' : 'Base salary'} value={formatMoney(statement?.baseSalary ?? settings.baseSalary, currency)} />
          <Fact label="Expected working days" value={String(calculation.expectedDays)} />
          {calculation.expectedDaysSoFar !== null && <Fact label="Expected days so far" value={String(calculation.expectedDaysSoFar)} />}
          {/* Shown with a finalized month only while it still matches, as the statement does not keep them. */}
          {calculation.notEmployedDays > 0 && !statement?.differsFromAttendance && <Fact label="Days before joining (not paid)" value={String(calculation.notEmployedDays)} />}
          <Fact label="Present days" value={String(statement?.presentDays ?? row.attendedDays)} />
          <Fact label="Approved leave days" value={String(statement?.approvedLeaveDays ?? row.approvedLeaveDays)} />
          <Fact label="Absent days" value={String(statement?.absentDays ?? calculation.absentDays)} />
          <Fact label={`Paid leave days${!statement && settings.paidLeaveSource === 'DESIGNATION' ? ' (designation)' : ''}`} value={String(statement?.paidLeaveDays ?? settings.paidLeaveDays)} />
          <Fact label="Unpaid absent days" value={String(statement?.unpaidAbsentDays ?? calculation.unpaidAbsentDays)} />
          <Fact label="Late days" value={String(statement?.lateDays ?? row.lateDays)} />
          {/* The total time late; with the per-hour rule the late deduction is worked out from it (owner request 2026-12-14). */}
          <Fact label="Time late" value={hoursMinutes(statement?.lateMinutes ?? row.lateMinutes)} />
          <Fact label="Incomplete days" value={String(row.incompleteDays)} />
          <Fact label="Valid working hours" value={hoursMinutes(row.workingMinutes)} />
          <Fact label="Attendance amount" value={formatMoney(statement?.attendanceAmount ?? calculation.attendanceAmount, currency)} />
          <Fact label="Deduction" value={formatMoney(statement?.deduction ?? calculation.deduction, currency)} />
          <Fact label={lateDeductionLabel(statement?.lateDeductionMode ?? settings.lateDeductionMode, statement ? null : settings.lateDeductionPerHour, calculation.chargedLateMinutes, currency, statement ? { every: statement.lateCutEveryDays, share: statement.lateCutDayShare, cuts: null } : { every: settings.lateCutEveryDays, share: settings.lateCutDayShare, cuts: calculation.lateCuts })} value={formatMoney(statement?.lateDeduction ?? calculation.lateDeduction, currency)} />
          {SALARY_COMPONENT_FIELDS.map(({ key, percent, label }) => (
            <Fact key={key} label={`${label} (${Number(statement?.[percent] ?? settings[percent])}%)`} value={formatMoney(statement?.[key] ?? calculation.components[key], currency)} />
          ))}
          <Fact label="Total deduction" value={formatMoney(statement?.totalDeduction ?? calculation.totalDeduction, currency)} />
          <Fact label="Final payable salary" value={formatMoney(statement?.finalSalary ?? calculation.finalSalary, currency)} strong />
        </dl>
      ) : (
        <p className="m-0 text-sm text-slate-500">No salary set yet. Attended days this month: {row.attendedDays}.</p>
      )}
      {calculation && calculation.expectedDaysSoFar !== null && <p className="m-0 text-xs text-slate-500">This month is still running: only the days so far count as absent, so these figures change until the month ends.</p>}
      {settings && !row.joiningDate && <p className="m-0 text-xs text-slate-500">No joining date is saved, so the whole month counts. Add it in Staff Registration if this person joined during the month.</p>}
      {statement && <p className="m-0 text-xs font-semibold text-emerald-700 dark:text-emerald-300">Finalized{statement.recalculationCount > 0 ? `, recalculated ${statement.recalculationCount} time(s)` : ''}.</p>}
      {statement?.differsFromAttendance && <p className="m-0 text-xs text-amber-700 dark:text-amber-300">Attendance has changed since this was finalized ({formatMoney(calculation!.finalSalary, currency)} if recalculated). The finalized figures stay until someone recalculates.</p>}
      {row.incompleteDays > 0 && <p className="m-0 text-xs text-amber-700 dark:text-amber-300">{row.incompleteDays} day(s) have a punch-in without a punch-out. They are neither paid nor counted as absent until corrected, and the month cannot be finalized until then.</p>}
      {row.pendingCorrections > 0 && <p className="m-0 text-xs text-amber-700 dark:text-amber-300">{row.pendingCorrections} attendance correction(s) waiting. They change nothing until approved.</p>}
      {settings && monthEnded && (
        <div>
          <Button variant="secondary" size="sm" aria-label={`${statement ? 'Recalculate' : 'Finalize'} salary for ${row.user.name}`} onClick={onFinalize}>
            {statement ? 'Recalculate' : 'Finalize month'}
          </Button>
        </div>
      )}
      {row.attendanceByLocation.length > 0 && <p className="m-0 text-xs text-slate-500">Worked at: {row.attendanceByLocation.map((entry) => `${entry.locationName} (${entry.days})`).join(', ')}</p>}
    </section>
  );
}

// Popup that fixes a finished month, or recalculates a finalized one with a reason.
function FinalizeDialog({ row, period, onClose, onSaved }: { row: SalaryRow; period: string; onClose: () => void; onSaved: () => void }) {
  const notify = useNotify();
  const [reason, setReason] = useState('');
  const recalculating = row.statement !== null;

  // Sends the decision; the server recomputes the figures and records it in the audit log.
  async function save() {
    if (recalculating && reason.trim().length < 5) throw new FormValidationError(['Enter a reason of at least 5 characters.']);
    await apiRequest('POST', `/salary/staff/${row.user.id}/${recalculating ? 'recalculate' : 'finalize'}`, { body: recalculating ? { period, reason: reason.trim() } : { period } });
    notify(recalculating ? 'Salary recalculated.' : 'Salary finalized.');
    onSaved();
  }

  return (
    <ConfirmDialog open title={`${recalculating ? 'Recalculate' : 'Finalize'} salary: ${row.user.name}`} description={recalculating ? 'The finalized figures will be replaced with the current attendance. This is recorded in the audit log.' : 'The figures for this month will be fixed. Later attendance changes will not alter them unless someone recalculates.'} confirmLabel={recalculating ? 'Recalculate' : 'Finalize'} onConfirm={save} onClose={onClose}>
      {recalculating && (
        <Field id="salary-recalculate-reason" label="Reason">
          <input id="salary-recalculate-reason" className={inputClass} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      )}
    </ConfirmDialog>
  );
}
