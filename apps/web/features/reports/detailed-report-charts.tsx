// The charts above the tables of a detailed report (owner request 2026-12-21): Revenue, Monthly GST Statement, Guest Rate
// Report, and Expense Report. They are worked out from the report's own tables, found by the tables' and columns' names, so
// charts and tables always agree; a chart whose table or column is missing is left out.
'use client';

import type { DetailedReport, ReportSection } from '@hms/shared';
import { formatMoney } from '@/features/reservations/reservation-format';
import { BarChart, ChartCard, compactNumber, DayChart, PieChart, type Slice } from './charts';

// Amounts are added up in the currency's smallest unit, so decimals never drift.
const cents = (value: string | undefined) => Math.round(Number(value || 0) * 100);

// A table by its title.
const table = (report: DetailedReport, title: string): ReportSection | undefined => report.sections.find((section) => section.title === title);

// Reads one column of a row (or of the totals) by the column's name.
function reader(section: ReportSection, label: string): (row: string[] | null) => string {
  const index = section.columns.findIndex((column) => column.label === label);
  return (row) => (index < 0 ? '' : (row?.[index] ?? ''));
}

// Every day of the report up to today (days still to come have nothing to show).
function daysOf(report: DetailedReport, today: string): string[] {
  const last = report.to > today && report.from <= today ? today : report.to;
  const days: string[] = [];
  for (let time = Date.parse(`${report.from}T00:00:00Z`); time <= Date.parse(`${last}T00:00:00Z`); time += 86_400_000) days.push(new Date(time).toISOString().slice(0, 10));
  return days;
}

// A table's amounts added up by the value of another column, largest first.
function sumBy(section: ReportSection, by: string, amount: string): Map<string, number> {
  const name = reader(section, by);
  const value = reader(section, amount);
  const sums = new Map<string, number>();
  for (const row of section.rows) sums.set(name(row), (sums.get(name(row)) ?? 0) + cents(value(row)));
  return new Map([...sums].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
}

const slicesOf = (sums: Map<string, number>, label = (name: string) => name): Slice[] => [...sums].map(([name, value]) => ({ label: label(name), value: value / 100 }));

export function DetailedReportCharts({ report, today }: { report: DetailedReport; today: string }) {
  const currency = report.location.currencyCode;
  const money = (value: number) => formatMoney(value.toFixed(2), currency);
  const short = (value: number) => compactNumber(value, currency);
  const pie = { format: money, center: short };
  const days = daysOf(report, today);
  // One amount per day, zero for a day without rows.
  const byDay = (section: ReportSection, amount: string) => {
    const sums = sumBy(section, 'Date', amount);
    return days.map((day) => (sums.get(day) ?? 0) / 100);
  };

  if (report.kind === 'revenue') {
    const daily = table(report, 'Day by day');
    if (!daily) return null;
    const total = (label: string) => cents(reader(daily, label)(daily.totals)) / 100;
    return (
      <div className="grid gap-5 lg:grid-cols-3">
        <ChartCard title="Net revenue and payments collected" className="lg:col-span-2">
          <DayChart days={days} series={[{ name: 'Net revenue', values: byDay(daily, 'Net revenue') }, { name: 'Collected', values: byDay(daily, 'Collected') }]} format={money} axis={short} empty="No bills or payments in this range." />
        </ChartCard>
        <ChartCard title="What was billed">
          <PieChart label="Billed amounts by kind" slices={[{ label: 'Room charges', value: total('Room charges') }, { label: 'Food & services', value: total('Food & services') }, { label: 'Other charges', value: total('Other charges') }, { label: 'Tax', value: total('Tax') }, { label: 'Discounts', value: total('Discounts') }]} caption="Total billed" empty="Nothing was billed in this range." {...pie} />
        </ChartCard>
      </div>
    );
  }

  if (report.kind === 'gst-statement') {
    const bills = table(report, 'Bills with GST');
    const rates = table(report, 'By GST rate');
    if (!bills || !rates) return null;
    return (
      <div className="grid gap-5 lg:grid-cols-3">
        <ChartCard title="GST billed each day" className="lg:col-span-2">
          <DayChart kind="column" days={days} series={[{ name: 'Total GST', values: byDay(bills, 'Total GST') }]} format={money} axis={short} empty="No bills with GST in this month." />
        </ChartCard>
        <ChartCard title="GST by rate">
          <PieChart label="Total GST by rate" slices={slicesOf(sumBy(rates, 'GST %', 'Total GST'), (rate) => (/^\d/.test(rate) ? `${Number(rate)}% GST` : rate))} caption="Total GST" empty="No bills with GST in this month." {...pie} />
        </ChartCard>
      </div>
    );
  }

  if (report.kind === 'guest-rates') {
    const rows = table(report, 'Rates by booking');
    if (!rows) return null;
    // The average of the bookings' nightly rates; hourly bookings have no standard rate and are left out.
    const type = reader(rows, 'Room type');
    const standard = reader(rows, 'Standard rate');
    const given = reader(rows, 'Rate given');
    const averages = new Map<string, { count: number; standard: number; given: number }>();
    for (const row of rows.rows) {
      if (standard(row) === '') continue;
      const entry = averages.get(type(row)) ?? { count: 0, standard: 0, given: 0 };
      averages.set(type(row), { count: entry.count + 1, standard: entry.standard + cents(standard(row)), given: entry.given + cents(given(row)) });
    }
    return (
      <div className="grid gap-5 lg:grid-cols-3">
        <ChartCard title="Average rate given and standard rate" className="lg:col-span-2">
          <BarChart label="Average rates by room type" names={['Rate given', 'Standard rate']} items={[...averages].map(([label, entry]) => ({ label, values: [entry.given / entry.count / 100, entry.standard / entry.count / 100] })).sort((a, b) => b.values[0]! - a.values[0]!)} format={money} empty="No nightly bookings arrive in this range." />
        </ChartCard>
        <ChartCard title="Room value by type">
          <PieChart label="Room value by room type" slices={slicesOf(sumBy(rows, 'Room type', 'Room value'))} caption="Room value" empty="No bookings arrive in this range." {...pie} />
        </ChartCard>
      </div>
    );
  }

  const expenses = table(report, 'Expenses');
  const types = table(report, 'By expense type');
  const methods = table(report, 'By payment method');
  if (!expenses || !types || !methods) return null;
  const none = 'No expenses in this range.';
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <ChartCard title="Paid out each day" className="lg:col-span-2">
        <DayChart kind="column" days={days} series={[{ name: 'Paid out', values: byDay(expenses, 'Total') }]} format={money} axis={short} empty={none} />
      </ChartCard>
      <ChartCard title="Expenses by type">
        <PieChart label="Paid out by expense type" slices={slicesOf(sumBy(types, 'Expense type', 'Total'))} caption="Paid out" empty={none} {...pie} />
      </ChartCard>
      <ChartCard title="Expenses by method">
        <PieChart label="Paid out by payment method" slices={slicesOf(sumBy(methods, 'Method', 'Total'))} caption="Paid out" empty={none} {...pie} />
      </ChartCard>
    </div>
  );
}
