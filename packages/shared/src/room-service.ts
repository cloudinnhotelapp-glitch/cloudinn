// QR room service (owner request 2026-12-24): restaurant menus, one common room service QR code per hotel, food orders
// placed by guests in house from their phone, and the Food Orders page. Business rule: guests never pay when ordering;
// an accepted order is added to the guest's room account and collected only at checkout.

/** Where a food order is. */
export const FOOD_ORDER_STATUSES = ['NEW', 'ACCEPTED', 'PREPARING', 'READY', 'DELIVERED', 'REJECTED', 'CANCELLED'] as const;
export type FoodOrderStatus = (typeof FOOD_ORDER_STATUSES)[number];

export const FOOD_ORDER_STATUS_LABELS: Readonly<Record<FoodOrderStatus, string>> = {
  NEW: 'New',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  READY: 'Ready',
  DELIVERED: 'Delivered',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
};

/** Veg or non-veg mark of a food item. */
export const FOOD_TYPES = ['VEG', 'NON_VEG'] as const;
export type FoodType = (typeof FOOD_TYPES)[number];
export const FOOD_TYPE_LABELS: Readonly<Record<FoodType, string>> = { VEG: 'Veg', NON_VEG: 'Non-Veg' };

/** The message a guest sees after placing an order (owner's wording). */
export const ROOM_SERVICE_PLACED_MESSAGE = 'Your food order has been placed successfully. The amount will be added to your room bill and payable during hotel checkout.';

/** The name of the common QR code. */
export const ROOM_SERVICE_QR_DEFAULT_NAME = 'Hotel Room Service';
/** The kind of the common QR code, as shown. */
export const ROOM_SERVICE_QR_TYPE_LABEL = 'Common Room Service QR';

export const FOOD_ITEM_MAX_PRICE = 100_000;
export const FOOD_ORDER_MAX_QUANTITY = 50;
export const FOOD_ORDER_MAX_LINES = 40;
export const FOOD_PREP_MAX_MINUTES = 600;
/** Hours a verified guest ordering session lasts (it also ends at checkout). */
export const GUEST_ORDER_SESSION_HOURS = 24;

/** The order number as shown: ORD-0001. */
export function foodOrderCode(orderNumber: number): string {
  return `ORD-${String(orderNumber).padStart(4, '0')}`;
}

/** The guest menu path of a QR token. */
export function roomServicePath(token: string): string {
  return `/room-service/${token}`;
}

/** The guest tracking path of an order. */
export function foodOrderTrackingPath(qrToken: string, trackingToken: string): string {
  return `/room-service/${qrToken}/orders/${trackingToken}`;
}

/** Staff actions on an order. */
export type FoodOrderAction = 'accept' | 'reject' | 'preparing' | 'ready' | 'delivered' | 'cancel';

export const FOOD_ORDER_ACTION_LABELS: Readonly<Record<FoodOrderAction, string>> = {
  accept: 'Accept',
  reject: 'Reject',
  preparing: 'Start preparing',
  ready: 'Mark ready',
  delivered: 'Mark delivered',
  cancel: 'Cancel order',
};

/** What staff may do with an order in a status (reject and cancel need a reason). */
export function foodOrderActions(status: FoodOrderStatus): FoodOrderAction[] {
  switch (status) {
    case 'NEW':
      return ['accept', 'reject'];
    case 'ACCEPTED':
      return ['preparing', 'ready', 'cancel'];
    case 'PREPARING':
      return ['ready', 'cancel'];
    case 'READY':
      return ['delivered', 'cancel'];
    default:
      return [];
  }
}

/** The status an action moves an order to. */
export const FOOD_ORDER_ACTION_STATUS: Readonly<Record<FoodOrderAction, FoodOrderStatus>> = {
  accept: 'ACCEPTED',
  reject: 'REJECTED',
  preparing: 'PREPARING',
  ready: 'READY',
  delivered: 'DELIVERED',
  cancel: 'CANCELLED',
};

/** How an order is paid: never at ordering; it goes on the room bill. */
export type FoodOrderPaymentStatus = 'NOT_CHARGED' | 'ON_ROOM_BILL' | 'BILLED' | 'VOIDED';
export const FOOD_ORDER_PAYMENT_LABELS: Readonly<Record<FoodOrderPaymentStatus, string>> = {
  NOT_CHARGED: 'Not charged',
  ON_ROOM_BILL: 'On room bill (pay at checkout)',
  BILLED: 'Billed at checkout',
  VOIDED: 'Charge removed',
};

