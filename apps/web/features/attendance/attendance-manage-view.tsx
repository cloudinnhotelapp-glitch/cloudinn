// Staff Attendance (/attendance/manage) for Admins and Managers, laid out like the owner's reference (2026-12-21): the days
// at the top right (today to start with), four figures, and one table of everybody's day (present, on duty, absent, on
// leave, or not in yet) with employee, location, and status filters. A row's menu opens the full record (hours, location,
// photos) or closes a forgotten check-in. Correction requests and leave days follow. No salary information appears here.
'use client';

import { useState } from 'react';
import { DateRangeField } from '@/components/ui/date-range-field';
import { PagedRows } from '@/components/ui/paged-rows';
import { ATTENDANCE_CORRECTION_LABELS, type AttendanceCorrectionSummary, type AttendanceManagement, type AttendanceRecordSummary } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass } from '@/components/ui/fields';
import { FormDrawer } from '@/components/ui/form-drawer';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { RowActions, type RowAction } from '@/components/ui/row-actions';
import { StatusBadge } from '@/components/ui/status-badge';
import { Panel } from '@/components/ui/summary-card';
import { useBusinessSession } from '@/features/business/business-session';
import { formatDay, hotelToday } from '@/features/reservations/reservation-format';
import { attendanceRate } from '@/features/staff-portal/attendance-charts';
import { FilterSelect, PersonCell, ResetFilters, StaffPageHeader, StatTile } from '@/features/staff-portal/staff-page';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, FormValidationError } from '@/lib/api-client';
import { formatClock, formatDuration, RecordCard } from './attendance-parts';
import { AttendanceTabs } from '@/features/staff-portal/page-tabs';

// How one person's day reads in the table, with the badge colour's status.
const DAY_STATUS = {
  PRESENT: { label: 'Present', tone: 'COMPLETED' },
  ON_DUTY: { label: 'On duty', tone: 'IN_PROGRESS' },
  NO_PUNCH_OUT: { label: 'No punch-out', tone: 'PENDING' },
  ABSENT: { label: 'Absent', tone: 'REJECTED' },
  LEAVE: { label: 'On leave', tone: 'ASSIGNED' },
  NOT_IN: { label: 'Not in yet', tone: 'NOT_CHECKED_IN' },
} as const;
type DayStatus = keyof typeof DAY_STATUS;

// One row of the table: a person on a day, with their attendance record when there is one.
interface DayRow {
  key: string;
  date: string;
  user: { id: string; name: string };
  status: DayStatus;
  record: AttendanceRecordSummary | null;
}

// Everybody's days in the range, latest first and by name within a day.
function dayRows(body: AttendanceManagement, today: string): DayRow[] {
  const rows: DayRow[] = [
    ...body.records.map((record) => ({ key: record.id, date: record.date, user: record.user, status: (record.checkOutAt ? 'PRESENT' : record.date < today ? 'NO_PUNCH_OUT' : 'ON_DUTY') as DayStatus, record })),
    ...body.absences.map(({ date, user }) => ({ key: `absent-${date}-${user.id}`, date, user, status: 'ABSENT' as const, record: null })),
    ...body.leaveDays.map((leave) => ({ key: leave.id, date: leave.date, user: leave.user, status: 'LEAVE' as const, record: null })),
    // An API that does not send this list yet simply shows nobody as "Not in yet".
    ...(body.notInToday ?? []).map((user) => ({ key: `not-in-${user.id}`, date: today, user, status: 'NOT_IN' as const, record: null })),
  ];
  return rows.sort((a, b) => b.date.localeCompare(a.date) || a.user.name.localeCompare(b.user.name));
}

// Waits for the session, then renders the page for the active location.
export function AttendanceManageView() {
  const { info, can } = useBusinessSession();
  if (!info) return <LoadingState />;
  if (!can('attendance.viewStaff')) return <EmptyState message="You do not have access to attendance management." />;
  const timezone = info.locations.find((location) => location.id === info.activeLocationId)?.timezone ?? 'UTC';
  return <Manage key={info.activeLocationId} activeLocationId={info.activeLocationId!} timezone={timezone} />;
}

