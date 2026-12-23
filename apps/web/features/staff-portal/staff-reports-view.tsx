// Attendance Report (/attendance/manage/report, a tab of Staff Attendance) and Salary Report (/salary/report, a tab of Salary): monthly tables of figures the server calculates. Nothing is calculated in the browser.
// Each report has the Excel and Import buttons of the Import & Export feature in place of its Print button (owner request
// 2026-12-13 "remove print and add export and import option on both salary report and attendance report"): Excel
// downloads the chosen month; Import adds past attendance days (Attendance report, for those who review attendance) or
// the salaries of staff who have none yet (Salary report).
// Laid out like the owner's reference (2026-12-21): month, department, and file buttons at the top; two charts above the
// attendance table; salary totals above the salary table.
'use client';

import { useState } from 'react';
import { PagedRows } from '@/components/ui/paged-rows';
import { SALARY_TYPE_LABELS, type AttendanceReport, type SalaryReport } from '@hms/shared';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { DataTransferButtons } from '@/features/data-transfer/data-transfer-buttons';
import { useBusinessSession } from '@/features/business/business-session';
import { formatMoney, hotelToday } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { titleCase } from '@/lib/format';
import { AttendanceOverview, StatusSummary } from './attendance-charts';
import { AttendanceTabs, SalaryTabs } from './page-tabs';
import { SalaryCharts } from './salary-charts';
import { SalaryTotals } from './salary-totals';
import { FilterSelect, HeaderDate, PersonCell, StaffPageHeader } from './staff-page';

