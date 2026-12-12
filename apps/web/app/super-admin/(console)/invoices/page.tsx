// The Invoices menu was removed (owner request 2026-12-09: "no need seperate invoice menu invoice generate from
// subscription payment"): invoices are generated and listed with the payments on Subscriptions, so an old link lands there.
import { redirect } from 'next/navigation';

export default function Page() {
  redirect('/super-admin/subscriptions');
}
