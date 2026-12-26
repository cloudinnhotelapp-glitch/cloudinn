// Creates test accounts for the browser (Playwright) tests in the test database only, and writes their random
// passwords to a temporary file outside the repository. Refuses to run against any database not ending in "_test".
import { writeFileSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client.js';
import { todayInTimeZone } from '../../src/common/time/location-date.js';
import { hashPassword } from '../../src/auth/password/argon2id.js';
import { createSuperAdmin, createTenant, randomPassword, subscribeBusiness, uniqueSuffix, type TestTenant } from './fixtures.js';
import { useLocationPricing } from './location-pricing.js';
import { requireTestDatabaseUrl } from './test-database.js';

// Output file path given by the Playwright global setup.
const outputFile = process.argv[2];
if (!outputFile) {
  console.error('Usage: tsx test/support/ui-fixture.ts <output-json-file>');
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: requireTestDatabaseUrl() }) });

// A date "offset" days from today at the fixture hotels (Asia/Kolkata), as a date-only value.
function hotelDay(offset: number): Date {
  return new Date(Date.parse(`${todayInTimeZone('Asia/Kolkata')}T00:00:00Z`) + offset * 86_400_000);
}

// A confirmed advance booking in the tenant's first location, checking in 'offset' days from today for two nights, for a
// guest with a phone number; returns the reservation number and guest name (arrival reminders, owner request 2026-12-09).
async function advanceBooking(tenant: TestTenant, roomIndex: number, offset: number, name: string): Promise<{ reservationNumber: string; guestName: string }> {
  const location = tenant.locations[0]!;
  const scope = { businessId: tenant.businessId, locationId: location.id };
  const guestName = `${name} ${uniqueSuffix()}`;
  const guest = await prisma.guest.create({ data: { businessId: tenant.businessId, fullName: guestName, phone: '98450 11223' } });
  const reservationNumber = `A-${uniqueSuffix()}`.toUpperCase();
  const reservation = await prisma.reservation.create({
    data: { ...scope, reservationNumber, guestId: guest.id, status: 'CONFIRMED', checkInDate: hotelDay(offset), checkOutDate: hotelDay(offset + 2), adults: 2, createdByUserId: tenant.users.ADMIN.id },
  });
  await prisma.reservationRoom.create({
    data: { ...scope, reservationId: reservation.id, roomId: location.roomIds[roomIndex]!, startDate: hotelDay(offset), endDate: hotelDay(offset + 2), status: 'RESERVED', nightlyRate: '3000.00' },
  });
  return { reservationNumber, guestName };
}

// Puts a guest in house in the tenant's first location: checked in "from" days ago (negative) with the expected checkout
// "to" days from today; returns the room number and guest name.
async function inHouseStay(tenant: TestTenant, roomIndex: number, from: number, to: number, name: string): Promise<{ roomNumber: string; guestName: string }> {
  const location = tenant.locations[0]!;
  const roomId = location.roomIds[roomIndex]!;
  const scope = { businessId: tenant.businessId, locationId: location.id };
  const guestName = `${name} ${uniqueSuffix()}`;
  const guest = await prisma.guest.create({ data: { businessId: tenant.businessId, fullName: guestName } });
  const reservation = await prisma.reservation.create({
    data: { ...scope, reservationNumber: `T-${uniqueSuffix()}`, guestId: guest.id, status: 'CHECKED_IN', checkInDate: hotelDay(from), checkOutDate: hotelDay(to), createdByUserId: tenant.users.ADMIN.id },
  });
  const allocation = await prisma.reservationRoom.create({
    data: { ...scope, reservationId: reservation.id, roomId, startDate: hotelDay(from), endDate: hotelDay(to), status: 'CHECKED_IN', nightlyRate: '3000.00' },
  });
  await prisma.stay.create({ data: { ...scope, reservationRoomId: allocation.id, checkedInByUserId: tenant.users.ADMIN.id, expectedCheckOutDate: hotelDay(to) } });
  const room = await prisma.room.update({ where: { id: roomId }, data: { occupancyStatus: 'OCCUPIED' }, select: { roomNumber: true } });
  return { roomNumber: room.roomNumber, guestName };
}

