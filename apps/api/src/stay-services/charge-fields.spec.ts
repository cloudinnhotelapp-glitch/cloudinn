// Unit tests for the Food & Services charge rules and their bill lines (owner request 2026-11-20).
import { Prisma } from '../generated/prisma/client.js';
import { draftBill, serviceChargeLine } from '../billing/billing-rules.js';
import { chargeFields } from './stay-services.service.js';

const D = (value: string) => new Prisma.Decimal(value);

describe('chargeFields', () => {
  // Proves a restaurant bill keeps its own tax, is one bill, and is not taxed again by the hotel.
  it('works out a restaurant bill', () => {
    const fields = chargeFields('RESTAURANT_BILL', { restaurantName: 'ABC', amount: '180.00', tax: '9.00', quantity: 5 });
    expect(fields).toMatchObject({ restaurantName: 'ABC', description: 'ABC', quantity: 1, isTaxable: false });
    expect([fields.amount.toFixed(2), fields.tax.toFixed(2), fields.total.toFixed(2)]).toEqual(['180.00', '9.00', '189.00']);
  });

  // Proves a food order multiplies the price by the quantity, and services are taxable hotel charges.
  it('works out food orders and services', () => {
    const order = chargeFields('FOOD_ORDER', { description: 'Dinner', quantity: 2, amount: '37.50' });
    expect([order.amount.toFixed(2), order.total.toFixed(2), order.isTaxable, order.restaurantName]).toEqual(['75.00', '75.00', true, null]);
    const transfer = chargeFields('SERVICE', { description: 'Airport Transfer', amount: '50' });
    expect([transfer.quantity, transfer.total.toFixed(2), transfer.billNumber]).toEqual([1, '50.00', null]);
  });

  // Proves missing names, zero amounts, and tax on hotel charges are refused with readable messages.
  it('refuses incomplete charges', () => {
    expect(() => chargeFields('RESTAURANT_BILL', { amount: '10' })).toThrow();
    expect(() => chargeFields('SERVICE', { description: 'Parking', amount: '0' })).toThrow();
    expect(() => chargeFields('FOOD_ORDER', { amount: '10' })).toThrow();
    expect(() => chargeFields('SERVICE', { description: 'Parking', amount: '10', tax: '1' })).toThrow();
    expect(() => chargeFields('SERVICE', { description: 'Parking', amount: '1000000', quantity: 2 })).toThrow();
  });
});

describe('Food & Services bill lines', () => {
  // Proves the bill line wording and that the hotel tax skips external restaurant bills.
  it('puts the charges on the bill with the right tax', () => {
    const line = serviceChargeLine({ type: 'RESTAURANT_BILL', restaurantName: 'ABC', billNumber: 'INV-1', description: 'Dinner', quantity: 1, unitAmount: D('180'), tax: D('9'), total: D('189'), isTaxable: false });
    expect([line.type, line.description, line.amount.toFixed(2), line.isTaxable]).toEqual(['RESTAURANT', 'Restaurant · ABC — Dinner (bill INV-1, incl. tax 9.00)', '189.00', false]);
    const room = { roomNumber: '101', roomTypeName: 'Deluxe', nightlyRate: D('1000'), extraBedRate: D('0'), extraBeds: 0, nights: 1, rateOverridden: false, rateOverrideReason: null };
    const bill = draftBill(room, [], D('10'), [
      { type: 'RESTAURANT_BILL', restaurantName: 'ABC', billNumber: null, description: 'ABC', quantity: 1, unitAmount: D('100'), tax: D('0'), total: D('100'), isTaxable: false },
      { type: 'FOOD_ORDER', restaurantName: null, billNumber: null, description: 'Lunch', quantity: 2, unitAmount: D('25'), tax: D('0'), total: D('50'), isTaxable: true },
    ]);
    // Taxable: 1000 + 50 = 1050 → 105.00; subtotal 1150; total 1255.
    expect([bill.subtotal.toFixed(2), bill.tax.toFixed(2), bill.total.toFixed(2)]).toEqual(['1150.00', '105.00', '1255.00']);
    expect(bill.lines.map((l) => l.description)).toEqual(['Room 101 · Deluxe (1 night)', 'Restaurant · ABC', 'Food · Lunch', 'Tax 10.00%']);
  });
});
