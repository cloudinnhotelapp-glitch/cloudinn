// The Monthly Non-GST Statement was removed (owner request 2026-12-13 "remove monthly non gst report"); its old address opens Reports.
import { redirect } from 'next/navigation';

// Sends the old address to the Reports page.
export default function RemovedNonGstStatementPage() {
  redirect('/reports');
}