// The management screen.
function Manage({ activeLocationId, timezone }: { activeLocationId: string; timezone: string }) {
  const { info, can } = useBusinessSession();
  const notify = useNotify();
  const today = hotelToday(timezone);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [userId, setUserId] = useState('');
  const [locationId, setLocationId] = useState(activeLocationId);
  const [status, setStatus] = useState<DayStatus | ''>('');
  const [viewing, setViewing] = useState<AttendanceRecordSummary | null>(null);
  const data = useApiQuery<AttendanceManagement>('/attendance/management', { from, to, userId, locationId });
  const queue = useApiQuery<AttendanceCorrectionSummary[]>('/attendance/corrections', { status: 'PENDING' });
  const [reviewing, setReviewing] = useState<{ request: AttendanceCorrectionSummary; decision: 'APPROVE' | 'REJECT' } | null>(null);
  const [note, setNote] = useState('');
  const [closing, setClosing] = useState<AttendanceRecordSummary | null>(null);
  const [reason, setReason] = useState('');
  const [closeTime, setCloseTime] = useState('');
  const [addingLeave, setAddingLeave] = useState(false);
  const [leaveUser, setLeaveUser] = useState('');
  const [leaveDate, setLeaveDate] = useState(today);
  // Manual entry of attendance, Admins and Managers only (owner request 2026-12-22 "Attendance manual entry only admin & manager").
  const [manual, setManual] = useState(false);
  const [manualUser, setManualUser] = useState('');
  const [manualDate, setManualDate] = useState(today);
  const [manualIn, setManualIn] = useState('');
  const [manualOut, setManualOut] = useState('');
  const [manualReason, setManualReason] = useState('');
  const body = data.data;
  const onActiveLocation = locationId === activeLocationId;
  const singleDay = from === to;
  const rows = body ? dayRows(body, today) : [];
  const shown = status ? rows.filter((row) => row.status === status) : rows;
  const people = new Map(body?.staff.map((user) => [user.id, user]));
  // The figures: people on one day, or days of attendance over a longer range. Before today ends nobody counts as absent.
  const present = rows.filter((row) => row.record !== null).length;
  const absent = rows.filter((row) => row.status === 'ABSENT').length;
  const notIn = rows.filter((row) => row.status === 'NOT_IN').length;
  const isToday = singleDay && from === today;
  const missing = isToday ? notIn : absent;
  const rate = attendanceRate(present, missing);
  // Late arrivals among the days worked (owner request 2026-12-22 "display present absent late").
  const late = rows.filter((row) => row.record?.late).length;

  // Sets the first or last day, moving the other one along so the range never runs backwards.
  function chooseFrom(date: string) {
    setFrom(date);
    if (to < date) setTo(date);
  }
  function chooseTo(date: string) {
    setTo(date);
    if (from > date) setFrom(date);
  }

  // Opens the popup that closes a forgotten check-in; only at the active location, for those who manage attendance.
  const canClose = can('attendance.manage') && onActiveLocation;
  function askToClose(record: AttendanceRecordSummary) {
    setViewing(null);
    setReason('');
    setCloseTime('');
    setClosing(record);
  }

  // Reloads everything after a change.
  function reload() {
    data.reload();
    queue.reload();
  }

  // Sends the reviewer's decision.
  async function review() {
    if (!reviewing) return;
    if (reviewing.decision === 'REJECT' && !note.trim()) throw new FormValidationError(['Enter a note explaining the rejection.']);
    await apiRequest('POST', `/attendance/corrections/${reviewing.request.id}/review`, { body: { decision: reviewing.decision, ...(note.trim() ? { note: note.trim() } : {}) } });
    notify(reviewing.decision === 'APPROVE' ? 'Correction approved.' : 'Correction rejected.');
    reload();
  }

  // Closes the chosen forgotten check-in.
  async function close() {
    if (!closing) return;
    const problems: string[] = [];
    if (!closeTime) problems.push('Enter the time the staff member actually left.');
    if (reason.trim().length < 5) problems.push('Enter a reason of at least 5 characters.');
    if (problems.length > 0) throw new FormValidationError(problems);
    await apiRequest('POST', `/attendance/records/${closing.id}/close`, { body: { reason: reason.trim(), checkOut: closeTime } });
    notify('Punch-in closed.');
    reload();
  }

  // Enters attendance by hand for a staff member (not for yourself); recorded in the audit log.
  const canEnter = can('attendance.review') && onActiveLocation;
  function openManual() {
    setManualUser('');
    setManualDate(today);
    setManualIn('');
    setManualOut('');
    setManualReason('');
    setManual(true);
  }
  async function addManual() {
    const problems: string[] = [];
    if (!manualUser) problems.push('Choose a staff member.');
    if (!manualIn) problems.push('Enter the punch-in time.');
    if (!manualOut && manualDate < today) problems.push('Enter the punch-out time for a past day.');
    if (manualReason.trim().length < 5) problems.push('Enter a reason of at least 5 characters.');
    if (problems.length > 0) throw new FormValidationError(problems);
    await apiRequest('POST', '/attendance/records/manual', { body: { userId: manualUser, date: manualDate, checkIn: manualIn, ...(manualOut ? { checkOut: manualOut } : {}), reason: manualReason.trim() } });
    notify('Attendance added.');
    reload();
  }

  // Records an approved leave day.
  async function addLeave() {
    if (!leaveUser) throw new FormValidationError(['Choose a staff member.']);
    await apiRequest('POST', '/attendance/leave-days', { body: { userId: leaveUser, date: leaveDate } });
    notify('Leave day recorded.');
    reload();
  }

  return (
    <section className="flex flex-col gap-5">
      <StaffPageHeader title="Staff Attendance" subtitle="Track daily staff attendance">
        {/* One date range field (owner request 2026-12-23; separate From / To dates before); both ends are always set. */}
        <DateRangeField
          idBase="manage"
          label="Dates"
          inlineLabel
          value={{ from, to }}
          onChange={(range) => {
            if (range.from && range.to) {
              setFrom(range.from);
              setTo(range.to);
            } else if (range.from) chooseFrom(range.from);
            else if (range.to) chooseTo(range.to);
          }}
          align="end"
          buttonClassName="w-[16rem]"
        />
        {canEnter && (
          <Button className="min-h-10" onClick={openManual}>
            <Icon name="plus" className="h-4 w-4" />
            Add attendance
          </Button>
        )}
      </StaffPageHeader>
      <AttendanceTabs current="/attendance/manage" />

      {data.error ? <ErrorState error={data.error} onRetry={data.reload} /> : null}
      {data.loading && !body ? <LoadingState /> : null}

      {body && (
        <>
          <div role="group" aria-label="Attendance figures" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <StatTile icon="users" tone="blue" value={userId ? 1 : body.staff.length} label="Total staff" />
            <StatTile icon="checkCircle" tone="green" value={present} label={singleDay ? 'Present' : 'Present days'} />
            {/* Present, Absent and Late (owner request 2026-12-22 "display present absent late"). Today nobody is absent yet, so
                the people not punched in yet are counted, with a note saying so. */}
            <StatTile icon="close" tone="red" value={missing} label={singleDay ? 'Absent' : 'Absent days'} {...(isToday ? { note: 'Not in yet' } : {})} />
            <StatTile icon="schedule" tone="orange" value={late} label={singleDay ? 'Late' : 'Late days'} />
            <StatTile icon="calendarCheck" tone="violet" value={rate === null ? '—' : `${rate}%`} label="Attendance rate" />
          </div>

          <div className="ui-list-panel">
            <div role="search" aria-label="Filter attendance" className="flex flex-wrap items-center gap-2">
              <FilterSelect id="manage-user" label="Employee" value={userId} onChange={setUserId}>
                <option value="">All employees</option>
                {body.staff.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                  </option>
                ))}
              </FilterSelect>
              <FilterSelect
                id="manage-location"
                label="Attendance location"
                value={locationId}
                onChange={(id) => {
                  setLocationId(id);
                  setUserId('');
                }}
              >
                {info?.locations.map((location) => (
                  <option key={location.id} value={location.id}>
                    {location.name}
                  </option>
                ))}
              </FilterSelect>
              <FilterSelect id="manage-status" label="Attendance status" value={status} onChange={(value) => setStatus(value as DayStatus | '')}>
                <option value="">All status</option>
                {(Object.keys(DAY_STATUS) as DayStatus[]).map((key) => (
                  <option key={key} value={key}>
                    {DAY_STATUS[key].label}
                  </option>
                ))}
              </FilterSelect>
              <ResetFilters
                disabled={!userId && !status && onActiveLocation}
                onReset={() => {
                  setUserId('');
                  setStatus('');
                  setLocationId(activeLocationId);
                }}
              />
            </div>
            {shown.length === 0 && <EmptyState message={rows.length === 0 ? 'No attendance in this period.' : 'Nothing matches this status.'} />}
            {shown.length > 0 && (
              <PagedRows items={shown}>
                {(pageRows) => (
                  <div className="ui-table-wrap relative">
                    <table className="ui-table" aria-label="Staff attendance">
                      <thead>
                        <tr>
                          <th>Staff ID</th>
                          <th>Name</th>
                          <th>Department</th>
                          <th>Date</th>
                          <th>Punch-in</th>
                          <th>Punch-out</th>
                          <th>Hours</th>
                          <th>Status</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pageRows.map(({ key, date, user, status: dayStatus, record }) => {
                          const actions: RowAction[] = [];
                          if (record) actions.push({ label: 'View details', icon: 'eye', tone: 'blue', onSelect: () => setViewing(record) });
                          if (record && !record.checkOutAt && canClose) actions.push({ label: 'Close punch-in', icon: 'schedule', tone: 'amber', onSelect: () => askToClose(record) });
                          return (
                            <tr key={key}>
                              <td className="whitespace-nowrap">{people.get(user.id)?.employeeCode ?? '—'}</td>
                              <td>
                                <PersonCell name={user.name} />
                              </td>
                              <td>{people.get(user.id)?.department ?? '—'}</td>
                              <td className="whitespace-nowrap">{formatDay(date)}</td>
                              <td className="whitespace-nowrap tabular-nums">{record ? formatClock(record.checkInAt, timezone) : '—'}</td>
                              <td className="whitespace-nowrap tabular-nums">{record?.checkOutAt ? formatClock(record.checkOutAt, timezone) : '—'}</td>
                              <td className="whitespace-nowrap tabular-nums">{record && record.workingMinutes !== null ? formatDuration(record.workingMinutes) : '—'}</td>
                              <td>
                                <div className="flex flex-wrap gap-1">
                                  <StatusBadge status={DAY_STATUS[dayStatus].tone} label={DAY_STATUS[dayStatus].label} />
                                  {record?.late && <StatusBadge status="LATE" label={`Late ${record.lateMinutes}m`} />}
                                </div>
                              </td>
                              <td>{actions.length > 0 ? <RowActions label={`Actions for ${user.name}, ${formatDay(date)}`} actions={actions} /> : <span aria-hidden="true">—</span>}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </PagedRows>
            )}
          </div>
          <p className="m-0 text-xs text-slate-500">Absent is a past day with no attendance and no approved leave. Weekly days off are not tracked, so they count as absent too.</p>
        </>
      )}

      {can('attendance.review') && (
        <Panel title="Pending Corrections" icon="clipboard">
          {queue.data && queue.data.length === 0 && <p className="m-0 text-sm text-slate-500">No requests are waiting at your active location.</p>}
          <PagedRows items={queue.data ?? []}>
            {(pageRows) => (
              <ul aria-label="Pending corrections" className="m-0 grid list-none grid-cols-1 gap-3 p-0 lg:grid-cols-2">
                {pageRows.map((request) => (
                  <li key={request.id} className="flex flex-col gap-1 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">
                    <span className="font-semibold text-slate-900 dark:text-white">{request.user.name}</span>
                    <span className="text-xs text-slate-500">
                      {formatDay(request.date)} · {ATTENDANCE_CORRECTION_LABELS[request.type]} · {formatClock(request.requestedCheckInAt, timezone)} – {formatClock(request.requestedCheckOutAt, timezone)}
                    </span>
                    <span className="text-slate-700 dark:text-slate-200">{request.reason}</span>
                    {request.user.id === info?.user.id ? (
                      <span className="text-xs text-slate-500">Another reviewer must decide your own request.</span>
                    ) : (
                      <div className="mt-1 flex gap-2">
                        <Button size="sm" aria-label={`Approve correction for ${request.user.name}`} onClick={() => { setNote(''); setReviewing({ request, decision: 'APPROVE' }); }}>
                          Approve
                        </Button>
                        <Button variant="secondary" size="sm" aria-label={`Reject correction for ${request.user.name}`} onClick={() => { setNote(''); setReviewing({ request, decision: 'REJECT' }); }}>
                          Reject
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </PagedRows>
        </Panel>
      )}

      {body && (
        <>
          {can('attendance.review') && onActiveLocation && (
            <Panel
              title="Approved Leave"
              icon="calendarCheck"
              action={
                <Button variant="secondary" size="sm" onClick={() => setAddingLeave(true)}>
                  Add leave day
                </Button>
              }
            >
              {body.leaveDays.length === 0 && <p className="m-0 text-sm text-slate-500">No leave days in this period.</p>}
              <PagedRows items={body.leaveDays}>
                {(pageRows) => (
                  <ul aria-label="Leave days" className="m-0 flex list-none flex-col gap-2 p-0">
                    {pageRows.map((leave) => (
                      <li key={leave.id} className="text-sm text-slate-700 dark:text-slate-200">
                        {leave.user.name} · {formatDay(leave.date)}
                      </li>
                    ))}
                  </ul>
                )}
              </PagedRows>
            </Panel>
          )}
        </>
      )}

      <FormDrawer open={viewing !== null} title={viewing ? `Attendance of ${viewing.user.name}` : 'Attendance'} onClose={() => setViewing(null)}>
        {viewing && (
          <ul aria-label="Attendance record" className="m-0 list-none p-0">
            <RecordCard record={viewing} timezone={timezone} showName onClose={canClose ? askToClose : undefined} />
          </ul>
        )}
      </FormDrawer>
      <ConfirmDialog open={reviewing !== null} title={reviewing?.decision === 'APPROVE' ? 'Approve correction' : 'Reject correction'} description={reviewing ? `${reviewing.request.user.name}, ${formatDay(reviewing.request.date)}. This is recorded in the audit log.` : ''} confirmLabel={reviewing?.decision === 'APPROVE' ? 'Approve' : 'Reject'} onConfirm={review} onClose={() => setReviewing(null)}>
        <Field id="review-note" label={reviewing?.decision === 'REJECT' ? 'Note' : 'Note (optional)'}>
          <input id="review-note" className={inputClass} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </ConfirmDialog>
      <ConfirmDialog open={closing !== null} title="Close punch-in" description={closing ? `Close the open punch-in of ${closing.user.name} on ${formatDay(closing.date)}. Enter the time they actually left; it is recorded as the punch-out.` : ''} confirmLabel="Close punch-in" onConfirm={close} onClose={() => setClosing(null)}>
        <div className="flex flex-col gap-3">
          <Field id="attendance-close-time" label="Punch-out time (hotel time)">
            <input id="attendance-close-time" type="time" className={inputClass} value={closeTime} onChange={(e) => setCloseTime(e.target.value)} />
          </Field>
          <Field id="attendance-close-reason" label="Reason">
            <input id="attendance-close-reason" className={inputClass} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </div>
      </ConfirmDialog>
      <ConfirmDialog open={addingLeave} title="Add leave day" confirmLabel="Add leave day" onConfirm={addLeave} onClose={() => setAddingLeave(false)}>
        <div className="flex flex-col gap-3">
          <Field id="leave-user" label="Employee">
            <select id="leave-user" className={inputClass} value={leaveUser} onChange={(e) => setLeaveUser(e.target.value)}>
              <option value="">Choose…</option>
              {body?.staff.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id="leave-date" label="Date">
            <input id="leave-date" type="date" className={inputClass} value={leaveDate} onChange={(e) => e.target.value && setLeaveDate(e.target.value)} />
          </Field>
        </div>
      </ConfirmDialog>
      <ConfirmDialog open={manual} title="Add attendance" description="Enter attendance for a staff member by hand. No photo or location check is made; it is marked as a manual entry and recorded in the audit log." confirmLabel="Add attendance" onConfirm={addManual} onClose={() => setManual(false)}>
        <div className="flex flex-col gap-3">
          <Field id="manual-user" label="Employee">
            <select id="manual-user" className={inputClass} value={manualUser} onChange={(e) => setManualUser(e.target.value)}>
              <option value="">Choose…</option>
              {body?.staff.filter((user) => user.id !== info?.user.id).map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id="manual-date" label="Date">
            <input id="manual-date" type="date" max={today} className={inputClass} value={manualDate} onChange={(e) => e.target.value && setManualDate(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field id="manual-in" label="Punch-in time">
              <input id="manual-in" type="time" className={inputClass} value={manualIn} onChange={(e) => setManualIn(e.target.value)} />
            </Field>
            <Field id="manual-out" label={manualDate < today ? 'Punch-out time' : 'Punch-out time (optional)'}>
              <input id="manual-out" type="time" className={inputClass} value={manualOut} onChange={(e) => setManualOut(e.target.value)} />
            </Field>
          </div>
          <Field id="manual-reason" label="Reason">
            <input id="manual-reason" className={inputClass} maxLength={500} value={manualReason} onChange={(e) => setManualReason(e.target.value)} />
          </Field>
        </div>
      </ConfirmDialog>
    </section>
  );
}
