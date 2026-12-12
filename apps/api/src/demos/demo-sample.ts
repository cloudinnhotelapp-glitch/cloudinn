// The sample hotel of a 1-Day Demo (owner request 2026-12-11): one location with two floors, three room types, twelve
// rooms, the demo's own Admin, and a few guests. Bookings and in-house stays are added afterwards through the normal
// services, so they are exactly like real ones.
import type { Prisma } from '../generated/prisma/client.js';

const ROOM_TYPES = [
  { name: 'Standard', description: 'Cosy room with a queen bed.', capacity: 2, rate: '2500.00', extraBed: '500.00', maxExtraBeds: 1 },
  { name: 'Deluxe', description: 'Larger room with a king bed and a sitting area.', capacity: 2, rate: '3500.00', extraBed: '700.00', maxExtraBeds: 1 },
  { name: 'Suite', description: 'Bedroom and separate living room, for families.', capacity: 4, rate: '6000.00', extraBed: '1000.00', maxExtraBeds: 2 },
] as const;

type RoomTypeName = (typeof ROOM_TYPES)[number]['name'];

const FLOORS = ['First Floor', 'Second Floor'];

const ROOMS: { number: string; floor: 0 | 1; type: RoomTypeName }[] = [
  { number: '101', floor: 0, type: 'Standard' },
  { number: '102', floor: 0, type: 'Standard' },
  { number: '103', floor: 0, type: 'Standard' },
  { number: '104', floor: 0, type: 'Deluxe' },
  { number: '105', floor: 0, type: 'Deluxe' },
  { number: '106', floor: 0, type: 'Deluxe' },
  { number: '201', floor: 1, type: 'Deluxe' },
  { number: '202', floor: 1, type: 'Deluxe' },
  { number: '203', floor: 1, type: 'Deluxe' },
  { number: '204', floor: 1, type: 'Suite' },
  { number: '205', floor: 1, type: 'Suite' },
  { number: '206', floor: 1, type: 'Suite' },
];

const GUESTS = [
  { fullName: 'Arun Kumar', phone: '+91 98470 10001', city: 'Kochi' },
  { fullName: 'Fathima Rahman', phone: '+91 98470 10002', city: 'Kozhikode' },
  { fullName: 'Rohit Sharma', phone: '+91 98470 10003', city: 'Bengaluru' },
  { fullName: 'Lakshmi Nair', phone: '+91 98470 10004', city: 'Thiruvananthapuram' },
  { fullName: 'John Mathew', phone: '+91 98470 10005', city: 'Kottayam' },
  { fullName: 'Priya Menon', phone: '+91 98470 10006', city: 'Chennai' },
  { fullName: 'Suresh Babu', phone: '+91 98470 10007', city: 'Coimbatore' },
  { fullName: 'Ayesha Khan', phone: '+91 98470 10008', city: 'Mumbai' },
];

export interface DemoHotel {
  businessId: string;
  locationId: string;
  adminId: string;
  roomIds: string[];
  guestIds: string[];
}

// Creates the demo business and everything in it inside the given transaction.
export async function createDemoHotel(
  tx: Prisma.TransactionClient,
  input: { businessName: string; contactName: string; contactPhone: string; contactEmail: string | null; city: string | null; expiresAt: Date; adminEmail: string; passwordHash: string; locationCode: string },
): Promise<DemoHotel> {
  const business = await tx.business.create({
    data: {
      name: `${input.businessName} (Demo)`.slice(0, 160),
      contactPhone: input.contactPhone,
      contactEmail: input.contactEmail,
      address: input.city,
      demoExpiresAt: input.expiresAt,
    },
  });
  const scope = { businessId: business.id };
  const location = await tx.location.create({
    data: { ...scope, name: input.businessName.slice(0, 160), code: input.locationCode, address: input.city, timezone: 'Asia/Kolkata', currencyCode: 'INR', taxRatePercent: '12.00' },
  });
  const placed = { ...scope, locationId: location.id };
  const floorIds: string[] = [];
  for (const [index, name] of FLOORS.entries()) floorIds.push((await tx.floor.create({ data: { ...placed, name, sortOrder: index + 1 } })).id);
  const typeIds = new Map<RoomTypeName, string>();
  for (const type of ROOM_TYPES) {
    const created = await tx.roomType.create({
      data: { ...placed, name: type.name, description: type.description, defaultCapacity: type.capacity, defaultStandardRate: type.rate, defaultExtraBedRate: type.extraBed },
    });
    typeIds.set(type.name, created.id);
  }
  const roomIds: string[] = [];
  for (const room of ROOMS) {
    const type = ROOM_TYPES.find((entry) => entry.name === room.type)!;
    const created = await tx.room.create({
      data: {
        ...placed,
        floorId: floorIds[room.floor]!,
        roomTypeId: typeIds.get(room.type)!,
        roomNumber: room.number,
        capacity: type.capacity,
        maxExtraBeds: type.maxExtraBeds,
        standardRate: type.rate,
        extraBedRate: type.extraBed,
      },
    });
    roomIds.push(created.id);
  }
  const admin = await tx.businessUser.create({
    data: { ...scope, email: input.adminEmail, name: input.contactName.slice(0, 120), role: 'ADMIN', passwordHash: input.passwordHash, mustChangePassword: false },
  });
  await tx.userLocationAssignment.create({ data: { ...scope, userId: admin.id, locationId: location.id } });
  const guestIds: string[] = [];
  for (const [index, guest] of GUESTS.entries()) {
    // Sample ID details (check-in asks for the ID type); the numbers are made up.
    const idDocumentNumber = `XXXX XXXX ${String(1001 + index)}`;
    guestIds.push((await tx.guest.create({ data: { ...scope, ...guest, country: 'India', nationality: 'Indian', idDocumentType: 'AADHAAR', idDocumentNumber } })).id);
  }
  return { businessId: business.id, locationId: location.id, adminId: admin.id, roomIds, guestIds };
}
