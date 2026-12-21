// The three figures above a list of salaries (owner reference 2026-12-21): the net salary of everybody listed, how many
// staff are listed, and the average. Each salary is the server's own figure; staff with no salary set are left out of the
// total and the average, and counted in a note.
import type { SalaryRow } from '@hms/shared';
import { formatMoney } from '@/features/reservations/reservation-format';
import { StatTile } from './staff-page';

// Adds up in the currency's smallest unit, so decimals never drift.
export function SalaryTotals({ rows, currency }: { rows: SalaryRow[]; currency: string }) {
  const amounts = rows.flatMap((row) => {
    const net = (row.statement ?? row.calculation)?.finalSalary;
    return net === undefined ? [] : [Math.round(Number(net) * 100)];
  });
  const sum = amounts.reduce((total, amount) => total + amount, 0);
  const money = (amount: number) => formatMoney((amount / 100).toFixed(2), currency);
  const unset = rows.length - amounts.length;
  return (
    <div role="group" aria-label="Salary figures" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <StatTile icon="payments" tone="green" value={money(sum)} label="Total net salary" />
      <StatTile icon="users" tone="blue" value={rows.length} label="Total staff" note={unset > 0 ? `${unset} without a salary` : undefined} />
      <StatTile icon="wallet" tone="violet" value={amounts.length > 0 ? money(Math.round(sum / amounts.length)) : '—'} label="Average net salary" />
    </div>
  );
}