// "5h 23m" from a number of minutes.
const hours = (minutes: number) => `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;

// A short note under the late deduction naming the rule used (owner request 2026-12-22 "show late deduction on salary
// report"): the late days cut per day, the time cut per hour, or the day shares cut. A finalized month shows its own rule.
function lateRuleNote(row: SalaryReport['rows'][number]): string | null {
  const mode = row.statement?.lateDeductionMode ?? row.settings?.lateDeductionMode;
  if (!mode) return null;
  const allowed = row.settings?.lateAllowedDays ?? 0;
  if (mode === 'DAY_SHARE') {
    const every = row.statement ? row.statement.lateCutEveryDays : row.settings?.lateCutEveryDays;
    const share = row.statement ? row.statement.lateCutDayShare : row.settings?.lateCutDayShare;
    if (!every || !share) return 'Day’s pay';
    const rule = `${Number(share) === 1 ? '1 day' : '½ day'} per ${every} late`;
    return row.statement ? rule : `${row.calculation?.lateCuts ?? 0} × ${rule}`;
  }
  if (mode === 'PER_HOUR') return row.statement ? 'Per hour late' : `${hours(row.calculation?.chargedLateMinutes ?? 0)} cut`;
  return row.statement ? 'Per late day' : `Per late day${allowed > 0 ? `, ${allowed} free` : ''}`;
}

// The month name of a "YYYY-MM" month.
const monthName = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

// Month and department pickers and the export and import buttons shared by both reports.
function ReportHeader({ title, subtitle, month, onMonth, location, departments, department, onDepartment, children }: { title: string; subtitle: string; month: string; onMonth: (month: string) => void; location?: string; departments: string[]; department: string; onDepartment: (name: string) => void; children: React.ReactNode }) {
  return (
    <StaffPageHeader title={title} subtitle={`${subtitle} · ${monthName(month)}${location ? ` · ${location}` : ''}`}>
      <HeaderDate id="report-month" label="Month" type="month" value={month} onChange={onMonth} />
      <FilterSelect id="report-department" label="Department" value={department} onChange={onDepartment}>
        <option value="">All departments</option>
        {departments.map((name) => (
          <option key={name}>{name}</option>
        ))}
      </FilterSelect>
      {children}
    </StaffPageHeader>
  );
}

// The department filter of a report: the names found in its rows, and the rows of the chosen one. A month without the
// chosen department shows everybody again.
function useDepartmentFilter<T extends { user: { department?: string | null } }>(rows: T[]) {
  const [chosen, setDepartment] = useState('');
  const departments = [...new Set(rows.flatMap((row) => (row.user.department ? [row.user.department] : [])))].sort((a, b) => a.localeCompare(b));
  const department = departments.includes(chosen) ? chosen : '';
  return { departments, department, setDepartment, rows: department ? rows.filter((row) => row.user.department === department) : rows };
}

// The attendance report page.
export function AttendanceReportView() {
  const { info, can } = useBusinessSession();
  if (!info) return <LoadingState />;
  if (!can('attendance.viewStaff')) return <EmptyState message="You do not have access to the attendance report." />;
  const timezone = info.locations.find((l) => l.id === info.activeLocationId)?.timezone;
  return <AttendanceReportBody key={info.activeLocationId} startMonth={hotelToday(timezone).slice(0, 7)} canImport={can('attendance.review')} />;
}

// One month of attendance figures per employee.
function AttendanceReportBody({ startMonth, canImport }: { startMonth: string; canImport: boolean }) {
  const [month, setMonth] = useState(startMonth);
  const report = useApiQuery<AttendanceReport>('/attendance/report', { month });
  const data = report.data;
  const filter = useDepartmentFilter(data?.rows ?? []);
  return (
    <section className="flex flex-col gap-5">
      <ReportHeader title="Staff Attendance" subtitle="View and download staff attendance" month={month} onMonth={setMonth} location={data?.location.name} departments={filter.departments} department={filter.department} onDepartment={filter.setDepartment}>
        <DataTransferButtons kind="attendance" month={month} exportOnly={!canImport} onImported={report.reload} />
      </ReportHeader>
      <AttendanceTabs current="/attendance/manage/report" />
      {report.error ? <ErrorState error={report.error} onRetry={report.reload} /> : null}
      {report.loading && !data ? <LoadingState /> : null}
      {data && data.rows.length === 0 && <EmptyState message="No staff at this location." />}
      {data && data.rows.length > 0 && (
        <>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <AttendanceOverview rows={filter.rows} />
          <StatusSummary rows={filter.rows} />
        </div>
        <div className="flex flex-col">
        <PagedRows items={filter.rows}>
          {(pageRows) => (
            <div className="ui-table-wrap">
              <table className="ui-table" aria-label="Attendance report">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>ID</th>
                    <th>Present</th>
                    <th>Late</th>
                    <th>Incomplete</th>
                    <th>Leave</th>
                    <th>Absent</th>
                    <th>Hours</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((row) => (
                    <tr key={row.user.id}>
                      <td>
                        <PersonCell name={row.user.name}>
                          <span className="block text-[11px] font-normal text-slate-500">{row.user.department ?? titleCase(row.user.role)}</span>
                        </PersonCell>
                      </td>
                      <td>{row.user.employeeCode ?? '—'}</td>
                      <td className="tabular-nums">{row.presentDays}</td>
                      <td className="whitespace-nowrap tabular-nums">
                        {row.lateDays === 0 ? (
                          '—'
                        ) : (
                          <>
                            {hours(row.lateMinutes)}
                            <span className="block text-xs text-slate-500">{row.lateDays === 1 ? '1 day' : `${row.lateDays} days`}</span>
                          </>
                        )}
                      </td>
                      <td className="tabular-nums">{row.incompleteDays}</td>
                      <td className="tabular-nums">{row.leaveDays}</td>
                      <td className="tabular-nums">{row.absentDays}</td>
                      <td className="whitespace-nowrap tabular-nums">{hours(row.workingMinutes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </PagedRows>
        </div>
        <p className="m-0 text-xs text-slate-500">Present counts punched-out or corrected days; Late is the total time late, with the number of late days; incomplete days have a punch-in without a punch-out. Weekly days off are not tracked, so they appear as absent.</p>
        </>
      )}
    </section>
  );
}

// The salary report page.
export function SalaryReportView() {
  const { info, can } = useBusinessSession();
  if (!info) return <LoadingState />;
  if (!can('salary.manage')) return <EmptyState message="You do not have access to salary information." />;
  const timezone = info.locations.find((l) => l.id === info.activeLocationId)?.timezone;
  return <SalaryReportBody key={info.activeLocationId} startMonth={hotelToday(timezone).slice(0, 7)} />;
}

// One month of salaries per employee, finalized figures where a month is finalized.
function SalaryReportBody({ startMonth }: { startMonth: string }) {
  const [month, setMonth] = useState(startMonth);
  const report = useApiQuery<SalaryReport>('/salary', { period: month });
  const data = report.data;
  const filter = useDepartmentFilter(data?.rows ?? []);
  return (
    <section className="flex flex-col gap-5">
      <ReportHeader title="Salary" subtitle="View and download staff salaries" month={month} onMonth={setMonth} location={data?.location.name} departments={filter.departments} department={filter.department} onDepartment={filter.setDepartment}>
        <DataTransferButtons kind="salary" month={month} onImported={report.reload} />
      </ReportHeader>
      <SalaryTabs current="/salary/report" />
      {report.error ? <ErrorState error={report.error} onRetry={report.reload} /> : null}
      {report.loading && !data ? <LoadingState /> : null}
      {data && data.rows.length === 0 && <EmptyState message="No staff at this location." />}
      {data && data.rows.length > 0 && (
        <>
        <SalaryTotals rows={filter.rows} currency={data.currencyCode} />
        <SalaryCharts rows={filter.rows} currency={data.currencyCode} />
        <div className="flex flex-col">
        <PagedRows items={filter.rows}>
          {(pageRows) => (
            <div className="ui-table-wrap">
              <table className="ui-table" aria-label="Salary report">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Type</th>
                    <th>Base salary</th>
                    <th>Expected days</th>
                    <th>Present</th>
                    <th>Absent</th>
                    <th>Late</th>
                    <th>Late deduction</th>
                    <th>Incomplete</th>
                    <th>DA + allowance</th>
                    <th>Total deduction</th>
                    <th>Final payable</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((row) => {
                    const figures = row.statement ?? row.calculation;
                    return (
                      <tr key={row.user.id}>
                        <td>
                          <PersonCell name={row.user.name}>
                            <span className="block text-[11px] font-normal text-slate-500">{row.user.department ?? titleCase(row.user.role)}</span>
                          </PersonCell>
                        </td>
                        <td>{row.statement || row.settings ? SALARY_TYPE_LABELS[row.statement?.salaryType ?? row.settings!.salaryType] : '—'}</td>
                        <td className="whitespace-nowrap tabular-nums">{row.settings || row.statement ? formatMoney(row.statement?.baseSalary ?? row.settings!.baseSalary, data.currencyCode) : '—'}</td>
                        <td className="tabular-nums">{row.calculation?.expectedDays ?? '—'}</td>
                        <td className="tabular-nums">{row.statement?.presentDays ?? row.attendedDays}</td>
                        <td className="tabular-nums">{figures ? (row.statement?.absentDays ?? row.calculation!.absentDays) : '—'}</td>
                        <td className="tabular-nums">{row.statement?.lateDays ?? row.lateDays}</td>
                        <td className="whitespace-nowrap tabular-nums" data-testid="salary-late-deduction">
                          {figures ? formatMoney(figures.lateDeduction, data.currencyCode) : '—'}
                          {figures && lateRuleNote(row) ? <span className="block text-xs text-slate-500">{lateRuleNote(row)}</span> : null}
                        </td>
                        <td className="tabular-nums">{row.incompleteDays}</td>
                        <td className="whitespace-nowrap tabular-nums">{figures ? formatMoney(figures.additions, data.currencyCode) : '—'}</td>
                        <td className="whitespace-nowrap tabular-nums">{figures ? formatMoney(figures.totalDeduction, data.currencyCode) : '—'}</td>
                        <td className="whitespace-nowrap font-semibold tabular-nums">{figures ? formatMoney(figures.finalSalary, data.currencyCode) : '—'}</td>
                        <td>{!row.settings ? 'No salary set' : row.statement ? 'Finalized' : 'Not finalized'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </PagedRows>
        </div>
        </>
      )}
    </section>
  );
}
