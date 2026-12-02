// What a money box keeps from typed or pasted text (owner report 2026-12-02: pasting "13,450.00" into the checkout
// payment box did not work): thousands separators, spaces, and a currency sign or code (₹, Rs, INR) are dropped, so
// "₹13,450.00" becomes "13450.00". The server checks the amount again.
export function cleanMoney(value: string): string {
  return value.replace(/₹|\bRs\.?|\bINR\b/gi, '').replace(/[,\s]/g, '');
}
