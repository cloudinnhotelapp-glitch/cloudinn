// An amount in words for the printed invoice (owner request 2026-12-18, from the hotel's invoice template: "One Thousand
// Five Hundred and Seventy-Five Only"). Rupees use the Indian system (Thousand, Lakh, Crore) and paise; other currencies
// use Thousand, Million, Billion and cents as /100.

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

// 1-99, e.g. "Seventy-Five".
function belowHundred(n: number): string {
  if (n < 20) return ONES[n]!;
  return TENS[Math.floor(n / 10)]! + (n % 10 ? `-${ONES[n % 10]}` : '');
}

// 1-999, e.g. "Five Hundred and Seventy-Five".
function belowThousand(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (hundreds) parts.push(`${ONES[hundreds]} Hundred`);
  if (rest) parts.push(belowHundred(rest));
  return parts.join(' and ');
}

// A whole number in words ("Zero" for 0).
function wholeInWords(n: number, indian: boolean): string {
  if (n === 0) return 'Zero';
  const groups: Array<[number, string]> = indian
    ? [
        [10_000_000, 'Crore'],
        [100_000, 'Lakh'],
        [1_000, 'Thousand'],
      ]
    : [
        [1_000_000_000, 'Billion'],
        [1_000_000, 'Million'],
        [1_000, 'Thousand'],
      ];
  const parts: string[] = [];
  let rest = n;
  for (const [size, name] of groups) {
    const count = Math.floor(rest / size);
    if (count) {
      // Above 99 Crore the count itself is said in words (for example "One Hundred Crore").
      parts.push(`${wholeInWords(count, indian)} ${name}`);
      rest %= size;
    }
  }
  if (rest) parts.push(parts.length && rest < 100 ? `and ${belowThousand(rest)}` : belowThousand(rest));
  return parts.join(' ');
}

// The amount (a decimal string such as "1575.00") in words, ending in "Only".
export function amountInWords(amount: string, currencyCode: string): string {
  const cents = Math.round(Math.abs(Number(amount)) * 100);
  const whole = Math.floor(cents / 100);
  const fraction = cents % 100;
  const indian = currencyCode === 'INR';
  let words = wholeInWords(whole, indian);
  // With paise: "One Thousand and Fifty Rupees and Fifty Paise Only"; other currencies: "... and 50/100 Only".
  if (fraction) words += indian ? ` Rupees and ${belowHundred(fraction)} Paise` : ` and ${String(fraction).padStart(2, '0')}/100`;
  return `${Number(amount) < 0 ? 'Minus ' : ''}${words} Only`;
}
