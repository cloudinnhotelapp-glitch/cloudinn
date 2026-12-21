// Module E. Reservations and Room Booking (owner request 2026-12-08: "create balance steps videos"), scripted from the
// real screens (tutorials/explore.spec.ts, busy demo hotel): the New reservation form, the Reservations list and a
// reservation's page (record payment, edit, cancel), the Room Reservation and Group Reservation month grids with their
// details popup (the "Given rate" is how a booking gets a lower price), and conference hall bookings. A walk-in booking is
// the walk-in check-in (module F). English narration only (no Malayalam voice yet).
// The busy hotel has GVM-R4 (Sneha Varghese, room 103, arriving today); rooms 101, 104, and 202 are free from tomorrow.
import type { Locator, Page } from '@playwright/test';
import { callApi, dayLabel, hotelDay } from '../kit/api';
import type { Director } from '../kit/director';
import type { TutorialScript } from '../kit/types';

const MODULE = 'E. Reservations and Room Booking';
const CATEGORY = 'reservations-and-bookings';
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const main = (page: Page) => page.getByRole('main');
const dialog = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name });
const field = (scope: Locator, label: string) => scope.getByLabel(new RegExp(`^${label}`));
const region = (page: Page, name: RegExp) => main(page).getByRole('region', { name });

// Opens a page from the side menu and waits for its heading.
async function openMenu(d: Director, link: string, heading = link): Promise<void> {
  await d.click(nav(d.page).getByRole('link', { name: link, exact: true }));
  await d.page.getByRole('heading', { name: heading, level: 1 }).waitFor();
}

// Opens the booking grid: Reservations → New reservation (Single Reservation), then the Group Reservation button for groups.
// The grids have no menu items of their own (owner request 2026-12-19).
async function openGrid(d: Director, group = false): Promise<void> {
  await openMenu(d, 'Reservations');
  await d.click(main(d.page).getByRole('link', { name: 'New reservation', exact: true }));
  await d.page.getByRole('heading', { name: 'Room Reservation', level: 1 }).waitFor();
  if (!group) return;
  await d.click(main(d.page).getByRole('navigation', { name: 'Reservation type' }).getByRole('link', { name: 'Group Reservation' }));
  await d.page.getByRole('heading', { name: 'Group Reservation', level: 1 }).waitFor();
}

// Sets a date field (YYYY-MM-DD) with the cursor on it.
async function setDate(d: Director, target: Locator, day: string): Promise<void> {
  await d.click(target);
  await target.fill(day);
  await d.wait(500);
}

// Opens Room Availability → Calendar → New reservation (the Reservations list's button opens the Room Reservation grid).
async function openNewReservation(d: Director): Promise<void> {
  await openMenu(d, 'Room Availability', 'Room Availability Status');
  await d.click(main(d.page).getByRole('navigation', { name: 'Room availability sections' }).getByRole('link', { name: 'Calendar' }));
  await d.page.getByRole('heading', { name: 'Calendar', level: 1 }).waitFor();
  await d.click(main(d.page).getByRole('link', { name: 'New reservation', exact: true }));
  await d.page.getByRole('heading', { name: 'New reservation', level: 1 }).waitFor();
}

// Sets the stay dates of the New reservation form (days from today).
async function stayDates(d: Director, from: number, to: number): Promise<void> {
  const stay = region(d.page, /Stay/);
  await setDate(d, stay.getByRole('textbox', { name: 'Check-in date' }), hotelDay(from));
  await setDate(d, stay.getByRole('textbox', { name: 'Check-out date' }), hotelDay(to));
}

// The new-guest fields of the New reservation form.
async function newGuest(d: Director, name: string, phone: string): Promise<void> {
  const guest = region(d.page, /Guest/);
  await d.click(guest.getByRole('radio', { name: 'New guest' }));
  await d.type(field(guest, 'Full name'), name);
  await d.type(guest.getByRole('textbox', { name: /^Mobile number/ }), phone);
}

// Ticks a free day of a room in the Room / Group Reservation grid (moving to the next month when needed).
async function tickDay(d: Director, room: string, offset: number): Promise<void> {
  const cell = main(d.page).getByRole('checkbox', { name: `Room ${room}, ${dayLabel(offset)}: available` });
  // Wait for the grid to load before deciding the day is in the next month.
  await main(d.page).getByRole('checkbox', { name: new RegExp(`^Room ${room}, `) }).first().waitFor();
  if (!(await cell.count())) {
    await d.click(main(d.page).getByRole('button', { name: 'Next month' }));
    await d.wait(800);
  }
  await d.click(cell);
}

// Opens a reservation's page from the Reservations list.
async function openReservation(d: Director, number: string): Promise<void> {
  await openMenu(d, 'Reservations');
  await d.click(main(d.page).getByRole('link', { name: number, exact: true }));
  await d.page.getByRole('heading', { name: number, level: 1 }).waitFor();
}

