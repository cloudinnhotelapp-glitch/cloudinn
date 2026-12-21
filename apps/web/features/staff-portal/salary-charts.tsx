// The charts of the Salary Report (owner request 2026-12-21): the net salary by department, and each person's net salary
// beside what was deducted. Drawn from the report's own rows, so they follow its month and department; the table below has
// the exact figures. Staff with no salary set are left out.
import type { SalaryRow } from '@hms/shared';
import { formatMoney } from '@/features/reservations/reservation-format';
import { BarChart, ChartCard, compactNumber, PieChart } from '@/features/reports/charts';

export function SalaryCharts({ rows, currency }: { rows: SalaryRow[]; currency: string }) {
  const staff = rows.flatMap((row) => {
    const figures = row.statement ?? row.calculation;
    return figures ? [{ id: row.user.id, name: row.user.name, department: row.user.department ?? 'No department', net: Number(figures.finalSalary), deducted: Number(figures.totalDeduction) }] : [];
  });
  const departments = new Map<string, number>();
  for (const person of staff) departments.set(person.department, (departments.get(person.department) ?? 0) + Math.round(person.net * 100));
  const money = (value: number) => formatMoney(value.toFixed(2), currency);
  const empty = 'No salary is set for these staff yet.';
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <ChartCard title="Net salary and deductions" className="lg:col-span-2">
        <BarChart label="Net salary and deductions by staff" names={['Net salary', 'Deductions']} items={[...staff].sort((a, b) => b.net - a.net || a.name.localeCompare(b.name)).map((person) => ({ label: person.name, values: [person.net, person.deducted] }))} format={money} empty={empty} />
      </ChartCard>
      <ChartCard title="Net salary by department">
        <PieChart label="Net salary by department" slices={[...departments].sort((a, b) => a[0].localeCompare(b[0])).map(([label, value]) => ({ label, value: value / 100 }))} format={money} center={(value) => compactNumber(value, currency)} caption="Net salary" empty={empty} />
      </ChartCard>
    </div>
  );
}
