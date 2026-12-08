// Creates the fictional demo hotel that the tutorial videos are recorded in (owner request 2026-12-05: "Use test data
// only… realistic fictional guest names and contact details… Reset demo data after recording"). Runs only against the
// test database (requireTestDatabaseUrl). Every recording gets a fresh copy, so nothing is ever deleted: the previous demo
// users only give up their e-mail addresses (renamed to "retired…"), so the new ones can show the same tidy addresses.
// Passwords are random and written only to the given output file in the system temp directory.
import { writeFileSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import type { BusinessRole } from '@hms/shared';
import { PrismaClient } from '../../src/generated/prisma/client.js';
import { hashPassword } from '../../src/auth/password/argon2id.js';
import { nextGrcValue, nextSequenceValue } from '../../src/common/database/number-sequence.js';
import { dateOnly, todayInTimeZone } from '../../src/common/time/location-date.js';
import { formatReservationNumber, timeValue } from '../../src/reservations/reservation-rules.js';
import { financialYear, formatGrcNumber } from '../../src/stays/check-in-rules.js';
import { createSuperAdmin, randomPassword, subscribeBusiness, uniqueSuffix } from './fixtures.js';
import { requireTestDatabaseUrl } from './test-database.js';

const outputFile = process.argv[2];
// "busy": the hotel in the middle of a working day (guests in house, an arrival, a departure, an overdue checkout, a room
// to clean, a room out of service, an enquiry to follow up), for the dashboard and front-desk videos.
const scene = process.argv[3] ?? 'empty';
if (!outputFile || !['empty', 'busy'].includes(scene)) {
  console.error('Usage: tsx test/support/tutorial-demo.ts <output-json-file> [empty|busy]');
  process.exit(1);
}

const TIME_ZONE = 'Asia/Kolkata';
// "YYYY-MM-DD" a number of days from today at the demo hotel.
function hotelDay(offset: number): string {
  return new Date(Date.parse(`${todayInTimeZone(TIME_ZONE)}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: requireTestDatabaseUrl() }) });

// The demo staff (fictional people; ".example" addresses never deliver mail).
const PEOPLE: { role: BusinessRole; name: string; email: string }[] = [
  { role: 'ADMIN', name: 'Anita Menon', email: 'anita@greenvalley.example' },
  { role: 'MANAGER', name: 'Rahul Nair', email: 'rahul@greenvalley.example' },
  { role: 'RECEPTIONIST', name: 'Fathima Rasheed', email: 'fathima@greenvalley.example' },
];

// Fictional guests already known to the hotel.
// (ID numbers are made up and use the 9999 prefix, which no real Aadhaar number has.)
const GUESTS = [
  { fullName: 'Arjun Pillai', phone: '+91 98470 11223', email: 'arjun.pillai@example.com', city: 'Kochi', state: 'Kerala', idDocumentNumber: '9999 1122 3344' },
  { fullName: 'Meera Krishnan', phone: '+91 94460 55821', email: 'meera.k@example.com', city: 'Thrissur', state: 'Kerala', idDocumentNumber: '9999 5582 1077' },
  { fullName: 'David Thomas', phone: '+91 90370 44119', email: 'david.thomas@example.com', city: 'Bengaluru', state: 'Karnataka', idDocumentNumber: '9999 4411 9025' },
].map((guest) => ({ ...guest, country: 'India', nationality: 'Indian', idDocumentType: 'AADHAAR' as const }));

async function main(): Promise<void> {
  const suffix = uniqueSuffix();
  // Frees the demo addresses held by an earlier demo copy (never deletes anything).
  for (const person of PEOPLE) {
    await prisma.businessUser.updateMany({ where: { email: person.email }, data: { email: `retired.${suffix}.${person.email}` } });
  }

  const business = await prisma.business.create({
    data: { name: 'Green Valley Residency', legalName: 'Green Valley Hospitality (Demo)', contactEmail: 'stay@greenvalley.example', contactPhone: '+91 484 400 1234', address: 'Old Munnar Road, Munnar, Kerala' },
  });
  await subscribeBusiness(prisma, business.id);
  const location = await prisma.location.create({
    data: {
      businessId: business.id,
      name: 'Green Valley Munnar',
      code: 'GVM',
      address: 'Old Munnar Road, Munnar, Kerala 685612',
      phone: '+91 484 400 1234',
      timezone: 'Asia/Kolkata',
      currencyCode: 'INR',
      taxRatePercent: '12.00',
    },
  });
  const scope = { businessId: business.id, locationId: location.id };
  const ground = await prisma.floor.create({ data: { ...scope, name: 'Ground Floor' } });
  const first = await prisma.floor.create({ data: { ...scope, name: 'First Floor' } });
  const deluxe = await prisma.roomType.create({ data: { ...scope, name: 'Deluxe Room', defaultStandardRate: '3500.00' } });
  const suite = await prisma.roomType.create({ data: { ...scope, name: 'Family Suite', defaultStandardRate: '5500.00' } });
  const rooms: { id: string; roomNumber: string }[] = [];
  for (const [floor, type, numbers, rate, capacity] of [
    [ground, deluxe, ['101', '102', '103', '104'], '3500.00', 2],
    [first, suite, ['201', '202', '203'], '5500.00', 4],
  ] as const) {
    for (const roomNumber of numbers) {
      const room = await prisma.room.create({
        data: { ...scope, floorId: floor.id, roomTypeId: type.id, roomNumber, capacity, standardRate: rate, extraBedRate: '600.00' },
      });
      rooms.push({ id: room.id, roomNumber });
    }
  }

  const users: Record<string, { id: string; name: string; email: string; password: string; role: BusinessRole }> = {};
  for (const person of PEOPLE) {
    const password = randomPassword();
    const user = await prisma.businessUser.create({
      data: { businessId: business.id, email: person.email, name: person.name, role: person.role, passwordHash: await hashPassword(password), mustChangePassword: false },
    });
    await prisma.userLocationAssignment.create({ data: { businessId: business.id, userId: user.id, locationId: location.id } });
    users[person.role] = { id: user.id, name: person.name, email: person.email, password, role: person.role };
  }
  const guests: { id: string; fullName: string }[] = [];
  for (const guest of GUESTS) {
    const created = await prisma.guest.create({ data: { businessId: business.id, ...guest } });
    guests.push({ id: created.id, fullName: created.fullName });
  }

  if (scene === 'busy') {
    const admin = users.ADMIN!;
    const roomId = (roomNumber: string) => rooms.find((room) => room.roomNumber === roomNumber)!.id;
    const year = financialYear(hotelDay(0));
    // A guest checked in "from" days ago (at 1:30 pm) and due to leave "to" days from today, exactly as a check-in writes
    // it (reservation, room booking, stay, and the GRC with the hotel's real numbering).
    const inHouse = async (roomNumber: string, guestId: string, from: number, to: number, rate: string, adults: number) => {
      const reservation = await prisma.reservation.create({
        data: {
          ...scope,
          reservationNumber: formatReservationNumber(location.code, await nextSequenceValue(prisma, scope, 'RESERVATION')),
          guestId,
          status: 'CHECKED_IN',
          checkInDate: dateOnly(hotelDay(from)),
          checkOutDate: dateOnly(hotelDay(to)),
          checkInTime: timeValue('13:30'),
          checkOutTime: timeValue('11:00'),
          adults,
          source: 'WALK_IN',
          createdByUserId: admin.id,
        },
      });
      const booking = await prisma.reservationRoom.create({
        data: { ...scope, reservationId: reservation.id, roomId: roomId(roomNumber), startDate: dateOnly(hotelDay(from)), endDate: dateOnly(hotelDay(to)), status: 'CHECKED_IN', nightlyRate: rate, extraBedRate: '600.00' },
      });
      const checkedInAt = new Date(`${hotelDay(from)}T08:00:00Z`);
      const stay = await prisma.stay.create({
        data: { ...scope, reservationRoomId: booking.id, checkedInAt, checkedInByUserId: admin.id, expectedCheckOutDate: dateOnly(hotelDay(to)), adults },
      });
      const guest = await prisma.guest.findUniqueOrThrow({ where: { id: guestId } });
      await prisma.guestRegistrationCard.create({
        data: {
          ...scope,
          stayId: stay.id,
          guestId,
          grcNumber: formatGrcNumber(location.code, year, await nextGrcValue(prisma, business.id, year)),
          guestFullName: guest.fullName,
          nationality: guest.nationality,
          idDocumentType: guest.idDocumentType,
          idDocumentNumber: guest.idDocumentNumber,
          address: [guest.city, guest.state, guest.country].filter(Boolean).join(', '),
          phone: guest.phone,
          email: guest.email,
          purposeOfVisit: 'Holiday',
          adults,
          issuedAt: checkedInAt,
          issuedByUserId: admin.id,
        },
      });
      await prisma.room.update({ where: { id: roomId(roomNumber) }, data: { occupancyStatus: 'OCCUPIED' } });
    };
    await inHouse('101', guests[0]!.id, -2, 0, '3500.00', 2); // leaves today
    await inHouse('102', guests[1]!.id, -1, 2, '3500.00', 1); // staying on
    await inHouse('201', guests[2]!.id, -3, -1, '5500.00', 3); // was due yesterday (overdue)

    // A booking arriving today in room 103.
    const sneha = await prisma.guest.create({
      data: { businessId: business.id, fullName: 'Sneha Varghese', phone: '+91 95620 33418', email: 'sneha.v@example.com', city: 'Kottayam', state: 'Kerala', country: 'India', nationality: 'Indian', idDocumentType: 'AADHAAR', idDocumentNumber: '9999 3341 8260' },
    });
    guests.push({ id: sneha.id, fullName: sneha.fullName });
    const arrival = await prisma.reservation.create({
      data: {
        ...scope,
        reservationNumber: formatReservationNumber(location.code, await nextSequenceValue(prisma, scope, 'RESERVATION')),
        guestId: sneha.id,
        status: 'CONFIRMED',
        checkInDate: dateOnly(hotelDay(0)),
        checkOutDate: dateOnly(hotelDay(2)),
        checkInTime: timeValue('14:00'),
        checkOutTime: timeValue('11:00'),
        adults: 2,
        source: 'PHONE',
        createdByUserId: admin.id,
      },
    });
    await prisma.reservationRoom.create({
      data: { ...scope, reservationId: arrival.id, roomId: roomId('103'), startDate: dateOnly(hotelDay(0)), endDate: dateOnly(hotelDay(2)), status: 'RESERVED', nightlyRate: '3500.00', extraBedRate: '600.00' },
    });

    // A housekeeping staff member, so cleaning tasks can be assigned (no sign-in is used in the videos; the password is random
    // and not kept).
    const cleaner = await prisma.businessUser.create({
      data: { businessId: business.id, role: 'STAFF', name: 'Suresh Kumar', username: `suresh.${suffix}`.toLowerCase(), employeeCode: 'GV-HK-01', passwordHash: await hashPassword(randomPassword()), mustChangePassword: false },
    });
    await prisma.userLocationAssignment.create({ data: { businessId: business.id, userId: cleaner.id, locationId: location.id } });

    // Room 104 waits for cleaning after this morning's checkout; room 203 is out of service.
    await prisma.room.update({ where: { id: roomId('104') }, data: { housekeepingStatus: 'DIRTY' } });
    await prisma.housekeepingTask.create({ data: { ...scope, roomId: roomId('104'), source: 'CHECKOUT', createdAt: new Date(Date.now() - 90 * 60_000) } });
    await prisma.room.update({ where: { id: roomId('203') }, data: { operationalStatus: 'OUT_OF_SERVICE', notes: 'Bathroom renovation until next week' } });

    // An enquiry taken three days ago, due for a follow-up today.
    await prisma.enquiry.create({
      data: {
        ...scope,
        customerName: 'Lakshmi Iyer',
        phone: '+91 98950 62714',
        source: 'PHONE',
        checkInDate: dateOnly(hotelDay(10)),
        checkOutDate: dateOnly(hotelDay(12)),
        rooms: 1,
        adults: 2,
        children: 1,
        roomTypeId: suite.id,
        roomLines: [{ roomTypeId: suite.id, roomTypeName: 'Family Suite', rooms: 1, rate: '5500.00' }],
        requirement: 'Family trip; would like a suite with an extra bed.',
        quotedAmount: '11000.00',
        enquiryDate: dateOnly(hotelDay(-3)),
        remindOn: dateOnly(hotelDay(0)),
        createdByUserId: users.RECEPTIONIST!.id,
        createdAt: new Date(Date.now() - 3 * 86_400_000),
      },
    });
  }

  // A test Super Admin, for checking that the produced videos publish and play in the Help Center.
  const superAdmin = await createSuperAdmin(prisma, false);
  writeFileSync(outputFile!, JSON.stringify({ businessId: business.id, businessName: business.name, location: { id: location.id, name: location.name }, rooms, users, guests, superAdmin: { email: superAdmin.email, password: superAdmin.password } }, null, 2));
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