// ---- Menu (staff) ----

export interface RestaurantOutletView {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  sortOrder: number;
}

export interface FoodCategoryView {
  id: string;
  outletId: string;
  name: string;
  description: string | null;
  imageId: string | null;
  imageUrl: string | null;
  sortOrder: number;
  isActive: boolean;
}

export interface FoodItemView {
  id: string;
  categoryId: string;
  outletId: string;
  name: string;
  description: string | null;
  imageId: string | null;
  imageUrl: string | null;
  price: string;
  taxRatePercent: string;
  foodType: FoodType;
  prepMinutes: number | null;
  isAvailable: boolean;
  isActive: boolean;
  allowInstructions: boolean;
  sortOrder: number;
}

export interface RoomServiceQrView {
  name: string;
  typeLabel: string;
  /** The full public address the QR code opens. */
  url: string;
  path: string;
  outletId: string | null;
  isActive: boolean;
  /** Business and location together (propertyLabel). */
  hotelName: string;
  businessName: string;
  locationName: string;
}

export interface RestaurantMenuAdmin {
  currencyCode: string;
  outlets: RestaurantOutletView[];
  categories: FoodCategoryView[];
  items: FoodItemView[];
  qr: RoomServiceQrView;
}

export interface FoodImageUpload {
  imageId: string;
  url: string;
}

// ---- Guest pages (public) ----

export interface PublicFoodItem {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  price: string;
  taxRatePercent: string;
  foodType: FoodType;
  prepMinutes: number | null;
  isAvailable: boolean;
  allowInstructions: boolean;
}

export interface PublicFoodCategory {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  items: PublicFoodItem[];
}

export interface PublicRoomServiceMenu {
  /** Business and location together (propertyLabel). */
  hotelName: string;
  businessName: string;
  locationName: string;
  logoUrl: string | null;
  outletName: string;
  currencyCode: string;
  categories: PublicFoodCategory[];
}

export interface RoomServiceSession {
  /** Kept by the guest's browser; sent with each order. */
  token: string;
  roomNumber: string;
  guestName: string;
  expiresAt: string;
}

export interface FoodOrderLineView {
  name: string;
  foodType: FoodType;
  quantity: number;
  unitPrice: string;
  taxRatePercent: string;
  amount: string;
  tax: string;
  instructions: string | null;
}

export interface FoodOrderEventView {
  status: FoodOrderStatus;
  note: string | null;
  actorName: string;
  createdAt: string;
}

/** What the guest's tracking page shows. */
export interface FoodOrderTracking {
  orderCode: string;
  status: FoodOrderStatus;
  statusReason: string | null;
  roomNumber: string;
  outletName: string;
  hotelName: string;
  businessName: string;
  locationName: string;
  currencyCode: string;
  items: FoodOrderLineView[];
  notes: string | null;
  subtotal: string;
  tax: string;
  total: string;
  createdAt: string;
  events: { status: FoodOrderStatus; createdAt: string }[];
}

export interface PlacedFoodOrder {
  orderCode: string;
  trackingToken: string;
  message: string;
  total: string;
}

// ---- Food Orders page (staff) ----

export interface FoodOrderView {
  id: string;
  orderCode: string;
  status: FoodOrderStatus;
  statusReason: string | null;
  createdAt: string;
  guestName: string;
  roomNumber: string;
  reservationNumber: string;
  outletId: string;
  outletName: string;
  items: FoodOrderLineView[];
  quantity: number;
  notes: string | null;
  subtotal: string;
  tax: string;
  total: string;
  paymentStatus: FoodOrderPaymentStatus;
  actions: FoodOrderAction[];
  events: FoodOrderEventView[];
}

export interface FoodOrderSummary {
  totalToday: number;
  new: number;
  accepted: number;
  preparing: number;
  ready: number;
  delivered: number;
  cancelled: number;
  rejected: number;
  /** Sales of today's orders that are not rejected or cancelled. */
  salesToday: string;
}

export interface FoodOrdersPage {
  currencyCode: string;
  summary: FoodOrderSummary;
  orders: FoodOrderView[];
  outlets: { id: string; name: string }[];
}

/** A real-time event sent to the Food Orders page and the receptionist dashboard. */
export interface FoodOrderLiveEvent {
  kind: 'created' | 'updated';
  orderId: string;
  orderCode: string;
  roomNumber: string;
  status: FoodOrderStatus;
  total: string;
  currencyCode: string;
  items: { name: string; quantity: number }[];
}