// Creates: a Super Admin with a temporary password, a second Super Admin ready to use the console; a business with two locations (Admin and Manager assigned to both,
// Receptionist to the first, one room needing cleaning); and a business whose users must change their temporary password.
async function main(): Promise<void> {
  const [{ current_database: name }] = await prisma.$queryRaw<{ current_database: string }[]>`SELECT current_database()`;
  if (!name.endsWith('_test')) throw new Error(`Refusing to create UI fixtures in "${name}".`);

  const superAdmin = await createSuperAdmin(prisma, true);
  const consoleAdmin = await createSuperAdmin(prisma, false);
  const hotel = await createTenant(prisma, { locationCount: 2, roomsPerLocation: 3, assignments: { RECEPTIONIST: [0] } });
  // Its first location has a Google review link, which the checkout WhatsApp message includes (owner request 2026-11-28).
  await prisma.location.update({ where: { id: hotel.locations[0]!.id }, data: { googleReviewUrl: 'https://g.page/r/cloudinn-test/review' } });
  await prisma.room.update({ where: { id: hotel.locations[0]!.roomIds[1]! }, data: { housekeepingStatus: 'DIRTY' } });
  const pending = await createTenant(prisma, { mustChangePassword: true });
  // For the location-switcher and calendar tests, kept apart so their bookings and deactivations cannot disturb other tests.
  const branches = await createTenant(prisma, { locationCount: 2, roomsPerLocation: 3 });
  const closing = await createTenant(prisma, { locationCount: 2 });
  // For the location confirmation before booking and check-in (owner request 2026-12-08).
  const confirmPlace = await createTenant(prisma, { locationCount: 2, roomsPerLocation: 3 });
  // For the language switch (owner request 2026-12-08); its users' saved languages cannot change other tests.
  const languages = await createTenant(prisma, { roomsPerLocation: 2 });
  const solo = await createTenant(prisma);
  const calendar = await createTenant(prisma, { locationCount: 2, roomsPerLocation: 3, assignments: { RECEPTIONIST: [0] } });
  // For the attendance, theme, favourites, ads, and salary tests; the attendance businesses have an area at each location.
  const attendance = await createTenant(prisma, { locationCount: 2 });
  const attendanceErrors = await createTenant(prisma, { locationCount: 2 });
  for (const tenant of [attendance, attendanceErrors]) {
    await prisma.location.update({ where: { id: tenant.locations[0]!.id }, data: { attendanceLatitude: 10, attendanceLongitude: 76, attendanceRadiusMeters: 100 } });
    await prisma.location.update({ where: { id: tenant.locations[1]!.id }, data: { attendanceLatitude: 11, attendanceLongitude: 77, attendanceRadiusMeters: 100 } });
  }
  const office = await createTenant(prisma);
  // For the Staff login tests: one location with an attendance area.
  const staffPortal = await createTenant(prisma);
  await prisma.location.update({ where: { id: staffPortal.locations[0]!.id }, data: { attendanceLatitude: 10, attendanceLongitude: 76, attendanceRadiusMeters: 100 } });
  const favourites = await createTenant(prisma);
  const sweep = await createTenant(prisma);
  // For the WhatsApp advertisement tests (its own business, so the Ads tests of "office" are not affected).
  const whatsapp = await createTenant(prisma);
  // For the Room Availability Status tests (they leave a walk-in guest in a room, so they must not share rooms with others).
  const availability = await createTenant(prisma, { roomsPerLocation: 3 });
  // For the Property Setup editing tests (they add floors, room types, and rooms, so they get their own business).
  const propertyEdit = await createTenant(prisma);
  // For the room shift tests (a guest moves between rooms, so they get their own rooms).
  // Five rooms: the Room Dashboard shift uses 101-102, the Check-in list shift 104-105 (owner request 2026-11-30).
  const roomShift = await createTenant(prisma, { roomsPerLocation: 5 });
  // For the header's "Check-outs today" notification: one guest due to leave today and one overdue since yesterday.
  const departures = await createTenant(prisma, { roomsPerLocation: 3 });
  // For the group walk-in check-in test (several rooms at once, so it gets its own rooms).
  const groupCheckIn = await createTenant(prisma, { roomsPerLocation: 3 });
  // For the delete-from-the-lists tests (they book and delete in their own rooms).
  const deletions = await createTenant(prisma, { roomsPerLocation: 3 });
  // For the inventory tests (items and a guest whose consumption is recorded at checkout).
  const inventory = await createTenant(prisma, { roomsPerLocation: 3 });
  // For the Food & Services tests (charges added to a guest in house).
  const foodServices = await createTenant(prisma, { roomsPerLocation: 3 });
  // Conference halls and their bookings (owner request 2026-11-27).
  const halls = await createTenant(prisma, { roomsPerLocation: 1 });
  // Archived lists: its Super Admin deletes a floor and its Admin deletes a booking, then both delete them permanently.
  const archive = await createTenant(prisma, { roomsPerLocation: 2 });
  // Payouts: its Admin records, edits, and deletes payouts; its Manager has no Payouts menu.
  const payouts = await createTenant(prisma, { roomsPerLocation: 1 });
  // Create Website: its Admin builds and publishes the hotel website (owner request 2026-11-29); one location, two rooms.
  const website = await createTenant(prisma, { roomsPerLocation: 2 });
  // All-in-One QR, allowed for this business (its own feature since 2026-12-13, hidden until allowed).
  await prisma.business.update({ where: { id: website.businessId }, data: { enabledFeatures: ['allInOne', 'websiteBooking'] } });
  // Google Business Profile (owner request 2026-12-11): its Admin connects Google (the local stand-in) and links a location.
  const googleBusiness = await createTenant(prisma, { roomsPerLocation: 1 });
  // Allowed for this business by the Super Admin (a new feature since 2026-12-13, hidden until allowed).
  await prisma.business.update({ where: { id: googleBusiness.businessId }, data: { enabledFeatures: ['googleBusiness'] } });
  // Channel Manager (owner request 2026-12-18): 15 rooms, 5 moved online and 10 direct by its Admin in the test.
  const channels = await createTenant(prisma, { roomsPerLocation: 15 });
  await prisma.business.update({ where: { id: channels.businessId }, data: { enabledFeatures: ['channelManager'] } });
  // QR room service (owner request 2026-12-24): its Manager builds the menu, a guest orders from the QR page, and the
  // Receptionist accepts the order. Hidden until allowed, like every new feature.
  const roomService = await createTenant(prisma, { roomsPerLocation: 2 });
  await prisma.business.update({ where: { id: roomService.businessId }, data: { enabledFeatures: ['roomService'] } });
  // Group discount: its Manager checks in a group with a percentage discount and checks one room out (owner request 2026-11-29).
  const groupDiscount = await createTenant(prisma, { roomsPerLocation: 2 });
  // Without GST: its Manager checks a guest in and out without GST (owner request 2026-11-29).
  const withoutGst = await createTenant(prisma, { roomsPerLocation: 2 });
  // Maintenance: its Receptionist registers, starts, and resolves an issue on room 101 (owner request 2026-11-29).
  const maintenance = await createTenant(prisma, { roomsPerLocation: 2 });
  // AI Assistant (owner request 2026-12-12): its Receptionist books a room by chat and voice through the fake Gemini server.
  const assistant = await createTenant(prisma, { roomsPerLocation: 2 });
  // Hidden until the Super Admin allows it for a business (owner decision 2026-12-12).
  await prisma.business.update({ where: { id: assistant.businessId }, data: { enabledFeatures: ['aiAssistant'] } });
  // Every run starts with no Gemini key saved in the console, so the server key of playwright.config.ts is used.
  await prisma.platformSetting.upsert({ where: { key: 'ai_assistant' }, create: { key: 'ai_assistant', value: {} }, update: { value: {} } });
  // Maintenance reminders: its Admin schedules maintenance and handles the popup (owner request 2026-12-11).
  const maintenanceReminders = await createTenant(prisma, { roomsPerLocation: 2 });
  // App feedback: its users rate CloudMyHotel from the account menu and the monthly popup (owner request 2026-12-11).
  const appFeedback = await createTenant(prisma, { roomsPerLocation: 1 });
  // 1-Day Demo (owner request 2026-12-11): the browser tests start demos from this computer; earlier runs' demos are taken
  // off the local address so the per-network daily limit is not reached by re-running the tests (test database only).
  await prisma.demoAccess.updateMany({ where: { ipAddress: { not: null } }, data: { ipAddress: null } });
  // Hotel assets (owner request 2026-11-30): its Manager records an AC with documents.
  const assets = await createTenant(prisma, { roomsPerLocation: 2 });
  // Feature switches and invoices (owner requests 2026-12-09): the Super Admin switches Enquiries off for it and invoices it.
  const featureSwitches = await createTenant(prisma, { roomsPerLocation: 1 });
  // Refer & Earn (owner request 2026-12-12): a subscribed business with the feature allowed refers a new business. The
  // program starts switched off on every run (test database only); the browser test switches it on and off again.
  const referrer = await createTenant(prisma, { roomsPerLocation: 1 });
  await prisma.business.update({ where: { id: referrer.businessId }, data: { enabledFeatures: ['referrals'] } });
  await prisma.referralProgramSettings.update({ where: { id: 1 }, data: { enabled: false } });
  // Arrival reminders (owner request 2026-12-09): bookings checking in tomorrow and in 2 days (due) and in 3 days (not yet).
  const arrivalReminders = await createTenant(prisma, { roomsPerLocation: 3 });
  const arrivalBookings = { tomorrow: await advanceBooking(arrivalReminders, 0, 1, 'Arrival Tomorrow'), inTwoDays: await advanceBooking(arrivalReminders, 1, 2, 'Arrival InTwo'), inThreeDays: await advanceBooking(arrivalReminders, 2, 3, 'Arrival InThree') };
  // Customer enquiries (owner request 2026-11-30): its Receptionist records enquiries and follows one up on WhatsApp.
  const enquiries = await createTenant(prisma, { roomsPerLocation: 2 });
  // Refunds, credit notes and payment reversals (owner request 2026-12-02): its Manager works a bill and a reservation.
  const refunds = await createTenant(prisma, { roomsPerLocation: 3 });
  // A second room type, so an enquiry can list several (owner request 2026-12-01).
  await prisma.roomType.create({ data: { businessId: enquiries.businessId, locationId: enquiries.locations[0]!.id, name: 'Suite', defaultStandardRate: '5500.00' } });
  // Staff Performance: its Receptionist is on duty (punched in an hour ago) and checks a guest in (owner request 2026-11-29).
  const performance = await createTenant(prisma, { roomsPerLocation: 2 });
  await prisma.attendanceRecord.create({
    data: { businessId: performance.businessId, locationId: performance.locations[0]!.id, userId: performance.users.RECEPTIONIST.id, attendanceDate: new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z'), checkInAt: new Date(Date.now() - 3_600_000), source: 'CORRECTION' },
  });
  // For the Classic Theme tests (its users switch their interface style; one guest is due to leave today).
  const classicTheme = await createTenant(prisma, { roomsPerLocation: 4 });
  const classicGuest = await inHouseStay(classicTheme, 0, -1, 0, 'Classic Guest');
  // For the Location Details tests (its Admin renames the location and changes its tax rate and times).
  const locationSettings = await createTenant(prisma, { roomsPerLocation: 1 });
  const departuresGuests = {
    dueToday: await inHouseStay(departures, 0, -2, 0, 'Departing Guest'),
    overdue: await inHouseStay(departures, 1, -3, -1, 'Overdue Guest'),
  };
  // For the housekeeping tests: a Staff member with a Staff app login at the first location, and a room left needing
  // cleaning by a checkout.
  const housekeeping = await createTenant(prisma, { roomsPerLocation: 3 });
  const housekeepingStaff = { name: `Kavya Cleaner ${uniqueSuffix()}`, username: `kavya.${uniqueSuffix()}`, password: randomPassword() };
  const cleaner = await prisma.businessUser.create({
    data: {
      businessId: housekeeping.businessId,
      role: 'STAFF',
      name: housekeepingStaff.name,
      username: housekeepingStaff.username,
      employeeCode: `HK-${uniqueSuffix().slice(0, 6)}`,
      passwordHash: await hashPassword(housekeepingStaff.password),
      mustChangePassword: false,
    },
  });
  await prisma.userLocationAssignment.create({ data: { businessId: housekeeping.businessId, userId: cleaner.id, locationId: housekeeping.locations[0]!.id } });
  await prisma.room.update({ where: { id: housekeeping.locations[0]!.roomIds[0]! }, data: { housekeepingStatus: 'DIRTY' } });
  await prisma.housekeepingTask.create({ data: { businessId: housekeeping.businessId, locationId: housekeeping.locations[0]!.id, roomId: housekeeping.locations[0]!.roomIds[0]!, source: 'CHECKOUT' } });
  const extra = (tenant: typeof branches) => ({ businessId: tenant.businessId, businessName: tenant.businessName, guestId: tenant.guestId, users: tenant.users, locations: tenant.locations });
  // For the subscription tests (owner request 2026-12-04): a business with none, one whose subscription has ended, one the
  // Super Admin activates in the test, and one the test suspends.
  const subscriptionNone = await createTenant(prisma, { subscribed: false });
  const subscriptionExpired = await createTenant(prisma, { subscribed: false });
  const expiredEnd = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10);
  await subscribeBusiness(prisma, subscriptionExpired.businessId, { startDate: new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10), endDate: expiredEnd });
  const subscriptionAdd = await createTenant(prisma, { subscribed: false });
  await prisma.business.update({ where: { id: subscriptionAdd.businessId }, data: { contactEmail: 'owner@subscription.test' } });
  const subscriptionSuspend = await createTenant(prisma);
  // The Super Admin edits its subscription's dates (owner request 2026-12-06).
  const subscriptionEdit = await createTenant(prisma);
  // Ends in 5 days with no renewal: the header shows the red renewal notice.
  const subscriptionRenewal = await createTenant(prisma, { subscribed: false });
  const renewalEnd = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  await subscribeBusiness(prisma, subscriptionRenewal.businessId, { startDate: new Date(Date.now() - 25 * 86_400_000).toISOString().slice(0, 10), endDate: renewalEnd });
  // Ends in 3 days with no renewal: listed in the Super Admin's bell (owner request 2026-12-09, 10 days before).
  const endingSoon = await createTenant(prisma, { subscribed: false, roomsPerLocation: 1 });
  const endingSoonEnd = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  await subscribeBusiness(prisma, endingSoon.businessId, { startDate: new Date(Date.now() - 27 * 86_400_000).toISOString().slice(0, 10), endDate: endingSoonEnd });
  // Its Receptionist gets and loses permissions from the Super Admin (owner request 2026-12-05).
  const userPermissions = await createTenant(prisma);
  // Its Admin sets the Receptionist's permissions in Staff Permissions (owner request 2026-12-05).
  const staffPermissions = await createTenant(prisma);
  // Its Admin, Manager, and Receptionist watch Video Tutorials (owner request 2026-12-05).
  const videoTutorials = await createTenant(prisma);
  // Guest Review & Spin Wheel (owner request 2026-12-06): its Admin sets up the wheel, its Receptionist checks guests out
  // with the invitation, confirms feedback, and redeems a reward; the location has a Google review link.
  const spinWheel = await createTenant(prisma, { roomsPerLocation: 4 });
  await prisma.location.update({ where: { id: spinWheel.locations[0]!.id }, data: { googleReviewUrl: 'https://g.page/r/cloudinn-spin/review' } });
  // Offers (owner request 2026-12-07): its Admin adds an offer and its Receptionist sends it to two guests who agreed
  // to receive offers, one by one with WhatsApp's click to chat.
  const offers = await createTenant(prisma);
  for (const [fullName, phone] of [['Meera Iyer', '+91 98470 22001'], ['Rahul Varma', '+91 98470 22002']] as const) {
    await prisma.guest.create({ data: { businessId: offers.businessId, fullName, phone, whatsappOffersConsent: true, whatsappOffersConsentAt: new Date() } });
  }
  // Offers sent straight through WhatsApp Business (owner request 2026-12-07 "send image directly to whatsapp"): the Super
  // Admin sets up its WhatsApp in the test, then its Admin sends an offer, picture included, to two guests.
  const offersDirect = await createTenant(prisma);
  for (const [fullName, phone] of [['Nila Thomas', '+91 98470 23001'], ['Arjun Menon', '+91 98470 23002']] as const) {
    await prisma.guest.create({ data: { businessId: offersDirect.businessId, fullName, phone, whatsappOffersConsent: true, whatsappOffersConsentAt: new Date() } });
  }
  // Reseller Management (owner request 2026-12-07): a coupon (10% of every payment), and a reseller who can sign in whose
  // approved referral is linked to a business (its subscription payments earn commission).
  const resellerSuffix = uniqueSuffix();
  // Package price for quoting referrals (owner request 2026-12-07): up to 12 rooms INR 12,000 a year, INR 900 per extra room.
  const resellerPricing = { currency: 'INR', billingPeriod: 'YEARLY', packageRooms: 12, packagePrice: '12000.00', extraRoomPrice: '900.00' };
  await prisma.platformSetting.upsert({ where: { key: 'reseller_pricing' }, create: { key: 'reseller_pricing', value: resellerPricing }, update: { value: resellerPricing } });
  // Referrals are quoted per location (owner request 2026-12-11): INR 12,000 a location a year, no GST.
  await useLocationPricing(prisma, { price: '12000.00', renewal: '10000.00' });
  const resellerCoupon = await prisma.resellerCoupon.create({
    data: { name: 'UI partner coupon', code: `UIRES${resellerSuffix}`.toUpperCase(), commissionType: 'PERCENTAGE', commissionValue: '10', commissionBasis: 'EVERY_PAYMENT', startDate: hotelDay(-1), status: 'ACTIVE' },
  });
  const resellerPassword = randomPassword();
  const resellerUser = await prisma.reseller.create({
    data: { name: 'Anita Menon', email: `anita.${resellerSuffix}@reseller.test`, username: `anita.${resellerSuffix}`, passwordHash: await hashPassword(resellerPassword), mustChangePassword: false },
  });
  const resellerHotel = await createTenant(prisma, { roomsPerLocation: 1 });
  const resellerApplication = await prisma.resellerApplication.create({
    data: {
      couponId: resellerCoupon.id,
      couponCode: resellerCoupon.code,
      resellerId: resellerUser.id,
      source: 'RESELLER_APP',
      businessName: 'Backwater Retreat',
      contactName: 'Joseph Mathew',
      email: `backwater.${resellerSuffix}@hotel.test`,
      phone: '+91 98470 55555',
      country: 'India',
      city: 'Alappuzha',
      address: 'Punnamada, Alappuzha',
      status: 'APPROVED',
      reviewedAt: new Date(),
    },
  });
  await prisma.resellerReferral.create({
    data: { applicationId: resellerApplication.id, resellerId: resellerUser.id, couponId: resellerCoupon.id, businessId: resellerHotel.businessId, commissionType: 'PERCENTAGE', commissionValue: '10', commissionBasis: 'EVERY_PAYMENT' },
  });
  const businessNames = await prisma.business.findMany({
    where: { id: { in: [hotel.businessId, pending.businessId, subscriptionNone.businessId, subscriptionExpired.businessId, subscriptionAdd.businessId, subscriptionSuspend.businessId, subscriptionEdit.businessId, featureSwitches.businessId, endingSoon.businessId, referrer.businessId] } },
    select: { id: true, name: true },
  });
  const nameOf = (id: string) => businessNames.find((business) => business.id === id)!.name;

  writeFileSync(
    outputFile!,
    JSON.stringify({
      superAdmin: { email: superAdmin.email, password: superAdmin.password },
      consoleAdmin: { email: consoleAdmin.email, password: consoleAdmin.password },
      businessAdmin: hotel.users.ADMIN,
      hotel: {
        businessId: hotel.businessId,
        businessName: nameOf(hotel.businessId),
        users: hotel.users,
        locations: hotel.locations.map(({ id, name: locationName }) => ({ id, name: locationName })),
      },
      pending: { businessId: pending.businessId, businessName: nameOf(pending.businessId), locations: pending.locations.map(({ id, name: n }) => ({ id, name: n })) },
      pendingUser: pending.users.RECEPTIONIST,
      branches: extra(branches),
      closing: extra(closing),
      confirmPlace: extra(confirmPlace),
      languages: extra(languages),
      solo: extra(solo),
      calendar: extra(calendar),
      attendance: extra(attendance),
      attendanceErrors: extra(attendanceErrors),
      office: extra(office),
      favourites: extra(favourites),
      sweep: extra(sweep),
      staffPortal: extra(staffPortal),
      whatsapp: extra(whatsapp),
      availability: extra(availability),
      propertyEdit: extra(propertyEdit),
      roomShift: extra(roomShift),
      departures: { ...extra(departures), guests: departuresGuests },
      groupCheckIn: extra(groupCheckIn),
      deletions: extra(deletions),
      inventory: extra(inventory),
      foodServices: extra(foodServices),
      halls: extra(halls),
      archive: extra(archive),
      payouts: extra(payouts),
      website: extra(website),
      googleBusiness: extra(googleBusiness),
      channels: extra(channels),
      roomService: extra(roomService),
      groupDiscount: extra(groupDiscount),
      withoutGst: extra(withoutGst),
      maintenance: extra(maintenance),
      assistant: extra(assistant),
      maintenanceReminders: extra(maintenanceReminders),
      appFeedback: extra(appFeedback),
      assets: extra(assets),
      enquiries: extra(enquiries),
      arrivalReminders: { ...extra(arrivalReminders), bookings: arrivalBookings },
      featureSwitches: { ...extra(featureSwitches), businessName: nameOf(featureSwitches.businessId) },
      referrer: { ...extra(referrer), businessName: nameOf(referrer.businessId) },
      refunds: extra(refunds),
      performance: extra(performance),
      classicTheme: { ...extra(classicTheme), guest: classicGuest },
      locationSettings: extra(locationSettings),
      housekeeping: { ...extra(housekeeping), staff: housekeepingStaff },
      subscriptionNone: { ...extra(subscriptionNone), businessName: nameOf(subscriptionNone.businessId) },
      subscriptionExpired: { ...extra(subscriptionExpired), businessName: nameOf(subscriptionExpired.businessId), endDate: expiredEnd },
      subscriptionAdd: { ...extra(subscriptionAdd), businessName: nameOf(subscriptionAdd.businessId) },
      subscriptionSuspend: { ...extra(subscriptionSuspend), businessName: nameOf(subscriptionSuspend.businessId) },
      subscriptionEdit: { ...extra(subscriptionEdit), businessName: nameOf(subscriptionEdit.businessId) },
      subscriptionRenewal: { ...extra(subscriptionRenewal), endDate: renewalEnd },
      endingSoon: { ...extra(endingSoon), businessName: nameOf(endingSoon.businessId), endDate: endingSoonEnd },
      userPermissions: extra(userPermissions),
      staffPermissions: extra(staffPermissions),
      videoTutorials: extra(videoTutorials),
      spinWheel: extra(spinWheel),
      offers: extra(offers),
      offersDirect: extra(offersDirect),
      resellers: { couponCode: resellerCoupon.code, reseller: { id: resellerUser.id, name: resellerUser.name, username: resellerUser.username, password: resellerPassword }, linkedBusinessId: resellerHotel.businessId },
    }),
    { encoding: 'utf8', mode: 0o600 },
  );
  console.log(`UI fixtures created in "${name}".`);
}

// Runs the fixture creation and always closes the connection.
main()
  .catch((error: unknown) => {
    console.error('UI fixture failed:', error instanceof Error ? error.message.replace(/postgres(ql)?:\/\/\S+/g, '<redacted>') : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