export const reservations: TutorialScript[] = [
  {
    id: 'new-reservation',
    module: MODULE,
    category: CATEGORY,
    order: 1,
    title: 'How to Create a New Room Reservation',
    titleMl: 'പുതിയ ഒരു റൂം റിസർവേഷൻ എടുക്കുന്ന വിധം',
    description: 'Book a room for a new guest with the New reservation form: guest, dates, room, and an optional advance.',
    descriptionMl: 'New reservation ഫോമിൽ പുതിയ അതിഥിക്കായി റൂം ബുക്ക് ചെയ്യുക: അതിഥി, തീയതികൾ, റൂം, വേണമെങ്കിൽ അഡ്വാൻസ്.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to create a room reservation.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു റൂം റിസർവേഷൻ എങ്ങനെ എടുക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Room Availability from the side menu, then Calendar, and click New reservation.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Room Availability തുറന്ന്, Calendar എടുത്ത്, New reservation ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await openNewReservation(d);
          await d.keepThumbnail();
        },
      },
      {
        en: 'Step one is the guest. For someone who has not stayed before, choose New guest, and type the name and mobile number.',
        ml: 'ഒന്നാമത്തെ ഘട്ടം അതിഥിയാണ്. മുമ്പ് താമസിച്ചിട്ടില്ലാത്ത ആളാണെങ്കിൽ New guest തിരഞ്ഞെടുത്ത് പേരും മൊബൈൽ നമ്പറും ടൈപ്പ് ചെയ്യുക.',
        run: (d) => newGuest(d, 'Karthik Menon', '98471 55320'),
      },
      {
        en: 'Step two is the stay. Choose the check-in and check-out dates. The number of nights is counted for you.',
        ml: 'രണ്ടാമത്തെ ഘട്ടം താമസമാണ്. ചെക്ക്-ഇൻ, ചെക്ക്-ഔട്ട് തീയതികൾ തിരഞ്ഞെടുക്കുക. എത്ര രാത്രി എന്നത് സ്വയം കണക്കാക്കും.',
        run: (d) => stayDates(d, 3, 5),
      },
      {
        en: 'Enter how many adults and children are coming, and where the booking came from, for example a phone call.',
        ml: 'എത്ര മുതിർന്നവരും കുട്ടികളും വരുന്നുണ്ടെന്നും ബുക്കിംഗ് എവിടെ നിന്ന് വന്നുവെന്നും നൽകുക, ഉദാഹരണത്തിന് ഒരു ഫോൺ കോൾ.',
        run: async (d) => {
          const stay = region(d.page, /Stay/);
          await d.type(stay.getByRole('spinbutton', { name: 'Adults' }), '2');
          await d.choose(stay.getByRole('combobox', { name: 'Booking source' }), 'Phone');
        },
      },
      {
        en: 'Step three is the room. The table shows every room for these dates. Tick a free room, here room 104.',
        ml: 'മൂന്നാമത്തെ ഘട്ടം റൂമാണ്. ഈ തീയതികളിലെ എല്ലാ റൂമുകളും പട്ടികയിൽ കാണാം. ഒഴിവുള്ള ഒരു റൂം ടിക്ക് ചെയ്യുക, ഇവിടെ റൂം 104.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('table', { name: 'Room availability' }).getByRole('checkbox', { name: 'Room 104' }));
        },
      },
      {
        en: 'The Estimate on the right shows the room charges, the tax, and the estimated total.',
        ml: 'വലതുവശത്തുള്ള Estimate-ൽ റൂം ചാർജ്, ടാക്സ്, ഏകദേശ ആകെ തുക എന്നിവ കാണാം.',
        run: (d) => d.point(main(d.page).getByRole('complementary', { name: 'Estimate' }), 'Estimate', 3000),
      },
      {
        en: 'Step four, the advance, is optional. Fill it in only when money was actually received. Then click Create reservation.',
        ml: 'നാലാമത്തെ ഘട്ടമായ അഡ്വാൻസ് നിർബന്ധമില്ല. പണം യഥാർത്ഥത്തിൽ കിട്ടിയാൽ മാത്രം പൂരിപ്പിക്കുക. തുടർന്ന് Create reservation ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.point(region(d.page, /Advance payment/), undefined, 1600);
          await d.click(main(d.page).getByRole('button', { name: 'Create reservation' }));
          await d.page.waitForURL(/\/reservations\/[0-9a-f-]{36}$/);
          await d.wait(1200);
        },
      },
      {
        en: 'The reservation is created and has its own number. Its page shows the guest, the stay, the rooms, and the payments.',
        ml: 'റിസർവേഷൻ സ്വന്തം നമ്പറോടെ ഉണ്ടാകുന്നു. അതിന്റെ പേജിൽ അതിഥി, താമസം, റൂമുകൾ, പേയ്‌മെന്റുകൾ എന്നിവ കാണാം.',
        run: (d) => d.point(main(d.page).getByRole('heading', { level: 1 }), undefined, 2600),
      },
      { en: 'You can now take room bookings in CloudMyHotel. Thank you for watching.', ml: 'ഇനി CloudMyHotel-ൽ റൂം ബുക്കിംഗുകൾ എടുക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'room-reservation-grid',
    module: MODULE,
    category: CATEGORY,
    order: 2,
    title: 'How to Book from the Room Reservation Grid',
    titleMl: 'Room Reservation ഗ്രിഡിൽ നിന്ന് ബുക്ക് ചെയ്യുന്ന വിധം',
    description: 'See every room by day for the month, tick the free days of a room, and save the reservation in one popup.',
    descriptionMl: 'മാസത്തിലെ ഓരോ ദിവസവും എല്ലാ റൂമുകളും കാണുക, ഒരു റൂമിന്റെ ഒഴിവുള്ള ദിവസങ്ങൾ ടിക്ക് ചെയ്യുക, ഒരു പോപ്പപ്പിൽ റിസർവേഷൻ സേവ് ചെയ്യുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to book a room straight from the month grid.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. മാസ ഗ്രിഡിൽ നിന്ന് നേരിട്ട് റൂം എങ്ങനെ ബുക്ക് ചെയ്യാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Reservations from the side menu and click New reservation. Each row is a room, and each column is a day of the month.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Reservations തുറന്ന് New reservation ക്ലിക്ക് ചെയ്യുക. ഓരോ വരിയും ഒരു റൂമാണ്, ഓരോ കോളവും മാസത്തിലെ ഒരു ദിവസവും.',
        run: async (d) => {
          await openGrid(d);
          await d.keepThumbnail();
        },
      },
      {
        en: 'The colours show which days are available, checked in, reserved, or under maintenance. Use the month buttons to look ahead.',
        ml: 'ഏതൊക്കെ ദിവസങ്ങൾ ഒഴിവാണ്, ചെക്ക്-ഇൻ ആണ്, റിസർവ് ചെയ്തതാണ്, സർവീസിന് പുറത്താണ് എന്ന് നിറങ്ങൾ കാണിക്കുന്നു. മുന്നോട്ട് നോക്കാൻ മാസ ബട്ടണുകൾ ഉപയോഗിക്കുക.',
        run: async (d) => {
          await d.point(main(d.page).getByRole('list', { name: 'Legend' }), 'Legend', 2200);
          await d.point(main(d.page).getByRole('button', { name: 'Next month' }), undefined, 1000);
        },
      },
      {
        en: 'Tick the free nights of the room you want. Here, room 202 for two nights.',
        ml: 'വേണ്ട റൂമിന്റെ ഒഴിവുള്ള രാത്രികൾ ടിക്ക് ചെയ്യുക. ഇവിടെ റൂം 202, രണ്ട് രാത്രി.',
        run: async (d) => {
          await tickDay(d, '202', 4);
          await tickDay(d, '202', 5);
        },
      },
      {
        en: 'Click Confirm reservation. The Reservation details popup opens with the room and dates.',
        ml: 'Confirm reservation ക്ലിക്ക് ചെയ്യുക. റൂമും തീയതികളും സഹിതം Reservation details പോപ്പപ്പ് തുറക്കും.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Confirm reservation' }));
          await dialog(d.page, 'Reservation details').waitFor();
        },
      },
      {
        en: 'Enter the guest’s name and mobile number, and the number of adults.',
        ml: 'അതിഥിയുടെ പേര്, മൊബൈൽ നമ്പർ, മുതിർന്നവരുടെ എണ്ണം എന്നിവ നൽകുക.',
        run: async (d) => {
          const form = dialog(d.page, 'Reservation details');
          await d.type(field(form, 'Name'), 'Lakshmi Iyer');
          await d.type(form.getByRole('textbox', { name: /^Mobile no/ }), '99460 81234');
          await d.type(field(form, 'No. of adults'), '3');
        },
      },
      {
        en: 'Rooms and rates shows the room’s rate. Choose how the reservation came in, then click Save reservation.',
        ml: 'Rooms and rates-ൽ റൂമിന്റെ നിരക്ക് കാണാം. റിസർവേഷൻ എങ്ങനെ വന്നു എന്ന് തിരഞ്ഞെടുത്ത് Save reservation ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          const form = dialog(d.page, 'Reservation details');
          await d.point(form.getByRole('table', { name: 'Rooms and rates' }), undefined, 1500);
          await d.choose(field(form, 'Reservation via'), 'Phone');
          await d.click(form.getByRole('button', { name: /^Save reservation/ }));
          await form.waitFor({ state: 'hidden', timeout: 20_000 });
          await d.wait(1200);
        },
      },
      {
        en: 'The two nights of room 202 now show as reserved. Click a reserved day to open its reservation.',
        ml: 'റൂം 202-ന്റെ രണ്ട് രാത്രികളും ഇപ്പോൾ റിസർവ് ചെയ്തതായി കാണാം. റിസർവേഷൻ തുറക്കാൻ റിസർവ് ചെയ്ത ദിവസത്തിൽ ക്ലിക്ക് ചെയ്യുക.',
        run: (d) => d.point(main(d.page).getByRole('link', { name: new RegExp(`^Room 202, ${dayLabel(4)}: `) }), undefined, 2600),
      },
      { en: 'You can now book rooms from the month grid. Thank you for watching.', ml: 'ഇനി മാസ ഗ്രിഡിൽ നിന്ന് റൂമുകൾ ബുക്ക് ചെയ്യാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'book-existing-guest',
    module: MODULE,
    category: CATEGORY,
    order: 3,
    title: 'How to Book a Room for an Existing Guest',
    titleMl: 'മുമ്പ് വന്ന അതിഥിക്കായി റൂം ബുക്ക് ചെയ്യുന്ന വിധം',
    description: 'Find a returning guest in the New reservation form, so their details are reused and their history stays together.',
    descriptionMl: 'New reservation ഫോമിൽ വീണ്ടും വരുന്ന അതിഥിയെ കണ്ടെത്തുക; അവരുടെ വിവരങ്ങൾ വീണ്ടും ഉപയോഗിക്കാം, ചരിത്രം ഒരുമിച്ച് നിൽക്കും.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to book a room for a guest who has stayed before.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. മുമ്പ് താമസിച്ച ഒരു അതിഥിക്കായി റൂം എങ്ങനെ ബുക്ക് ചെയ്യാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Room Availability, then Calendar, and click New reservation.', ml: 'Room Availability തുറന്ന്, Calendar എടുത്ത്, New reservation ക്ലിക്ക് ചെയ്യുക.', run: (d) => openNewReservation(d) },
      {
        en: 'Under Guest, keep Existing guest. Type part of the name, phone, or email in Find a guest.',
        ml: 'Guest എന്ന ഭാഗത്ത് Existing guest അതുപോലെ വെക്കുക. Find a guest-ൽ പേരിന്റെയോ ഫോണിന്റെയോ ഇമെയിലിന്റെയോ ഒരു ഭാഗം ടൈപ്പ് ചെയ്യുക.',
        run: async (d) => {
          const guest = region(d.page, /Guest/);
          await d.point(guest.getByRole('radio', { name: 'Existing guest' }), undefined, 1200);
          await d.type(guest.getByRole('textbox', { name: 'Find a guest' }), 'Meera');
          await guest.getByRole('list', { name: 'Matching guests' }).waitFor();
          await d.keepThumbnail();
        },
      },
      {
        en: 'Click the guest in the list. Her details are filled in for this booking.',
        ml: 'ലിസ്റ്റിൽ അതിഥിയെ ക്ലിക്ക് ചെയ്യുക. അവരുടെ വിവരങ്ങൾ ഈ ബുക്കിംഗിനായി പൂരിപ്പിക്കപ്പെടും.',
        run: async (d) => {
          await d.click(region(d.page, /Guest/).getByRole('list', { name: 'Matching guests' }).getByRole('button', { name: /Meera Krishnan/ }));
          await d.wait(800);
        },
      },
      {
        en: 'Now choose the dates and tick a free room, just like for a new guest.',
        ml: 'ഇനി പുതിയ അതിഥിക്ക് എന്ന പോലെ തീയതികൾ തിരഞ്ഞെടുത്ത് ഒഴിവുള്ള ഒരു റൂം ടിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await stayDates(d, 6, 8);
          await d.click(main(d.page).getByRole('table', { name: 'Room availability' }).getByRole('checkbox', { name: 'Room 101' }));
        },
      },
      {
        en: 'Click Create reservation. The booking is saved on the guest’s record, so you can see all her stays later.',
        ml: 'Create reservation ക്ലിക്ക് ചെയ്യുക. ബുക്കിംഗ് അതിഥിയുടെ റെക്കോർഡിൽ സേവ് ആകുന്നു, അതിനാൽ അവരുടെ എല്ലാ താമസങ്ങളും പിന്നീട് കാണാം.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Create reservation' }));
          await d.page.waitForURL(/\/reservations\/[0-9a-f-]{36}$/);
          await d.point(main(d.page).getByRole('region', { name: 'Guest' }), undefined, 2200);
        },
      },
      { en: 'You can now book returning guests without typing their details again. Thank you for watching.', ml: 'ഇനി വീണ്ടും വരുന്ന അതിഥികളുടെ വിവരങ്ങൾ വീണ്ടും ടൈപ്പ് ചെയ്യാതെ ബുക്ക് ചെയ്യാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'reservation-dates-availability',
    module: MODULE,
    category: CATEGORY,
    order: 4,
    title: 'How to Choose Dates and Check Availability While Booking',
    titleMl: 'ബുക്ക് ചെയ്യുമ്പോൾ തീയതി തിരഞ്ഞെടുത്ത് ഒഴിവ് നോക്കുന്ന വിധം',
    description: 'Change the stay dates in the New reservation form and read the room availability table and its reasons.',
    descriptionMl: 'New reservation ഫോമിൽ താമസ തീയതികൾ മാറ്റി റൂം ഒഴിവ് പട്ടികയും അതിലെ കാരണങ്ങളും നോക്കുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to check which rooms are free for the guest’s dates.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. അതിഥിയുടെ തീയതികളിൽ ഏതൊക്കെ റൂമുകൾ ഒഴിവാണെന്ന് എങ്ങനെ നോക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Room Availability, then Calendar, and click New reservation.', ml: 'Room Availability തുറന്ന്, Calendar എടുത്ത്, New reservation ക്ലിക്ക് ചെയ്യുക.', run: (d) => openNewReservation(d) },
      {
        en: 'Under Stay, the check-in date starts as today, and the check-out date as tomorrow. The arrival and departure times are the hotel’s standard times.',
        ml: 'Stay എന്ന ഭാഗത്ത് ചെക്ക്-ഇൻ തീയതി ഇന്നും ചെക്ക്-ഔട്ട് തീയതി നാളെയും ആയി തുടങ്ങുന്നു. വരവിന്റെയും പോക്കിന്റെയും സമയം ഹോട്ടലിന്റെ സാധാരണ സമയമാണ്.',
        run: async (d) => {
          const stay = region(d.page, /Stay/);
          await d.point(stay.getByRole('textbox', { name: 'Check-in date' }), undefined, 1300);
          await d.point(stay.getByRole('textbox', { name: 'Expected arrival' }), undefined, 1300);
        },
      },
      {
        en: 'Look at the Rooms table. For today, some rooms are occupied, one is booked, and one is under maintenance. Those cannot be ticked.',
        ml: 'Rooms പട്ടിക നോക്കുക. ഇന്നത്തേക്ക് ചില റൂമുകളിൽ ആളുണ്ട്, ഒന്ന് ബുക്ക് ചെയ്തതാണ്, ഒന്ന് സർവീസിന് പുറത്താണ്. അവ ടിക്ക് ചെയ്യാനാകില്ല.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(main(d.page).getByRole('table', { name: 'Room availability' }), undefined, 3200);
        },
      },
      {
        en: 'Now change the dates to next week. The table checks every room again for the new dates.',
        ml: 'ഇനി തീയതികൾ അടുത്ത ആഴ്ചയിലേക്ക് മാറ്റുക. പുതിയ തീയതികൾക്കായി പട്ടിക എല്ലാ റൂമുകളും വീണ്ടും പരിശോധിക്കുന്നു.',
        run: (d) => stayDates(d, 7, 9),
      },
      {
        en: 'More rooms are available now. The Availability column always says why a room cannot be booked.',
        ml: 'ഇപ്പോൾ കൂടുതൽ റൂമുകൾ ഒഴിവുണ്ട്. ഒരു റൂം ബുക്ക് ചെയ്യാനാകാത്തത് എന്തുകൊണ്ടാണെന്ന് Availability കോളം എപ്പോഴും പറയും.',
        run: (d) => d.point(main(d.page).getByRole('columnheader', { name: 'Availability' }), 'Availability', 2600),
      },
      {
        en: 'You can narrow the list by room type. Choose Family Suite to see only the suites.',
        ml: 'റൂം തരം അനുസരിച്ച് ലിസ്റ്റ് ചുരുക്കാം. സ്യൂട്ടുകൾ മാത്രം കാണാൻ Family Suite തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          await d.choose(region(d.page, /Rooms/).getByRole('combobox', { name: 'Room type' }), 'Family Suite');
          await d.wait(1200);
        },
      },
      { en: 'Pick a free room, and finish the booking as usual. Thank you for watching.', ml: 'ഒഴിവുള്ള ഒരു റൂം എടുത്ത് സാധാരണ പോലെ ബുക്കിംഗ് പൂർത്തിയാക്കുക. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'reservation-multiple-rooms',
    module: MODULE,
    category: CATEGORY,
    order: 5,
    title: 'How to Add More Than One Room to a Booking',
    titleMl: 'ഒരു ബുക്കിംഗിൽ ഒന്നിലധികം റൂമുകൾ ചേർക്കുന്ന വിധം',
    description: 'Book several rooms for one guest in one reservation: tick them, or let CloudMyHotel pick available rooms.',
    descriptionMl: 'ഒരു അതിഥിക്കായി ഒരു റിസർവേഷനിൽ പല റൂമുകൾ ബുക്ക് ചെയ്യുക: അവ ടിക്ക് ചെയ്യുക, അല്ലെങ്കിൽ ഒഴിവുള്ള റൂമുകൾ CloudMyHotel തിരഞ്ഞെടുക്കട്ടെ.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to book more than one room in one reservation.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു റിസർവേഷനിൽ ഒന്നിലധികം റൂമുകൾ എങ്ങനെ ബുക്ക് ചെയ്യാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Room Availability, then Calendar, click New reservation, and enter the guest and the dates.',
        ml: 'Room Availability തുറന്ന്, Calendar എടുത്ത്, New reservation ക്ലിക്ക് ചെയ്ത്, അതിഥിയും തീയതികളും നൽകുക.',
        run: async (d) => {
          await openNewReservation(d);
          await newGuest(d, 'Rajesh Kumar', '98950 44781');
          await stayDates(d, 10, 12);
        },
      },
      {
        en: 'Under Rooms, set Rooms needed to two, and click Pick available rooms. CloudMyHotel ticks two free rooms for you.',
        ml: 'Rooms എന്ന ഭാഗത്ത് Rooms needed രണ്ട് എന്ന് നൽകി Pick available rooms ക്ലിക്ക് ചെയ്യുക. CloudMyHotel ഒഴിവുള്ള രണ്ട് റൂമുകൾ ടിക്ക് ചെയ്യും.',
        run: async (d) => {
          const rooms = region(d.page, /Rooms/);
          await d.type(rooms.getByRole('spinbutton', { name: 'Rooms needed' }), '2');
          await d.click(rooms.getByRole('button', { name: 'Pick available rooms' }));
          await d.wait(1000);
          await d.keepThumbnail();
        },
      },
      {
        en: 'You can also tick or untick rooms yourself. The count shows how many rooms are selected.',
        ml: 'റൂമുകൾ നിങ്ങൾക്ക് സ്വയം ടിക്ക് ചെയ്യുകയോ ഒഴിവാക്കുകയോ ചെയ്യാം. എത്ര റൂമുകൾ തിരഞ്ഞെടുത്തു എന്ന് എണ്ണം കാണിക്കും.',
        run: (d) => d.point(region(d.page, /Rooms/).getByText(/selected$/), undefined, 2200),
      },
      {
        en: 'The Estimate adds up both rooms for every night, with tax.',
        ml: 'Estimate രണ്ട് റൂമുകളുടെയും എല്ലാ രാത്രികളുടെയും തുക ടാക്സ് സഹിതം കൂട്ടുന്നു.',
        run: (d) => d.point(main(d.page).getByRole('complementary', { name: 'Estimate' }), 'Estimate', 2600),
      },
      {
        en: 'Click Create reservation. One reservation now holds both rooms, and each room can be checked in and out on its own.',
        ml: 'Create reservation ക്ലിക്ക് ചെയ്യുക. ഇപ്പോൾ ഒരു റിസർവേഷനിൽ രണ്ട് റൂമുകളുമുണ്ട്, ഓരോ റൂമും വെവ്വേറെ ചെക്ക്-ഇൻ, ചെക്ക്-ഔട്ട് ചെയ്യാം.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Create reservation' }));
          await d.page.waitForURL(/\/reservations\/[0-9a-f-]{36}$/);
          await d.point(main(d.page).getByRole('region', { name: 'Rooms' }), 'Rooms', 2600);
        },
      },
      { en: 'You can now book several rooms for one guest. For a group with a leader, see the group reservation video. Thank you for watching.', ml: 'ഇനി ഒരു അതിഥിക്കായി പല റൂമുകൾ ബുക്ക് ചെയ്യാം. ലീഡറുള്ള ഒരു ഗ്രൂപ്പിനായി ഗ്രൂപ്പ് റിസർവേഷൻ വീഡിയോ കാണുക. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'reservation-advance',
    module: MODULE,
    category: CATEGORY,
    order: 6,
    title: 'How to Record an Advance Payment on a Booking',
    titleMl: 'ബുക്കിംഗിന് അഡ്വാൻസ് പേയ്‌മെന്റ് രേഖപ്പെടുത്തുന്ന വിധം',
    description: 'Record an advance received for a reservation, with the amount, the payment method, and a reference.',
    descriptionMl: 'ഒരു റിസർവേഷന് ലഭിച്ച അഡ്വാൻസ് തുക, പേയ്‌മെന്റ് രീതി, റഫറൻസ് എന്നിവ സഹിതം രേഖപ്പെടുത്തുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to record an advance payment for a reservation.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു റിസർവേഷന്റെ അഡ്വാൻസ് പേയ്‌മെന്റ് എങ്ങനെ രേഖപ്പെടുത്താമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'When the guest pays while booking, enter the amount under Advance payment in the New reservation form. For a booking already made, open Reservations.',
        ml: 'ബുക്ക് ചെയ്യുമ്പോൾ തന്നെ അതിഥി പണം നൽകിയാൽ New reservation ഫോമിലെ Advance payment-ൽ തുക നൽകുക. നേരത്തെ എടുത്ത ബുക്കിംഗിന് Reservations തുറക്കുക.',
        run: (d) => openMenu(d, 'Reservations'),
      },
      {
        en: 'The Advance column shows what each booking has paid. Click the reservation number to open it.',
        ml: 'ഓരോ ബുക്കിംഗും എത്ര അടച്ചു എന്ന് Advance കോളം കാണിക്കുന്നു. തുറക്കാൻ റിസർവേഷൻ നമ്പറിൽ ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.point(main(d.page).getByRole('columnheader', { name: 'Advance' }), 'Advance', 1500);
          await d.click(main(d.page).getByRole('link', { name: 'GVM-R4', exact: true }));
          await d.page.getByRole('heading', { name: 'GVM-R4', level: 1 }).waitFor();
        },
      },
      {
        en: 'Click Record payment.',
        ml: 'Record payment ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Record payment' }));
          await dialog(d.page, 'Record advance payment').waitFor();
          await d.keepThumbnail();
        },
      },
      {
        en: 'Enter the amount received, and choose how it was paid, for example UPI. Add the UPI reference if you have it.',
        ml: 'ലഭിച്ച തുക നൽകി, എങ്ങനെ അടച്ചു എന്ന് തിരഞ്ഞെടുക്കുക, ഉദാഹരണത്തിന് UPI. UPI റഫറൻസ് ഉണ്ടെങ്കിൽ ചേർക്കുക.',
        run: async (d) => {
          const form = dialog(d.page, 'Record advance payment');
          await d.type(field(form, 'Amount'), '2000');
          await d.choose(field(form, 'Payment method'), 'UPI');
          await d.type(field(form, 'Reference'), 'UPI 4417 2209');
        },
      },
      {
        en: 'Click Record payment. The advance is saved under Payments, and it is taken off the bill at check-out.',
        ml: 'Record payment ക്ലിക്ക് ചെയ്യുക. അഡ്വാൻസ് Payments-ൽ സേവ് ആകുന്നു, ചെക്ക്-ഔട്ട് സമയത്ത് ബില്ലിൽ നിന്ന് കുറയ്ക്കും.',
        run: async (d) => {
          await d.click(dialog(d.page, 'Record advance payment').getByRole('button', { name: 'Record payment' }));
          await dialog(d.page, 'Record advance payment').waitFor({ state: 'hidden', timeout: 20_000 });
          await d.point(main(d.page).getByRole('region', { name: 'Payments' }), 'Payments', 2600);
        },
      },
      { en: 'You can now record advances for bookings. Thank you for watching.', ml: 'ഇനി ബുക്കിംഗുകൾക്ക് അഡ്വാൻസ് രേഖപ്പെടുത്താം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'reservation-discount',
    module: MODULE,
    category: CATEGORY,
    order: 7,
    title: 'How to Apply a Discount to a Booking',
    titleMl: 'ബുക്കിംഗിന് ഡിസ്‌കൗണ്ട് നൽകുന്ന വിധം',
    description: 'Give a lower room rate while booking from the Room Reservation grid, with the reason for the given rate.',
    descriptionMl: 'Room Reservation ഗ്രിഡിൽ നിന്ന് ബുക്ക് ചെയ്യുമ്പോൾ കുറഞ്ഞ റൂം നിരക്ക് നൽകുക, അതിനുള്ള കാരണം സഹിതം.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to give a guest a lower rate when booking.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ബുക്ക് ചെയ്യുമ്പോൾ അതിഥിക്ക് കുറഞ്ഞ നിരക്ക് എങ്ങനെ നൽകാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Reservations, click New reservation, tick the nights of the room, and click Confirm reservation.',
        ml: 'Reservations തുറന്ന് New reservation ക്ലിക്ക് ചെയ്ത്, റൂമിന്റെ രാത്രികൾ ടിക്ക് ചെയ്ത്, Confirm reservation ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await openGrid(d);
          await tickDay(d, '104', 4);
          await tickDay(d, '104', 5);
          await d.click(main(d.page).getByRole('button', { name: 'Confirm reservation' }));
          await dialog(d.page, 'Reservation details').waitFor();
        },
      },
      {
        en: 'Enter the guest’s name and mobile number.',
        ml: 'അതിഥിയുടെ പേരും മൊബൈൽ നമ്പറും നൽകുക.',
        run: async (d) => {
          const form = dialog(d.page, 'Reservation details');
          await d.type(field(form, 'Name'), 'Thomas George');
          await d.type(form.getByRole('textbox', { name: /^Mobile no/ }), '97440 21567');
        },
      },
      {
        en: 'Under Rooms and rates, the actual rate is the room’s normal price. Type the agreed price in Given rate. Here, 3,000 instead of 3,500.',
        ml: 'Rooms and rates-ൽ actual rate റൂമിന്റെ സാധാരണ വിലയാണ്. സമ്മതിച്ച വില Given rate-ൽ ടൈപ്പ് ചെയ്യുക. ഇവിടെ 3,500-ന് പകരം 3,000.',
        run: async (d) => {
          const form = dialog(d.page, 'Reservation details');
          await d.point(form.getByRole('textbox', { name: 'Actual rate for room 104' }), 'Actual rate', 1500);
          await d.type(form.getByRole('textbox', { name: 'Given rate for room 104' }), '3000');
          await d.keepThumbnail();
        },
      },
      {
        en: 'A reason is now required, so everyone can see why the price was lowered. Type it, for example a repeat guest.',
        ml: 'വില കുറച്ചത് എന്തുകൊണ്ടാണെന്ന് എല്ലാവർക്കും കാണാൻ ഇപ്പോൾ ഒരു കാരണം നിർബന്ധമാണ്. അത് ടൈപ്പ് ചെയ്യുക, ഉദാഹരണത്തിന് സ്ഥിരം അതിഥി.',
        run: (d) => d.type(field(dialog(d.page, 'Reservation details'), 'Reason for the given rate'), 'Repeat guest, agreed by manager'),
      },
      {
        en: 'Click Save reservation. The booking is saved with the given rate.',
        ml: 'Save reservation ക്ലിക്ക് ചെയ്യുക. നൽകിയ നിരക്കോടെ ബുക്കിംഗ് സേവ് ആകുന്നു.',
        run: async (d) => {
          const form = dialog(d.page, 'Reservation details');
          await d.click(form.getByRole('button', { name: /^Save reservation/ }));
          await form.waitFor({ state: 'hidden', timeout: 20_000 });
          await d.wait(1200);
        },
      },
      { en: 'Discounts on the final bill, as a fixed amount or a percentage, are given at check-out. They have their own videos. Thank you for watching.', ml: 'അവസാന ബില്ലിലെ ഡിസ്‌കൗണ്ട്, ഒരു നിശ്ചിത തുകയായോ ശതമാനമായോ, ചെക്ക്-ഔട്ട് സമയത്താണ് നൽകുന്നത്. അവയ്ക്ക് വേറെ വീഡിയോകളുണ്ട്. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'edit-reservation',
    module: MODULE,
    category: CATEGORY,
    order: 8,
    title: 'How to Edit a Reservation',
    titleMl: 'ഒരു റിസർവേഷൻ മാറ്റുന്ന വിധം',
    description: 'Change a confirmed reservation’s dates, guests, or rooms with Edit reservation.',
    descriptionMl: 'Edit reservation വഴി ഉറപ്പായ റിസർവേഷന്റെ തീയതികൾ, അതിഥികൾ, റൂമുകൾ എന്നിവ മാറ്റുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to change a reservation.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു റിസർവേഷൻ എങ്ങനെ മാറ്റാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Reservations, and click the reservation number.', ml: 'Reservations തുറന്ന് റിസർവേഷൻ നമ്പറിൽ ക്ലിക്ക് ചെയ്യുക.', run: (d) => openReservation(d, 'GVM-R4') },
      {
        en: 'A confirmed reservation can be edited until the guest checks in. Click Edit reservation.',
        ml: 'അതിഥി ചെക്ക്-ഇൻ ചെയ്യുന്നതുവരെ ഉറപ്പായ റിസർവേഷൻ മാറ്റാം. Edit reservation ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('link', { name: 'Edit reservation' }));
          await d.page.waitForURL(/\/edit$/);
          await region(d.page, /Stay/).waitFor();
          await d.keepThumbnail();
        },
      },
      {
        en: 'The guest wants to stay one more night. Change the check-out date.',
        ml: 'അതിഥിക്ക് ഒരു രാത്രി കൂടി താമസിക്കണം. ചെക്ക്-ഔട്ട് തീയതി മാറ്റുക.',
        run: (d) => setDate(d, region(d.page, /Stay/).getByRole('textbox', { name: 'Check-out date' }), hotelDay(3)),
      },
      {
        en: 'CloudMyHotel checks that the room is still free for the new dates, and the estimate is updated.',
        ml: 'പുതിയ തീയതികളിൽ റൂം ഇപ്പോഴും ഒഴിവാണോ എന്ന് CloudMyHotel പരിശോധിക്കുന്നു, ഏകദേശ തുകയും പുതുക്കുന്നു.',
        run: (d) => d.point(main(d.page).getByRole('complementary', { name: 'Estimate' }), 'Estimate', 2600),
      },
      {
        en: 'Click Save changes. The reservation is saved, and its history records the change.',
        ml: 'Save changes ക്ലിക്ക് ചെയ്യുക. റിസർവേഷൻ സേവ് ആകുന്നു, മാറ്റം അതിന്റെ ചരിത്രത്തിൽ രേഖപ്പെടുത്തുന്നു.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Save changes' }));
          await d.page.waitForURL(/\/reservations\/[0-9a-f-]{36}$/);
          await d.point(main(d.page).getByRole('region', { name: 'Stay' }), 'Stay', 2400);
        },
      },
      { en: 'You can now change reservations when plans change. Thank you for watching.', ml: 'ഇനി പ്ലാനുകൾ മാറുമ്പോൾ റിസർവേഷനുകൾ മാറ്റാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'cancel-reservation',
    module: MODULE,
    category: CATEGORY,
    order: 9,
    title: 'How to Cancel a Reservation',
    titleMl: 'ഒരു റിസർവേഷൻ റദ്ദാക്കുന്ന വിധം',
    description: 'Cancel a confirmed reservation with a reason; the room becomes free for those dates again.',
    descriptionMl: 'കാരണം സഹിതം ഉറപ്പായ റിസർവേഷൻ റദ്ദാക്കുക; ആ തീയതികളിൽ റൂം വീണ്ടും ഒഴിവാകും.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to cancel a reservation.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു റിസർവേഷൻ എങ്ങനെ റദ്ദാക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Reservations, and click the reservation number.', ml: 'Reservations തുറന്ന് റിസർവേഷൻ നമ്പറിൽ ക്ലിക്ക് ചെയ്യുക.', run: (d) => openReservation(d, 'GVM-R4') },
      {
        en: 'Click Cancel reservation.',
        ml: 'Cancel reservation ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Cancel reservation' }));
          await dialog(d.page, /^Cancel reservation/).waitFor();
          await d.keepThumbnail();
        },
      },
      {
        en: 'A reason is required. Type why the booking is cancelled, for example the guest’s plans changed.',
        ml: 'കാരണം നിർബന്ധമാണ്. ബുക്കിംഗ് റദ്ദാക്കുന്നത് എന്തുകൊണ്ടാണെന്ന് ടൈപ്പ് ചെയ്യുക, ഉദാഹരണത്തിന് അതിഥിയുടെ പ്ലാൻ മാറി.',
        run: (d) => d.type(field(dialog(d.page, /^Cancel reservation/), 'Cancellation reason'), 'Guest called: travel plans changed'),
      },
      {
        en: 'Click Cancel reservation to confirm.',
        ml: 'ഉറപ്പാക്കാൻ Cancel reservation ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          const confirm = dialog(d.page, /^Cancel reservation/);
          await d.click(confirm.getByRole('button', { name: 'Cancel reservation' }));
          await confirm.waitFor({ state: 'hidden', timeout: 20_000 });
          await d.wait(1000);
        },
      },
      {
        en: 'The status is now Cancelled, and the room is free again for those dates. Any advance paid can be refunded from this page.',
        ml: 'സ്റ്റാറ്റസ് ഇപ്പോൾ Cancelled ആണ്, ആ തീയതികളിൽ റൂം വീണ്ടും ഒഴിവാണ്. അടച്ച അഡ്വാൻസ് ഈ പേജിൽ നിന്ന് തിരികെ നൽകാം.',
        run: (d) => d.point(main(d.page).getByText('Cancelled', { exact: true }).first(), 'Cancelled', 2800),
      },
      { en: 'You can now cancel reservations. Thank you for watching.', ml: 'ഇനി റിസർവേഷനുകൾ റദ്ദാക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'search-reservations',
    module: MODULE,
    category: CATEGORY,
    order: 10,
    title: 'How to Search and View Reservations',
    titleMl: 'റിസർവേഷനുകൾ തിരഞ്ഞ് കാണുന്ന വിധം',
    description: 'Find reservations by number, guest name, or phone; filter by status, room type, and dates; and open one.',
    descriptionMl: 'നമ്പർ, അതിഥിയുടെ പേര്, ഫോൺ എന്നിവ കൊണ്ട് റിസർവേഷനുകൾ കണ്ടെത്തുക; സ്റ്റാറ്റസ്, റൂം തരം, തീയതികൾ എന്നിവ കൊണ്ട് ഫിൽട്ടർ ചെയ്യുക; ഒന്ന് തുറക്കുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to find and open reservations.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. റിസർവേഷനുകൾ എങ്ങനെ കണ്ടെത്തി തുറക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Reservations from the side menu. Every reservation is listed, the newest first.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Reservations തുറക്കുക. എല്ലാ റിസർവേഷനുകളും ഇവിടെയുണ്ട്, ഏറ്റവും പുതിയത് ആദ്യം.',
        run: async (d) => {
          await openMenu(d, 'Reservations');
          await d.keepThumbnail();
        },
      },
      {
        en: 'Each row shows the guest, the rooms, the dates, the status, the estimated total, and the advance paid.',
        ml: 'ഓരോ വരിയിലും അതിഥി, റൂമുകൾ, തീയതികൾ, സ്റ്റാറ്റസ്, ഏകദേശ ആകെ തുക, അടച്ച അഡ്വാൻസ് എന്നിവ കാണാം.',
        run: (d) => d.point(main(d.page).getByRole('row').filter({ hasText: 'GVM-R4' }), undefined, 3000),
      },
      {
        en: 'Type a reservation number, a guest name, or a phone number, and click Search.',
        ml: 'റിസർവേഷൻ നമ്പറോ അതിഥിയുടെ പേരോ ഫോൺ നമ്പറോ ടൈപ്പ് ചെയ്ത് Search ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.type(main(d.page).getByRole('textbox', { name: 'Search reservations' }), 'Sneha');
          await d.click(main(d.page).getByRole('button', { name: 'Search', exact: true }));
          await d.wait(1400);
        },
      },
      {
        en: 'The filters narrow the list by status, room type, or dates. For example, show only the confirmed bookings that are still to arrive.',
        ml: 'ഫിൽട്ടറുകൾ സ്റ്റാറ്റസ്, റൂം തരം, തീയതികൾ എന്നിവ അനുസരിച്ച് ലിസ്റ്റ് ചുരുക്കുന്നു. ഉദാഹരണത്തിന്, ഇനി വരാനുള്ള ഉറപ്പായ ബുക്കിംഗുകൾ മാത്രം കാണിക്കുക.',
        run: async (d) => {
          await main(d.page).getByRole('textbox', { name: 'Search reservations' }).fill('');
          await d.click(main(d.page).getByRole('button', { name: 'Search', exact: true }));
          await d.choose(main(d.page).getByRole('combobox', { name: 'Status' }), 'Confirmed');
          await d.wait(1400);
        },
      },
      {
        en: 'Click a reservation number to open it, with all its rooms, charges, payments, and history.',
        ml: 'റൂമുകൾ, ചാർജുകൾ, പേയ്‌മെന്റുകൾ, ചരിത്രം എന്നിവ സഹിതം തുറക്കാൻ റിസർവേഷൻ നമ്പറിൽ ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('link', { name: /^GVM-R/ }).first());
          await d.page.waitForURL(/\/reservations\/[0-9a-f-]{36}$/);
          await d.wait(1500);
        },
      },
      { en: 'You can now find any reservation quickly. Thank you for watching.', ml: 'ഇനി ഏത് റിസർവേഷനും വേഗത്തിൽ കണ്ടെത്താം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'group-reservation',
    module: MODULE,
    category: CATEGORY,
    order: 11,
    title: 'How to Make a Group Reservation',
    titleMl: 'ഗ്രൂപ്പ് റിസർവേഷൻ എടുക്കുന്ന വിധം',
    description: 'Book several rooms for a group under one group leader from the Group Reservation grid.',
    descriptionMl: 'Group Reservation ഗ്രിഡിൽ നിന്ന് ഒരു ഗ്രൂപ്പ് ലീഡറുടെ പേരിൽ ഗ്രൂപ്പിനായി പല റൂമുകൾ ബുക്ക് ചെയ്യുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to book rooms for a group.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു ഗ്രൂപ്പിനായി റൂമുകൾ എങ്ങനെ ബുക്ക് ചെയ്യാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Reservations, click New reservation, and then the Group Reservation button at the top. It is the same month grid, for booking at least two rooms together.',
        ml: 'Reservations തുറന്ന് New reservation ക്ലിക്ക് ചെയ്ത്, മുകളിലെ Group Reservation ബട്ടൺ അമർത്തുക. കുറഞ്ഞത് രണ്ട് റൂമുകൾ ഒരുമിച്ച് ബുക്ക് ചെയ്യാനുള്ള അതേ മാസ ഗ്രിഡാണ് ഇത്.',
        run: async (d) => {
          await openGrid(d, true);
          await d.keepThumbnail();
        },
      },
      {
        en: 'Tick the nights for each room of the group. Here, rooms 101 and 104 for the same two nights.',
        ml: 'ഗ്രൂപ്പിലെ ഓരോ റൂമിന്റെയും രാത്രികൾ ടിക്ക് ചെയ്യുക. ഇവിടെ റൂം 101, 104 എന്നിവ ഒരേ രണ്ട് രാത്രികൾക്ക്.',
        run: async (d) => {
          await tickDay(d, '101', 8);
          await tickDay(d, '101', 9);
          await tickDay(d, '104', 8);
          await tickDay(d, '104', 9);
        },
      },
      {
        en: 'Click Confirm group reservation.',
        ml: 'Confirm group reservation ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Confirm group reservation' }));
          await dialog(d.page, 'Group reservation details').waitFor();
        },
      },
      {
        en: 'Enter the group leader, the main guest who is responsible for the group, and the number of adults.',
        ml: 'ഗ്രൂപ്പിന്റെ ഉത്തരവാദിത്തമുള്ള പ്രധാന അതിഥിയായ ഗ്രൂപ്പ് ലീഡറെയും മുതിർന്നവരുടെ എണ്ണവും നൽകുക.',
        run: async (d) => {
          const form = dialog(d.page, 'Group reservation details');
          await d.type(field(form, 'Name'), 'Anil Joseph');
          await d.type(form.getByRole('textbox', { name: /^Mobile no/ }), '94950 77102');
          await d.type(field(form, 'No. of adults'), '4');
        },
      },
      {
        en: 'Both rooms are listed under Rooms and rates. Click Save group reservation.',
        ml: 'രണ്ട് റൂമുകളും Rooms and rates-ൽ കാണാം. Save group reservation ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          const form = dialog(d.page, 'Group reservation details');
          await d.point(form.getByRole('table', { name: 'Rooms and rates' }), undefined, 1500);
          await d.click(form.getByRole('button', { name: /^Save group reservation/ }));
          await form.waitFor({ state: 'hidden', timeout: 20_000 });
          await d.wait(1200);
        },
      },
      {
        en: 'Both rooms now show as reserved under one reservation. At arrival, use Group check-in to check them all in at once.',
        ml: 'രണ്ട് റൂമുകളും ഇപ്പോൾ ഒരു റിസർവേഷനിൽ റിസർവ് ചെയ്തതായി കാണാം. എത്തുമ്പോൾ എല്ലാവരെയും ഒരുമിച്ച് ചെക്ക്-ഇൻ ചെയ്യാൻ Group check-in ഉപയോഗിക്കുക.',
        run: (d) => d.point(main(d.page).getByRole('link', { name: new RegExp(`^Room 101, ${dayLabel(8)}: `) }), undefined, 2600),
      },
      { en: 'You can now make group reservations. Thank you for watching.', ml: 'ഇനി ഗ്രൂപ്പ് റിസർവേഷനുകൾ എടുക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'conference-hall-booking',
    module: MODULE,
    category: CATEGORY,
    order: 12,
    title: 'How to Book a Conference Hall',
    titleMl: 'കോൺഫറൻസ് ഹാൾ ബുക്ക് ചെയ്യുന്ന വിധം',
    description: 'Book a conference hall by the hour, half day, or full day, with the guest, attendees, amount, and advance.',
    descriptionMl: 'മണിക്കൂർ, അര ദിവസം, മുഴുവൻ ദിവസം എന്നിങ്ങനെ കോൺഫറൻസ് ഹാൾ ബുക്ക് ചെയ്യുക; അതിഥി, പങ്കെടുക്കുന്നവർ, തുക, അഡ്വാൻസ് സഹിതം.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    // The demo hotel has no hall yet: the Lotus Hall is added off camera (adding halls has its own video in module C).
    prepare: async (api) => {
      await callApi(api, 'POST', '/conference-halls', { name: 'Lotus Hall', capacity: 60, hourlyRate: '1500.00', halfDayRate: '5000.00', fullDayRate: '9000.00' });
    },
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to book a conference hall.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. കോൺഫറൻസ് ഹാൾ എങ്ങനെ ബുക്ക് ചെയ്യാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Conference Hall from the side menu, and click New booking.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Conference Hall തുറന്ന് New booking ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await openMenu(d, 'Conference Hall');
          await d.click(main(d.page).getByRole('link', { name: 'New booking' }));
          await d.page.getByRole('heading', { name: 'New hall booking', level: 1 }).waitFor();
          await d.keepThumbnail();
        },
      },
      {
        en: 'Choose the hall and the date. The booking type can be hourly, half day, or full day; the times follow from it.',
        ml: 'ഹാളും തീയതിയും തിരഞ്ഞെടുക്കുക. ബുക്കിംഗ് തരം മണിക്കൂറിനോ അര ദിവസത്തിനോ മുഴുവൻ ദിവസത്തിനോ ആകാം; സമയം അതനുസരിച്ച് വരും.',
        run: async (d) => {
          await d.point(field(main(d.page), 'Hall'), 'Hall', 1400);
          await setDate(d, field(main(d.page), 'Date'), hotelDay(5));
          await d.choose(field(main(d.page), 'Booking type'), 'Full day');
        },
      },
      { en: 'Enter how many people will attend.', ml: 'എത്ര പേർ പങ്കെടുക്കുമെന്ന് നൽകുക.', run: (d) => d.type(field(main(d.page), 'Attendees'), '40') },
      {
        en: 'Under Guest, enter who is booking: the name, the company, and the phone number. The purpose is optional.',
        ml: 'Guest എന്ന ഭാഗത്ത് ആരാണ് ബുക്ക് ചെയ്യുന്നതെന്ന് നൽകുക: പേര്, കമ്പനി, ഫോൺ നമ്പർ. ഉദ്ദേശ്യം നൽകണമെന്നില്ല.',
        run: async (d) => {
          await d.type(field(main(d.page), 'Guest name'), 'Deepa Mathew');
          await d.type(field(main(d.page), 'Company'), 'Spice Route Traders');
          await d.type(main(d.page).getByRole('textbox', { name: /^Phone/ }), '98460 31275');
          await d.type(field(main(d.page), 'Purpose'), 'Sales meeting');
        },
      },
      {
        en: 'The amount comes from the hall’s rates, and you can change it. Enter any advance paid; the tax, total, and balance are worked out for you.',
        ml: 'തുക ഹാളിന്റെ നിരക്കുകളിൽ നിന്ന് വരുന്നു, അത് മാറ്റാം. അടച്ച അഡ്വാൻസ് നൽകുക; ടാക്സ്, ആകെ തുക, ബാക്കി എന്നിവ സ്വയം കണക്കാക്കും.',
        run: async (d) => {
          await d.point(field(main(d.page), 'Amount \\(before tax\\)'), undefined, 1500);
          await d.type(field(main(d.page), 'Advance paid'), '3000');
        },
      },
      {
        en: 'Click Book hall. The booking gets its own number and page.',
        ml: 'Book hall ക്ലിക്ക് ചെയ്യുക. ബുക്കിംഗിന് സ്വന്തം നമ്പറും പേജും ലഭിക്കും.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Book hall' }));
          await d.page.waitForURL(/\/conference-hall\/[0-9a-f-]{36}$/);
          await d.wait(1800);
        },
      },
      { en: 'You can now book your conference halls in CloudMyHotel. Thank you for watching.', ml: 'ഇനി CloudMyHotel-ൽ നിങ്ങളുടെ കോൺഫറൻസ് ഹാളുകൾ ബുക്ക് ചെയ്യാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
];
