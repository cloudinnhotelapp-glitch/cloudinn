// Food & Services added to a guest's stay (owner request 2026-11-20): external restaurant bills, food orders, and other
// services. They are unpaid on the room until checkout, which puts them on the stay's bill with the room charges.

export const STAY_SERVICE_CHARGE_TYPES = ['RESTAURANT_BILL', 'FOOD_ORDER', 'SERVICE'] as const;
export type StayServiceChargeType = (typeof STAY_SERVICE_CHARGE_TYPES)[number];

export const STAY_SERVICE_CHARGE_TYPE_LABELS: Readonly<Record<StayServiceChargeType, string>> = {
  RESTAURANT_BILL: 'Restaurant',
  FOOD_ORDER: 'Food order',
  SERVICE: 'Service',
};

export const STAY_SERVICE_CHARGE_STATUSES = ['UNPAID', 'BILLED', 'VOIDED'] as const;
export type StayServiceChargeStatus = (typeof STAY_SERVICE_CHARGE_STATUSES)[number];

export const STAY_SERVICE_CHARGE_STATUS_LABELS: Readonly<Record<StayServiceChargeStatus, string>> = {
  UNPAID: 'Unpaid',
  BILLED: 'Billed',
  VOIDED: 'Voided',
};

// Service names offered as suggestions; any name may be typed.
export const SERVICE_NAME_SUGGESTIONS = ['Airport Transfer', 'Laundry', 'Extra Bed', 'Late Checkout', 'Room Service', 'Breakfast', 'Parking', 'Other'] as const;

// Largest amount and quantity accepted for one charge.
export const SERVICE_CHARGE_MAX_AMOUNT = 1_000_000;
export const SERVICE_CHARGE_MAX_QUANTITY = 1000;

// One Food & Services charge of a stay.
export interface StayServiceChargeView {
  id: string;
  type: StayServiceChargeType;
  status: StayServiceChargeStatus;
  restaurantName: string | null;
  /** The restaurant's own bill number (external bills). */
  billNumber: string | null;
  /** The restaurant bill's date ("YYYY-MM-DD"). */
  billDate: string | null;
  description: string;
  quantity: number;
  unitAmount: string;
  /** quantity × unit amount, before tax. */
  amount: string;
  /** The external restaurant's tax ("0.00" otherwise). */
  tax: string;
  /** amount + tax: what is added to the room. */
  total: string;
  /** True when the hotel's tax is added on the bill (food orders and services). */
  isTaxable: boolean;
  notes: string | null;
  createdBy: string;
  createdAt: string;
  updatedBy: string | null;
  updatedAt: string;
  voidedBy: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  /** The hotel bill the charge was put on at checkout. */
  hotelBillNumber: string | null;
}

// The Food & Services section of a stay.
export interface StayServicesPanel {
  stayId: string;
  roomNumber: string;
  guestName: string;
  currencyCode: string;
  /** True while the guest is in house (charges can be added, edited, and voided). */
  editable: boolean;
  allowed: { add: boolean; edit: boolean; void: boolean };
  charges: StayServiceChargeView[];
  /** Sum of the unpaid charges' totals (before the hotel's tax on food orders and services). */
  unpaidTotal: string;
}
