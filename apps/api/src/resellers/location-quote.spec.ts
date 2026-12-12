// Unit tests for the per-location price, GST, and quote rules shared by the API and the web app (owner request 2026-12-11).
import { addMoney, isLocationQuote, locationPrice, locationQuote, sumMoney, taxOn } from '@hms/shared';

const price = { id: 'p1', currency: 'INR' as const, plan: 'YEARLY' as const, pricePerLocation: '12000.00' };
const percent = { commissionType: 'PERCENTAGE' as const, commissionValue: '10.00', fixedCurrency: null, commissionBasis: 'EVERY_PAYMENT' as const, renewalCommissionValue: '5.00' };

describe('per-location pricing', () => {
  it('adds GST on top of the amount, rounded half up to the cent, and none when GST is off', () => {
    expect(taxOn('12000.00', 'CGST_SGST', '18.00')).toBe('2160.00');
    expect(taxOn('999.99', 'IGST', '18')).toBe('180.00');
    expect(taxOn('0.25', 'IGST', '18')).toBe('0.05');
    expect(taxOn('12000.00', 'NONE', '18.00')).toBe('0.00');
    expect(locationPrice('12000', 'CGST_SGST', '18')).toEqual({ amount: '12000.00', taxAmount: '2160.00', total: '14160.00' });
  });

  it('quotes locations × price per location, each priced like its own subscription, with commission before GST', () => {
    const quote = locationQuote(price, 3, { taxMode: 'CGST_SGST', taxPercent: '18' }, percent);
    expect(quote).toMatchObject({ basis: 'PER_LOCATION', locations: 3, pricePerLocation: '12000.00', perLocation: { amount: '12000.00', taxAmount: '2160.00', total: '14160.00' }, subtotal: '36000.00', taxAmount: '6480.00', total: '42480.00', taxPercent: '18.00' });
    expect(quote.commission).toMatchObject({ amount: '3600.00', currency: 'INR' });
    // The quote's total is exactly the sum of the location totals (no rounding drift).
    const odd = locationQuote({ ...price, pricePerLocation: '999.99' }, 7, { taxMode: 'IGST', taxPercent: '18' }, null);
    expect(odd.total).toBe(sumMoney(Array.from({ length: 7 }, () => odd.perLocation.total)));
    expect(odd.commission).toBeNull();
  });

  it('gives a fixed commission per location in its own currency, and no GST when off', () => {
    const quote = locationQuote(price, 2, { taxMode: 'NONE', taxPercent: '18' }, { commissionType: 'FIXED', commissionValue: '2500', fixedCurrency: 'USD', commissionBasis: 'FIRST_PAYMENT' });
    expect(quote).toMatchObject({ taxPercent: '0.00', taxAmount: '0.00', total: '24000.00', commission: { amount: '5000.00', currency: 'USD' } });
  });

  it('tells per-location quotes from older room-based ones, and adds money exactly', () => {
    expect(isLocationQuote(locationQuote(price, 1, { taxMode: 'NONE', taxPercent: '0' }, null))).toBe(true);
    expect(isLocationQuote({ amount: '12000.00', totalRooms: 10 })).toBe(false);
    expect(isLocationQuote(null)).toBe(false);
    expect(addMoney('0.10', '0.20')).toBe('0.30');
    expect(addMoney('-1200.00', '200.5')).toBe('-999.50');
    expect(sumMoney([])).toBe('0.00');
  });
});
