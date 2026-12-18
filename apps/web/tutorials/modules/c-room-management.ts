// Module C. Room Management (owner request 2026-12-05), scripted from the real screens (tutorials/explore.spec.ts, busy demo
// hotel): Property Setup in Settings (floors, room types, rooms, a room's status), Room Availability (the status grid and
// the calendar), Housekeeping, and conference halls. The busy hotel (see b-dashboard.ts) also has Suresh Kumar, a
// housekeeping staff member, so cleaning tasks can be assigned.
// The Malayalam lines say the same as the English ones; button and page names stay in English, as on screen.
import type { Locator, Page } from '@playwright/test';
import type { Director } from '../kit/director';
import type { TutorialScript } from '../kit/types';

const MODULE = 'C. Room Management';
const CATEGORY = 'room-management';
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const main = (page: Page) => page.getByRole('main');
const dialog = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name });
const tile = (page: Page, room: string) => page.getByTestId(`room-tile-${room}`).filter({ visible: true });
// A table row by the text its first cell starts with (a name cell also holds the description under the name).
const roomRow = (page: Page, room: string) =>
  main(page)
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name: new RegExp(`^${room.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`) }) });

// "YYYY-MM-DD" a number of days from today at the demo hotel (Asia/Kolkata).
function hotelDay(offset: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
}

// Opens Settings from the account menu, then one Property Setup tile (Floors, Room Types, Rooms, Conference Halls).
async function openPropertySetup(d: Director, name: string, tileName: string): Promise<void> {
  await d.click(d.page.getByRole('banner').getByRole('button', { name: new RegExp(name) }));
  const menu = d.page.getByRole('menu', { name: 'Account' });
  await d.click(menu.getByRole('menuitem', { name: 'Settings' }));
  await d.page.getByRole('heading', { name: 'Settings', level: 1 }).waitFor();
  await d.click(main(d.page).getByRole('link', { name: tileName, exact: true }));
  await d.page.getByRole('navigation', { name: 'Property sections' }).waitFor();
}

// Types into a field of a dialog (its label may end with a required-field star).
const field = (scope: Locator, label: string) => scope.getByLabel(new RegExp(`^${label}`));

export const roomManagement: TutorialScript[] = [
  {
    id: 'view-rooms',
    module: MODULE,
    category: CATEGORY,
    order: 1,
    title: 'How to View All Hotel Rooms',
    titleMl: 'ഹോട്ടലിലെ എല്ലാ റൂമുകളും കാണുന്ന വിധം',
    description: 'Open the room list in Settings, read its columns, search and filter it, and download it as Excel or PDF.',
    descriptionMl: 'Settings-ൽ റൂം ലിസ്റ്റ് തുറക്കുക, അതിലെ കോളങ്ങൾ മനസ്സിലാക്കുക, തിരയുകയും ഫിൽട്ടർ ചെയ്യുകയും ചെയ്യുക, Excel അല്ലെങ്കിൽ PDF ആയി ഡൗൺലോഡ് ചെയ്യുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      {
        en: 'Welcome to CloudMyHotel. In this video, you will learn how to see all the rooms of your hotel in one list.',
        ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഹോട്ടലിലെ എല്ലാ റൂമുകളും ഒരു ലിസ്റ്റിൽ എങ്ങനെ കാണാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.',
        run: (d) => d.wait(1500),
      },
      {
        en: 'Open your account menu at the top right, and choose Settings. Then click Rooms, under Property Setup.',
        ml: 'മുകളിൽ വലതുവശത്തുള്ള അക്കൗണ്ട് മെനു തുറന്ന് Settings തിരഞ്ഞെടുക്കുക. തുടർന്ന് Property Setup-ന് താഴെയുള്ള Rooms ക്ലിക്ക് ചെയ്യുക.',
        run: (d, demo) => openPropertySetup(d, demo.users.ADMIN.name, 'Rooms'),
      },
      {
        en: 'The Rooms tab lists every room of this property. Floors, Room Types, and Conference Halls have their own tabs.',
        ml: 'Rooms ടാബിൽ ഈ പ്രോപ്പർട്ടിയിലെ എല്ലാ റൂമുകളും കാണാം. Floors, Room Types, Conference Halls എന്നിവയ്ക്ക് വേറെ ടാബുകൾ ഉണ്ട്.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(d.page.getByRole('navigation', { name: 'Property sections' }), undefined, 2600);
        },
      },
      {
        en: 'For each room you see its floor, room type, how many guests it sleeps, its nightly rate, and the extra-bed rate.',
        ml: 'ഓരോ റൂമിനും അതിന്റെ നില, റൂം തരം, എത്ര അതിഥികൾക്ക് താമസിക്കാം, ഒരു രാത്രിയുടെ നിരക്ക്, എക്സ്ട്രാ ബെഡ് നിരക്ക് എന്നിവ കാണാം.',
        run: (d) => d.point(roomRow(d.page, '101'), undefined, 3200),
      },
      {
        en: 'The last three columns show whether the room is in service, whether a guest is in it, and whether it is clean.',
        ml: 'അവസാനത്തെ മൂന്ന് കോളങ്ങൾ റൂം സർവീസിലാണോ, അതിൽ അതിഥി ഉണ്ടോ, അത് വൃത്തിയുള്ളതാണോ എന്ന് കാണിക്കുന്നു.',
        run: async (d) => {
          await d.point(main(d.page).getByRole('columnheader', { name: 'Operational' }), 'Operational', 1300);
          await d.point(main(d.page).getByRole('columnheader', { name: 'Occupancy' }), 'Occupancy', 1300);
          await d.point(main(d.page).getByRole('columnheader', { name: 'Housekeeping' }), 'Housekeeping', 1300);
        },
      },
      {
        en: 'To find a room, type its number in the search box.',
        ml: 'ഒരു റൂം കണ്ടെത്താൻ അതിന്റെ നമ്പർ സെർച്ച് ബോക്സിൽ ടൈപ്പ് ചെയ്യുക.',
        run: async (d) => {
          await d.type(main(d.page).getByRole('searchbox', { name: 'Search room number' }), '20');
          await roomRow(d.page, '101').waitFor({ state: 'hidden' });
        },
      },
      {
        en: 'Only rooms 201, 202, and 203 are listed. Clear the search to see all rooms again.',
        ml: '201, 202, 203 എന്നീ റൂമുകൾ മാത്രം കാണിക്കുന്നു. എല്ലാ റൂമുകളും വീണ്ടും കാണാൻ സെർച്ച് മായ്ക്കുക.',
        run: async (d) => {
          await d.wait(1800);
          await d.click(main(d.page).getByRole('searchbox', { name: 'Search room number' }));
          await main(d.page).getByRole('searchbox', { name: 'Search room number' }).fill('');
          await roomRow(d.page, '101').waitFor();
        },
      },
      {
        en: 'You can also filter by floor, room type, or operational status. Here, we show the Family Suites.',
        ml: 'നില, റൂം തരം, ഓപ്പറേഷണൽ സ്റ്റാറ്റസ് എന്നിവ അനുസരിച്ചും ഫിൽട്ടർ ചെയ്യാം. ഇവിടെ നമ്മൾ Family Suite-കൾ കാണിക്കുന്നു.',
        run: async (d) => {
          await d.choose(main(d.page).getByRole('combobox', { name: 'Room type' }), 'Family Suite');
          await roomRow(d.page, '101').waitFor({ state: 'hidden' });
          await d.wait(1500);
          await d.choose(main(d.page).getByRole('combobox', { name: 'Room type' }), 'All room types');
          await roomRow(d.page, '101').waitFor();
        },
      },
      {
        en: 'Excel and PDF download the list, for example to print it or share it with your team.',
        ml: 'Excel, PDF എന്നിവ ലിസ്റ്റ് ഡൗൺലോഡ് ചെയ്യുന്നു, ഉദാഹരണത്തിന് പ്രിന്റ് ചെയ്യാനോ ടീമുമായി പങ്കിടാനോ.',
        run: async (d) => {
          await d.point(main(d.page).getByRole('button', { name: 'Excel' }), 'Excel', 1600);
          await d.point(main(d.page).getByRole('button', { name: 'PDF' }), 'PDF', 1600);
        },
      },
      {
        en: 'Add room adds a new room, and the pencil button edits one. Both have their own videos.',
        ml: 'Add room പുതിയ റൂം ചേർക്കുന്നു, പെൻസിൽ ബട്ടൺ ഒരു റൂം എഡിറ്റ് ചെയ്യുന്നു. രണ്ടിനും പ്രത്യേക വീഡിയോകൾ ഉണ്ട്.',
        run: async (d) => {
          await d.point(main(d.page).getByRole('button', { name: 'Add room' }), 'Add room', 1600);
          await d.point(main(d.page).getByRole('button', { name: 'Edit room 101' }), 'Edit', 1600);
        },
      },
      {
        en: 'You can now see all your rooms and their status in one list. Thank you for watching.',
        ml: 'ഇനി എല്ലാ റൂമുകളും അവയുടെ സ്റ്റാറ്റസും ഒരു ലിസ്റ്റിൽ കാണാം. കണ്ടതിന് നന്ദി.',
      },
    ],
  },
  {
    id: 'add-floor',
    module: MODULE,
    category: CATEGORY,
    order: 2,
    title: 'How to Add a Floor',
    titleMl: 'ഒരു നില (ഫ്ലോർ) ചേർക്കുന്ന വിധം',
    description: 'Add a floor in Property Setup, choose where it appears in lists, and deactivate a floor you no longer use.',
    descriptionMl: 'Property Setup-ൽ ഒരു നില ചേർക്കുക, ലിസ്റ്റുകളിൽ അത് എവിടെ കാണണമെന്ന് തീരുമാനിക്കുക, ഉപയോഗിക്കാത്ത നില നിർത്തിവയ്ക്കുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      {
        en: 'Welcome to CloudMyHotel. In this video, you will learn how to add a floor to your property.',
        ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. പ്രോപ്പർട്ടിയിലേക്ക് ഒരു നില എങ്ങനെ ചേർക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.',
        run: (d) => d.wait(1500),
      },
      {
        en: 'Floors group your rooms, on the dashboard and in every room list. Add your floors first, then your room types, then your rooms.',
        ml: 'ഡാഷ്‌ബോർഡിലും എല്ലാ റൂം ലിസ്റ്റുകളിലും നിലകൾ റൂമുകളെ ഗ്രൂപ്പ് ചെയ്യുന്നു. ആദ്യം നിലകൾ, പിന്നെ റൂം തരങ്ങൾ, അതിനുശേഷം റൂമുകൾ ചേർക്കുക.',
        run: (d) => d.wait(2000),
      },
      {
        en: 'Open your account menu, choose Settings, and click Floors.',
        ml: 'അക്കൗണ്ട് മെനു തുറന്ന് Settings തിരഞ്ഞെടുത്ത് Floors ക്ലിക്ക് ചെയ്യുക.',
        run: (d, demo) => openPropertySetup(d, demo.users.ADMIN.name, 'Floors'),
      },
      {
        en: 'This hotel has a Ground Floor and a First Floor. Click Add floor.',
        ml: 'ഈ ഹോട്ടലിന് Ground Floor, First Floor എന്നിവയുണ്ട്. Add floor ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(main(d.page).getByRole('table'), undefined, 1800);
          await d.click(main(d.page).getByRole('button', { name: 'Add floor' }));
          await dialog(d.page, 'Add floor').waitFor();
        },
      },
      {
        en: 'Type the floor’s name, for example Second Floor.',
        ml: 'നിലയുടെ പേര് ടൈപ്പ് ചെയ്യുക, ഉദാഹരണത്തിന് Second Floor.',
        run: (d) => d.type(field(dialog(d.page, 'Add floor'), 'Floor name'), 'Second Floor'),
      },
      {
        en: 'Display order decides where the floor appears in lists. Lower numbers come first, so we type two.',
        ml: 'Display order ലിസ്റ്റുകളിൽ നില എവിടെ കാണണമെന്ന് തീരുമാനിക്കുന്നു. ചെറിയ നമ്പറുകൾ ആദ്യം വരും, അതിനാൽ നമ്മൾ രണ്ട് എന്ന് ടൈപ്പ് ചെയ്യുന്നു.',
        run: (d) => d.type(field(dialog(d.page, 'Add floor'), 'Display order'), '2'),
      },
      {
        en: 'Click Add floor to save it.',
        ml: 'സേവ് ചെയ്യാൻ Add floor ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(dialog(d.page, 'Add floor').getByRole('button', { name: 'Add floor' }));
          await d.page.getByText('Floor added.').waitFor();
        },
      },
      {
        en: 'A message confirms it, and Second Floor is now in the list. You can choose it when you add rooms.',
        ml: 'ഒരു സന്ദേശം അത് സ്ഥിരീകരിക്കുന്നു, Second Floor ഇപ്പോൾ ലിസ്റ്റിലുണ്ട്. റൂമുകൾ ചേർക്കുമ്പോൾ ഇത് തിരഞ്ഞെടുക്കാം.',
        run: (d) => d.point(roomRow(d.page, 'Second Floor'), 'Second Floor', 2600),
      },
      {
        en: 'The pencil button renames a floor. The actions menu next to it deactivates a floor you no longer use, and activates it again later.',
        ml: 'പെൻസിൽ ബട്ടൺ നിലയുടെ പേര് മാറ്റുന്നു. അതിനടുത്തുള്ള ആക്ഷൻസ് മെനു ഉപയോഗിക്കാത്ത നില നിർത്തിവയ്ക്കുകയും പിന്നീട് വീണ്ടും പ്രവർത്തിപ്പിക്കുകയും ചെയ്യുന്നു.',
        run: async (d) => {
          await d.point(main(d.page).getByRole('button', { name: 'Edit floor Second Floor' }), 'Edit', 1800);
          await d.point(main(d.page).getByRole('button', { name: 'Actions for floor Second Floor' }), 'Actions', 1800);
        },
      },
      {
        en: 'Note: floors are never deleted here, so the history of their rooms is kept.',
        ml: 'ശ്രദ്ധിക്കുക: ഇവിടെ നിലകൾ ഡിലീറ്റ് ചെയ്യില്ല, അതിനാൽ അവയിലെ റൂമുകളുടെ ചരിത്രം സൂക്ഷിക്കപ്പെടുന്നു.',
        run: (d) => d.wait(800),
      },
      {
        en: 'You can now add a floor to your property. Thank you for watching.',
        ml: 'ഇനി പ്രോപ്പർട്ടിയിലേക്ക് ഒരു നില ചേർക്കാം. കണ്ടതിന് നന്ദി.',
      },
    ],
  },
  {
    id: 'add-room-type',
    module: MODULE,
    category: CATEGORY,
    order: 3,
    title: 'How to Add a Room Type and Its Rates',
    titleMl: 'ഒരു റൂം തരവും അതിന്റെ നിരക്കുകളും ചേർക്കുന്ന വിധം',
    description: 'Add a room type with its capacity, nightly rate, and extra-bed rate; new rooms of that type start with these values.',
    descriptionMl: 'ശേഷി, ഒരു രാത്രിയുടെ നിരക്ക്, എക്സ്ട്രാ ബെഡ് നിരക്ക് എന്നിവയോടെ ഒരു റൂം തരം ചേർക്കുക; ആ തരത്തിലുള്ള പുതിയ റൂമുകൾ ഈ മൂല്യങ്ങളോടെ തുടങ്ങും.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      {
        en: 'Welcome to CloudMyHotel. In this video, you will learn how to add a room type and set its rates.',
        ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു റൂം തരം ചേർത്ത് അതിന്റെ നിരക്കുകൾ എങ്ങനെ നൽകാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.',
        run: (d) => d.wait(1500),
      },
      {
        en: 'Open your account menu, choose Settings, and click Room Types.',
        ml: 'അക്കൗണ്ട് മെനു തുറന്ന് Settings തിരഞ്ഞെടുത്ത് Room Types ക്ലിക്ക് ചെയ്യുക.',
        run: (d, demo) => openPropertySetup(d, demo.users.ADMIN.name, 'Room Types'),
      },
      {
        en: 'Each room type has a capacity and default rates. This hotel has Deluxe Rooms and Family Suites. Click Add room type.',
        ml: 'ഓരോ റൂം തരത്തിനും ശേഷിയും സാധാരണ നിരക്കുകളും ഉണ്ട്. ഈ ഹോട്ടലിൽ Deluxe Room, Family Suite എന്നിവയുണ്ട്. Add room type ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(main(d.page).getByRole('table'), undefined, 2200);
          await d.click(main(d.page).getByRole('button', { name: 'Add room type' }));
          await dialog(d.page, 'Add room type').waitFor();
        },
      },
      {
        en: 'Type the name of the room type, for example Valley View Room.',
        ml: 'റൂം തരത്തിന്റെ പേര് ടൈപ്പ് ചെയ്യുക, ഉദാഹരണത്തിന് Valley View Room.',
        run: (d) => d.type(field(dialog(d.page, 'Add room type'), 'Name'), 'Valley View Room'),
      },
      {
        en: 'Capacity is how many guests the room sleeps. We type three.',
        ml: 'Capacity എന്നാൽ റൂമിൽ എത്ര അതിഥികൾക്ക് താമസിക്കാം എന്നതാണ്. നമ്മൾ മൂന്ന് എന്ന് ടൈപ്പ് ചെയ്യുന്നു.',
        run: (d) => d.type(field(dialog(d.page, 'Add room type'), 'Capacity'), '3'),
      },
      {
        en: 'The nightly rate is the normal price for one night, before tax. We type four thousand five hundred.',
        ml: 'Nightly rate ഒരു രാത്രിയുടെ സാധാരണ നിരക്കാണ്, ടാക്സിന് മുമ്പ്. നമ്മൾ നാലായിരത്തി അഞ്ഞൂറ് എന്ന് ടൈപ്പ് ചെയ്യുന്നു.',
        run: (d) => d.type(field(dialog(d.page, 'Add room type'), 'Nightly rate'), '4500'),
      },
      {
        en: 'The extra-bed rate is charged per extra bed, per night. We type seven hundred.',
        ml: 'Extra-bed rate ഓരോ എക്സ്ട്രാ ബെഡിനും ഓരോ രാത്രിക്കും ഈടാക്കുന്നു. നമ്മൾ എഴുനൂറ് എന്ന് ടൈപ്പ് ചെയ്യുന്നു.',
        run: (d) => d.type(field(dialog(d.page, 'Add room type'), 'Extra-bed rate'), '700'),
      },
      {
        en: 'A short description helps your team, for example: balcony with a view of the tea gardens.',
        ml: 'ഒരു ചെറിയ വിവരണം ടീമിനെ സഹായിക്കും, ഉദാഹരണത്തിന്: തേയിലത്തോട്ടത്തിന്റെ കാഴ്ചയുള്ള ബാൽക്കണി.',
        run: (d) => d.type(field(dialog(d.page, 'Add room type'), 'Description'), 'Balcony with a view of the tea gardens'),
      },
      {
        en: 'Click Add room type to save it.',
        ml: 'സേവ് ചെയ്യാൻ Add room type ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(dialog(d.page, 'Add room type').getByRole('button', { name: 'Add room type' }));
          await d.page.getByText('Room type added.').waitFor();
        },
      },
      {
        en: 'The new room type is in the list. When you add a room of this type, its capacity and rates are filled in from here, and you can still change them for one room.',
        ml: 'പുതിയ റൂം തരം ലിസ്റ്റിലുണ്ട്. ഈ തരത്തിലുള്ള റൂം ചേർക്കുമ്പോൾ ശേഷിയും നിരക്കുകളും ഇവിടെ നിന്ന് എടുക്കും; ഒരു റൂമിന് മാത്രം അവ മാറ്റാനും കഴിയും.',
        run: (d) => d.point(roomRow(d.page, 'Valley View Room'), 'Valley View Room', 3600),
      },
      {
        en: 'Note: changing a room type’s rates later does not change the rooms you already have. Edit those rooms to change their rates.',
        ml: 'ശ്രദ്ധിക്കുക: റൂം തരത്തിന്റെ നിരക്കുകൾ പിന്നീട് മാറ്റിയാൽ നിലവിലുള്ള റൂമുകളുടെ നിരക്ക് മാറില്ല. അവയുടെ നിരക്ക് മാറ്റാൻ ആ റൂമുകൾ എഡിറ്റ് ചെയ്യുക.',
        run: (d) => d.wait(800),
      },
      {
        en: 'You can now add room types and their rates. Thank you for watching.',
        ml: 'ഇനി റൂം തരങ്ങളും അവയുടെ നിരക്കുകളും ചേർക്കാം. കണ്ടതിന് നന്ദി.',
      },
    ],
  },
  {
    id: 'add-room',
    module: MODULE,
    category: CATEGORY,
    order: 4,
    title: 'How to Add a New Room',
    titleMl: 'ഒരു പുതിയ റൂം ചേർക്കുന്ന വിധം',
    description: 'Add a room with its number, floor, and room type; its capacity and rates come from the room type unless you change them.',
    descriptionMl: 'നമ്പർ, നില, റൂം തരം എന്നിവയോടെ ഒരു റൂം ചേർക്കുക; മാറ്റിയില്ലെങ്കിൽ ശേഷിയും നിരക്കുകളും റൂം തരത്തിൽ നിന്ന് എടുക്കും.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      {
        en: 'Welcome to CloudMyHotel. In this video, you will learn how to add a new room.',
        ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു പുതിയ റൂം എങ്ങനെ ചേർക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.',
        run: (d) => d.wait(1500),
      },
      {
        en: 'Open your account menu, choose Settings, and click Rooms. Then click Add room.',
        ml: 'അക്കൗണ്ട് മെനു തുറന്ന് Settings തിരഞ്ഞെടുത്ത് Rooms ക്ലിക്ക് ചെയ്യുക. തുടർന്ന് Add room ക്ലിക്ക് ചെയ്യുക.',
        run: async (d, demo) => {
          await openPropertySetup(d, demo.users.ADMIN.name, 'Rooms');
          await d.keepThumbnail();
          await d.click(main(d.page).getByRole('button', { name: 'Add room' }));
          await dialog(d.page, 'Add room').waitFor();
        },
      },
      {
        en: 'Type the room number. We add room 105.',
        ml: 'റൂം നമ്പർ ടൈപ്പ് ചെയ്യുക. നമ്മൾ റൂം 105 ചേർക്കുന്നു.',
        run: (d) => d.type(field(dialog(d.page, 'Add room'), 'Room number'), '105'),
      },
      {
        en: 'Choose the floor the room is on, and its room type.',
        ml: 'റൂം ഏത് നിലയിലാണെന്നും അതിന്റെ റൂം തരവും തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          await d.choose(field(dialog(d.page, 'Add room'), 'Floor'), 'Ground Floor');
          await d.choose(field(dialog(d.page, 'Add room'), 'Room type'), 'Deluxe Room');
        },
      },
      {
        en: 'Leave capacity, nightly rate, and extra-bed rate empty to use the room type’s values, or type different values for this room.',
        ml: 'റൂം തരത്തിന്റെ മൂല്യങ്ങൾ ഉപയോഗിക്കാൻ Capacity, Nightly rate, Extra-bed rate എന്നിവ ഒഴിച്ചിടുക, അല്ലെങ്കിൽ ഈ റൂമിനായി വേറെ മൂല്യങ്ങൾ ടൈപ്പ് ചെയ്യുക.',
        run: async (d) => {
          await d.point(field(dialog(d.page, 'Add room'), 'Capacity'), undefined, 1300);
          await d.point(field(dialog(d.page, 'Add room'), 'Nightly rate'), undefined, 1300);
          await d.point(field(dialog(d.page, 'Add room'), 'Extra-bed rate'), undefined, 1300);
        },
      },
      {
        en: 'Max extra beds is how many extra beds this room can take. We type one.',
        ml: 'Max extra beds ഈ റൂമിൽ എത്ര എക്സ്ട്രാ ബെഡുകൾ ഇടാം എന്നതാണ്. നമ്മൾ ഒന്ന് എന്ന് ടൈപ്പ് ചെയ്യുന്നു.',
        run: (d) => d.type(field(dialog(d.page, 'Add room'), 'Max extra beds'), '1'),
      },
      {
        en: 'Notes are optional, for example: near the garden. Click Add room to save.',
        ml: 'Notes ഓപ്ഷണലാണ്, ഉദാഹരണത്തിന്: പൂന്തോട്ടത്തിന് അടുത്ത്. സേവ് ചെയ്യാൻ Add room ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.type(field(dialog(d.page, 'Add room'), 'Notes'), 'Near the garden');
          await d.click(dialog(d.page, 'Add room').getByRole('button', { name: 'Add room' }));
          await d.page.getByText('Room 105 added.').waitFor();
        },
      },
      {
        en: 'Room 105 is now in the list, with the Deluxe Room capacity and rates.',
        ml: 'റൂം 105 ഇപ്പോൾ ലിസ്റ്റിലുണ്ട്, Deluxe Room-ന്റെ ശേഷിയും നിരക്കുകളും സഹിതം.',
        run: (d) => d.point(roomRow(d.page, '105'), 'Room 105', 2800),
      },
      {
        en: 'It is also on the dashboard, ready for guests.',
        ml: 'ഇത് ഡാഷ്‌ബോർഡിലും ഉണ്ട്, അതിഥികൾക്കായി തയ്യാർ.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Dashboard', exact: true }));
          await d.point(tile(d.page, '105'), 'Room 105', 2400);
        },
      },
      {
        en: 'You can now add new rooms to your property. Thank you for watching.',
        ml: 'ഇനി പ്രോപ്പർട്ടിയിലേക്ക് പുതിയ റൂമുകൾ ചേർക്കാം. കണ്ടതിന് നന്ദി.',
      },
    ],
  },
  {
    id: 'edit-room',
    module: MODULE,
    category: CATEGORY,
    order: 5,
    title: 'How to Edit Room Details',
    titleMl: 'റൂമിന്റെ വിവരങ്ങൾ എഡിറ്റ് ചെയ്യുന്ന വിധം',
    description: 'Change a room’s rate, capacity, extra beds, or notes.',
    descriptionMl: 'ഒരു റൂമിന്റെ നിരക്ക്, ശേഷി, എക്സ്ട്രാ ബെഡുകൾ അല്ലെങ്കിൽ കുറിപ്പുകൾ മാറ്റുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      {
        en: 'Welcome to CloudMyHotel. In this video, you will learn how to change a room’s details.',
        ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു റൂമിന്റെ വിവരങ്ങൾ എങ്ങനെ മാറ്റാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.',
        run: (d) => d.wait(1500),
      },
      {
        en: 'Open your account menu, choose Settings, and click Rooms.',
        ml: 'അക്കൗണ്ട് മെനു തുറന്ന് Settings തിരഞ്ഞെടുത്ത് Rooms ക്ലിക്ക് ചെയ്യുക.',
        run: (d, demo) => openPropertySetup(d, demo.users.ADMIN.name, 'Rooms'),
      },
      {
        en: 'Click the pencil button of the room you want to change. We edit room 202.',
        ml: 'മാറ്റേണ്ട റൂമിന്റെ പെൻസിൽ ബട്ടൺ ക്ലിക്ക് ചെയ്യുക. നമ്മൾ റൂം 202 എഡിറ്റ് ചെയ്യുന്നു.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.click(main(d.page).getByRole('button', { name: 'Edit room 202' }));
          await dialog(d.page, 'Edit room 202').waitFor();
        },
      },
      {
        en: 'The form shows the room’s current details. Change the nightly rate: we type five thousand two hundred.',
        ml: 'ഫോമിൽ റൂമിന്റെ ഇപ്പോഴത്തെ വിവരങ്ങൾ കാണാം. Nightly rate മാറ്റുക: നമ്മൾ അയ്യായിരത്തി ഇരുനൂറ് എന്ന് ടൈപ്പ് ചെയ്യുന്നു.',
        run: (d) => d.type(field(dialog(d.page, 'Edit room 202'), 'Nightly rate'), '5200'),
      },
      {
        en: 'This suite can also take one extra bed, so we set Max extra beds to one.',
        ml: 'ഈ സ്യൂട്ടിൽ ഒരു എക്സ്ട്രാ ബെഡ് കൂടി ഇടാം, അതിനാൽ Max extra beds ഒന്ന് ആക്കുന്നു.',
        run: (d) => d.type(field(dialog(d.page, 'Edit room 202'), 'Max extra beds'), '1'),
      },
      {
        en: 'Add a note for your team if needed. Then click Save room.',
        ml: 'ആവശ്യമെങ്കിൽ ടീമിനായി ഒരു കുറിപ്പ് ചേർക്കുക. തുടർന്ന് Save room ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.type(field(dialog(d.page, 'Edit room 202'), 'Notes'), 'Corner suite with two windows');
          await d.click(dialog(d.page, 'Edit room 202').getByRole('button', { name: 'Save room' }));
          await d.page.getByText('Room 202 saved.').waitFor();
        },
      },
      {
        en: 'The list shows the new rate. New bookings and check-ins of room 202 use it from now on.',
        ml: 'ലിസ്റ്റിൽ പുതിയ നിരക്ക് കാണാം. ഇനി മുതൽ റൂം 202-ന്റെ പുതിയ ബുക്കിംഗുകളും ചെക്ക്-ഇന്നുകളും ഇത് ഉപയോഗിക്കും.',
        run: (d) => d.point(roomRow(d.page, '202'), '5200.00 a night', 2800),
      },
      {
        en: 'Note: bookings made before the change keep the rate they were made with.',
        ml: 'ശ്രദ്ധിക്കുക: മാറ്റത്തിന് മുമ്പ് എടുത്ത ബുക്കിംഗുകൾ അന്നത്തെ നിരക്ക് തന്നെ നിലനിർത്തും.',
        run: (d) => d.wait(800),
      },
      {
        en: 'You can now change a room’s details whenever you need to. Thank you for watching.',
        ml: 'ഇനി ആവശ്യമുള്ളപ്പോൾ ഒരു റൂമിന്റെ വിവരങ്ങൾ മാറ്റാം. കണ്ടതിന് നന്ദി.',
      },
    ],
  },
  {
    id: 'room-out-of-service',
    module: MODULE,
    category: CATEGORY,
    order: 6,
    title: 'How to Put a Room Under Maintenance',
    titleMl: 'അറ്റകുറ്റപ്പണിക്കായി ഒരു റൂം സർവീസിൽ നിന്ന് മാറ്റുന്ന വിധം',
    description: 'Put a room under maintenance with a reason, so that nobody books it or checks a guest into it.',
    descriptionMl: 'ഒരു കാരണം സഹിതം റൂം Maintenance ആക്കുക, അങ്ങനെ ആരും അത് ബുക്ക് ചെയ്യുകയോ അതിൽ അതിഥിയെ ചെക്ക് ഇൻ ചെയ്യുകയോ ഇല്ല.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      {
        en: 'Welcome to CloudMyHotel. In this video, you will learn how to put a room under maintenance, for example for a repair.',
        ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു റൂം സർവീസിൽ നിന്ന് എങ്ങനെ മാറ്റാമെന്ന് ഈ വീഡിയോയിൽ കാണാം, ഉദാഹരണത്തിന് ഒരു അറ്റകുറ്റപ്പണിക്കായി.',
        run: (d) => d.wait(1500),
      },
      {
        en: 'Room 202 is available on the dashboard, but its air conditioner needs a repair.',
        ml: 'ഡാഷ്‌ബോർഡിൽ റൂം 202 Available ആണ്, പക്ഷേ അതിന്റെ എയർ കണ്ടീഷണർ നന്നാക്കണം.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(tile(d.page, '202'), 'Available', 2400);
        },
      },
      {
        en: 'Open your account menu, choose Settings, and click Rooms. Then click the pencil button of room 202.',
        ml: 'അക്കൗണ്ട് മെനു തുറന്ന് Settings തിരഞ്ഞെടുത്ത് Rooms ക്ലിക്ക് ചെയ്യുക. തുടർന്ന് റൂം 202-ന്റെ പെൻസിൽ ബട്ടൺ ക്ലിക്ക് ചെയ്യുക.',
        run: async (d, demo) => {
          await openPropertySetup(d, demo.users.ADMIN.name, 'Rooms');
          await d.click(main(d.page).getByRole('button', { name: 'Edit room 202' }));
          await dialog(d.page, 'Edit room 202').waitFor();
        },
      },
      {
        en: 'Set Operational status to Maintenance.',
        ml: 'Operational status, Maintenance ആക്കുക.',
        run: (d) => d.choose(field(dialog(d.page, 'Edit room 202'), 'Operational status'), 'Maintenance'),
      },
      {
        en: 'In Notes, write why, so your team knows. For example: air conditioner repair.',
        ml: 'ടീമിന് അറിയാൻ, എന്തുകൊണ്ടെന്ന് Notes-ൽ എഴുതുക. ഉദാഹരണത്തിന്: എയർ കണ്ടീഷണർ റിപ്പയർ.',
        run: (d) => d.type(field(dialog(d.page, 'Edit room 202'), 'Notes'), 'Air conditioner repair'),
      },
      {
        en: 'Click Save room.',
        ml: 'Save room ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(dialog(d.page, 'Edit room 202').getByRole('button', { name: 'Save room' }));
          await d.page.getByText('Room 202 saved.').waitFor();
        },
      },
      {
        en: 'The list now shows room 202 as under maintenance.',
        ml: 'ലിസ്റ്റിൽ ഇപ്പോൾ റൂം 202 Maintenance ആയി കാണിക്കുന്നു.',
        run: (d) => d.point(roomRow(d.page, '202'), 'Maintenance', 2400),
      },
      {
        en: 'On the dashboard, the room is red, and its details show your note. It cannot be booked or checked in until you make it active again.',
        ml: 'ഡാഷ്‌ബോർഡിൽ റൂം ചുവപ്പാണ്, അതിന്റെ വിവരങ്ങളിൽ നിങ്ങളുടെ കുറിപ്പ് കാണാം. വീണ്ടും Active ആക്കുന്നതുവരെ ഇത് ബുക്ക് ചെയ്യാനോ ചെക്ക് ഇൻ ചെയ്യാനോ കഴിയില്ല.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Dashboard', exact: true }));
          await d.point(tile(d.page, '202'), 'Maintenance', 2600);
        },
      },
      {
        en: 'Note: a room with a guest in it cannot be put under maintenance. Check the guest out, or move them to another room, first.',
        ml: 'ശ്രദ്ധിക്കുക: അതിഥി താമസിക്കുന്ന റൂം സർവീസിൽ നിന്ന് മാറ്റാൻ കഴിയില്ല. ആദ്യം അതിഥിയെ ചെക്ക്-ഔട്ട് ചെയ്യുക, അല്ലെങ്കിൽ മറ്റൊരു റൂമിലേക്ക് മാറ്റുക.',
        run: (d) => d.wait(800),
      },
      {
        en: 'You can now put a room under maintenance while it is being repaired. Thank you for watching.',
        ml: 'ഇനി അറ്റകുറ്റപ്പണി നടക്കുമ്പോൾ ഒരു റൂം സർവീസിൽ നിന്ന് മാറ്റാം. കണ്ടതിന് നന്ദി.',
      },
    ],
  },
  {
    id: 'room-back-in-service',
    module: MODULE,
    category: CATEGORY,
    order: 7,
    title: 'How to Make a Room Available Again',
    titleMl: 'ഒരു റൂം വീണ്ടും ലഭ്യമാക്കുന്ന വിധം',
    description: 'Put a room that was under maintenance back in service, so it can be booked and checked in again.',
    descriptionMl: 'Maintenance ആയിരുന്ന റൂം വീണ്ടും സർവീസിലാക്കുക, അങ്ങനെ അത് വീണ്ടും ബുക്ക് ചെയ്യാനും ചെക്ക് ഇൻ ചെയ്യാനും കഴിയും.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      {
        en: 'Welcome to CloudMyHotel. In this video, you will learn how to make a room available again after a repair.',
        ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. അറ്റകുറ്റപ്പണിക്ക് ശേഷം ഒരു റൂം വീണ്ടും എങ്ങനെ ലഭ്യമാക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.',
        run: (d) => d.wait(1500),
      },
      {
        en: 'Room 203 is under maintenance for a bathroom renovation. The work is finished, so we put it back in service.',
        ml: 'ബാത്ത്റൂം നവീകരണത്തിനായി റൂം 203 Maintenance ആണ്. പണി കഴിഞ്ഞു, അതിനാൽ നമ്മൾ അത് വീണ്ടും സർവീസിലാക്കുന്നു.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(tile(d.page, '203'), 'Maintenance', 2600);
        },
      },
      {
        en: 'Open your account menu, choose Settings, and click Rooms. Then click the pencil button of room 203.',
        ml: 'അക്കൗണ്ട് മെനു തുറന്ന് Settings തിരഞ്ഞെടുത്ത് Rooms ക്ലിക്ക് ചെയ്യുക. തുടർന്ന് റൂം 203-ന്റെ പെൻസിൽ ബട്ടൺ ക്ലിക്ക് ചെയ്യുക.',
        run: async (d, demo) => {
          await openPropertySetup(d, demo.users.ADMIN.name, 'Rooms');
          await d.click(main(d.page).getByRole('button', { name: 'Edit room 203' }));
          await dialog(d.page, 'Edit room 203').waitFor();
        },
      },
      {
        en: 'Set Operational status back to Active.',
        ml: 'Operational status വീണ്ടും Active ആക്കുക.',
        run: (d) => d.choose(field(dialog(d.page, 'Edit room 203'), 'Operational status'), 'Active'),
      },
      {
        en: 'Clear the old note about the renovation, and click Save room.',
        ml: 'നവീകരണത്തെക്കുറിച്ചുള്ള പഴയ കുറിപ്പ് മായ്ച്ച് Save room ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(field(dialog(d.page, 'Edit room 203'), 'Notes'));
          await field(dialog(d.page, 'Edit room 203'), 'Notes').fill('');
          await d.click(dialog(d.page, 'Edit room 203').getByRole('button', { name: 'Save room' }));
          await d.page.getByText('Room 203 saved.').waitFor();
        },
      },
      {
        en: 'Room 203 is active again.',
        ml: 'റൂം 203 വീണ്ടും Active ആണ്.',
        run: (d) => d.point(roomRow(d.page, '203'), 'Active', 2200),
      },
      {
        en: 'On the dashboard, it is now available, and you can book it or check a guest in.',
        ml: 'ഡാഷ്‌ബോർഡിൽ ഇപ്പോൾ ഇത് Available ആണ്, ഇത് ബുക്ക് ചെയ്യാനോ അതിഥിയെ ചെക്ക് ഇൻ ചെയ്യാനോ കഴിയും.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Dashboard', exact: true }));
          await tile(d.page, '203').getByText('Available', { exact: true }).waitFor();
          await d.point(tile(d.page, '203'), 'Available', 2600);
        },
      },
      {
        en: 'Note: if the room also needs cleaning after the work, add a housekeeping task for it.',
        ml: 'ശ്രദ്ധിക്കുക: പണിക്ക് ശേഷം റൂം വൃത്തിയാക്കേണ്ടതുണ്ടെങ്കിൽ, അതിനായി ഒരു ഹൗസ്‌കീപ്പിംഗ് ടാസ്ക് ചേർക്കുക.',
        run: (d) => d.wait(800),
      },
      {
        en: 'You can now make a room available again after maintenance. Thank you for watching.',
        ml: 'ഇനി അറ്റകുറ്റപ്പണിക്ക് ശേഷം ഒരു റൂം വീണ്ടും ലഭ്യമാക്കാം. കണ്ടതിന് നന്ദി.',
      },
    ],
  },
  {
    id: 'room-availability',
    module: MODULE,
    category: CATEGORY,
    order: 8,
    title: 'How to Check Room Availability for Dates',
    titleMl: 'തീയതികൾക്ക് റൂം ലഭ്യത പരിശോധിക്കുന്ന വിധം',
    description: 'See which rooms are free, reserved, checked in, or under maintenance on each day, for the next 31 days or between two dates, and download it.',
    descriptionMl: 'അടുത്ത 31 ദിവസത്തേക്കോ രണ്ട് തീയതികൾക്കിടയിലോ ഓരോ ദിവസവും ഏതൊക്കെ റൂമുകൾ ഒഴിവാണ്, റിസർവ് ചെയ്തു, ചെക്ക് ഇൻ ചെയ്തു, സർവീസിലില്ല എന്ന് കാണുക, ഡൗൺലോഡ് ചെയ്യുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      {
        en: 'Welcome to CloudMyHotel. In this video, you will learn how to check which rooms are free on the dates a guest asks for.',
        ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. അതിഥി ചോദിക്കുന്ന തീയതികളിൽ ഏതൊക്കെ റൂമുകൾ ഒഴിവാണെന്ന് എങ്ങനെ പരിശോധിക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.',
        run: (d) => d.wait(1500),
      },
      {
        en: 'In the menu, under Reservations, click Room Availability.',
        ml: 'മെനുവിൽ Reservations-ന് താഴെ Room Availability ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Room Availability' }));
          await d.page.getByRole('heading', { name: 'Room Availability Status', level: 1 }).waitFor();
        },
      },
      {
        en: 'The table shows every room, and one column for each day. It starts with today and the next thirty-one days.',
        ml: 'പട്ടികയിൽ എല്ലാ റൂമുകളും, ഓരോ ദിവസത്തിനും ഒരു കോളവും ഉണ്ട്. ഇന്ന് മുതൽ അടുത്ത മുപ്പത്തിയൊന്ന് ദിവസം കാണിക്കുന്നു.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(main(d.page).getByRole('table', { name: 'Room availability status' }), undefined, 2800);
        },
      },
      {
        en: 'Each letter is that room’s status on that day: A is available, R is reserved, C is checked in, and M is under maintenance.',
        ml: 'ഓരോ അക്ഷരവും ആ ദിവസത്തെ റൂമിന്റെ സ്റ്റാറ്റസാണ്: A ലഭ്യം, R റിസർവ് ചെയ്തത്, C ചെക്ക് ഇൻ ചെയ്തത്, O സർവീസിലില്ല.',
        run: (d) => d.point(main(d.page).getByRole('list', { name: 'Legend' }), undefined, 3600),
      },
      {
        en: 'For example, room 103 is reserved for today and tomorrow, and room 203 is under maintenance.',
        ml: 'ഉദാഹരണത്തിന്, റൂം 103 ഇന്നും നാളെയും റിസർവ് ചെയ്തിരിക്കുന്നു, റൂം 203 സർവീസിലില്ല.',
        run: async (d) => {
          await d.point(main(d.page).getByRole('row').filter({ has: d.page.getByRole('rowheader', { name: /^103 / }) }), 'Room 103', 2000);
          await d.point(main(d.page).getByRole('row').filter({ has: d.page.getByRole('rowheader', { name: /^203 / }) }), 'Room 203', 2000);
        },
      },
      {
        en: 'To check other dates, choose By Date, then the from date and the to date. We look at the next week.',
        ml: 'മറ്റ് തീയതികൾ പരിശോധിക്കാൻ By Date തിരഞ്ഞെടുത്ത്, From date, To date എന്നിവ നൽകുക. നമ്മൾ അടുത്ത ആഴ്ച നോക്കുന്നു.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('radio', { name: 'By Date' }));
          const from = main(d.page).getByLabel('From date');
          await d.click(from);
          await from.fill(hotelDay(7));
          const to = main(d.page).getByLabel('To date');
          await d.click(to);
          await to.fill(hotelDay(13));
        },
      },
      {
        en: 'Click Search. The table now shows just those days.',
        ml: 'Search ക്ലിക്ക് ചെയ്യുക. പട്ടികയിൽ ഇപ്പോൾ ആ ദിവസങ്ങൾ മാത്രം കാണാം.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Search' }));
          await d.wait(800);
          await d.point(main(d.page).getByRole('table', { name: 'Room availability status' }), undefined, 2000);
        },
      },
      {
        en: 'Download saves the table as a spreadsheet file, which opens in Excel.',
        ml: 'Download പട്ടിക ഒരു സ്പ്രെഡ്ഷീറ്റ് ഫയലായി സേവ് ചെയ്യുന്നു, അത് Excel-ൽ തുറക്കാം.',
        run: (d) => d.point(main(d.page).getByRole('button', { name: 'Download' }), 'Download', 2000),
      },
      {
        en: 'Note: the Calendar tab shows the same bookings with guest names. It has its own video.',
        ml: 'ശ്രദ്ധിക്കുക: Calendar ടാബ് ഇതേ ബുക്കിംഗുകൾ അതിഥികളുടെ പേരുകൾ സഹിതം കാണിക്കുന്നു. അതിന് പ്രത്യേക വീഡിയോ ഉണ്ട്.',
        run: (d) => d.point(main(d.page).getByRole('navigation', { name: 'Room availability sections' }).getByRole('link', { name: 'Calendar' }), 'Calendar', 2000),
      },
      {
        en: 'You can now check which rooms are free on any dates. Thank you for watching.',
        ml: 'ഇനി ഏത് തീയതികളിലും ഏതൊക്കെ റൂമുകൾ ഒഴിവാണെന്ന് പരിശോധിക്കാം. കണ്ടതിന് നന്ദി.',
      },
    ],
  },
  {
    id: 'room-calendar',
    module: MODULE,
    category: CATEGORY,
    order: 9,
    title: 'How to Use the Room Calendar',
    titleMl: 'റൂം കലണ്ടർ ഉപയോഗിക്കുന്ന വിധം',
    description: 'See every booking per room by day, week, or month; move between dates; find a reservation; and start a new one from an empty day.',
    descriptionMl: 'ഓരോ റൂമിന്റെയും ബുക്കിംഗുകൾ ദിവസം, ആഴ്ച, മാസം എന്നിങ്ങനെ കാണുക; തീയതികൾക്കിടയിൽ നീങ്ങുക; ഒരു റിസർവേഷൻ കണ്ടെത്തുക; ഒഴിഞ്ഞ ദിവസത്തിൽ നിന്ന് പുതിയത് തുടങ്ങുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      {
        en: 'Welcome to CloudMyHotel. In this video, you will learn how to use the room calendar.',
        ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. റൂം കലണ്ടർ എങ്ങനെ ഉപയോഗിക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.',
        run: (d) => d.wait(1500),
      },
      {
        en: 'Click Room Availability in the menu, then the Calendar tab.',
        ml: 'മെനുവിൽ Room Availability ക്ലിക്ക് ചെയ്ത്, തുടർന്ന് Calendar ടാബ് ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Room Availability' }));
          await d.click(main(d.page).getByRole('navigation', { name: 'Room availability sections' }).getByRole('link', { name: 'Calendar' }));
          await d.page.getByRole('heading', { name: 'Calendar', level: 1 }).waitFor();
        },
      },
      {
        en: 'Each row is a room, grouped by floor, and each column is a day. A coloured bar is a booking, with its number and the guest’s name.',
        ml: 'ഓരോ വരിയും ഒരു റൂമാണ്, നിലകൾ അനുസരിച്ച്; ഓരോ കോളവും ഒരു ദിവസവും. നിറമുള്ള ബാർ ഒരു ബുക്കിംഗാണ്, അതിന്റെ നമ്പറും അതിഥിയുടെ പേരും സഹിതം.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(main(d.page).getByRole('link', { name: /, room 102, Meera Krishnan/ }), 'Booking', 3000);
        },
      },
      {
        en: 'The colours show if the guest is still to arrive, in house, or checked out.',
        ml: 'അതിഥി ഇനി എത്താനുണ്ടോ, താമസിക്കുന്നുണ്ടോ, ചെക്ക്-ഔട്ട് ചെയ്തോ എന്ന് നിറങ്ങൾ കാണിക്കുന്നു.',
        run: (d) => d.point(main(d.page).getByRole('list', { name: 'Legend' }), undefined, 2400),
      },
      {
        en: 'Choose Day, Week, or Month to see more or fewer days. We choose Month.',
        ml: 'കൂടുതലോ കുറവോ ദിവസങ്ങൾ കാണാൻ Day, Week, Month എന്നിവയിൽ ഒന്ന് തിരഞ്ഞെടുക്കുക. നമ്മൾ Month തിരഞ്ഞെടുക്കുന്നു.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('radio', { name: 'month' }));
          await d.wait(1200);
        },
      },
      {
        en: 'The arrows move to the previous or next month, and Today comes back to today.',
        ml: 'അമ്പടയാളങ്ങൾ മുമ്പത്തെയോ അടുത്തതോ ആയ മാസത്തിലേക്ക് നീങ്ങുന്നു, Today ഇന്നത്തെ ദിവസത്തിലേക്ക് തിരിച്ചുവരുന്നു.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Next', exact: true }));
          await d.wait(1200);
          await d.click(main(d.page).getByRole('button', { name: 'Today', exact: true }));
          await d.wait(800);
        },
      },
      {
        en: 'To find a booking, type a reservation number or a guest’s name in the search box.',
        ml: 'ഒരു ബുക്കിംഗ് കണ്ടെത്താൻ, റിസർവേഷൻ നമ്പറോ അതിഥിയുടെ പേരോ സെർച്ച് ബോക്സിൽ ടൈപ്പ് ചെയ്യുക.',
        run: async (d) => {
          await d.type(main(d.page).getByRole('textbox', { name: 'Search reservations' }), 'Sneha');
          await d.page.keyboard.press('Enter');
          await d.wait(1200);
          await d.point(main(d.page).getByRole('link', { name: /, room 103, Sneha Varghese/ }), 'Sneha Varghese', 2200);
        },
      },
      {
        en: 'Clear the search to see all bookings again. You can also show one floor or one room type.',
        ml: 'എല്ലാ ബുക്കിംഗുകളും വീണ്ടും കാണാൻ സെർച്ച് മായ്ക്കുക. ഒരു നിലയോ ഒരു റൂം തരമോ മാത്രം കാണിക്കാനും കഴിയും.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('textbox', { name: 'Search reservations' }));
          await main(d.page).getByRole('textbox', { name: 'Search reservations' }).fill('');
          await d.page.keyboard.press('Enter');
          await d.point(main(d.page).getByRole('combobox', { name: 'Floor' }), 'Floor', 1300);
          await d.point(main(d.page).getByRole('combobox', { name: 'Room type' }), 'Room type', 1300);
        },
      },
      {
        en: 'Click a booking to open it. Click an empty day in a room’s row, or New reservation, to start a booking for that room and day.',
        ml: 'ഒരു ബുക്കിംഗ് തുറക്കാൻ അതിൽ ക്ലിക്ക് ചെയ്യുക. ആ റൂമിനും ദിവസത്തിനും ബുക്കിംഗ് തുടങ്ങാൻ, റൂമിന്റെ വരിയിലെ ഒഴിഞ്ഞ ദിവസത്തിലോ New reservation-ലോ ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.point(main(d.page).getByRole('link', { name: /^New reservation for room 202 on / }).first(), 'Empty day', 2000);
          await d.point(main(d.page).getByRole('link', { name: 'New reservation', exact: true }), 'New reservation', 1800);
        },
      },
      {
        en: 'Note: bookings themselves are explained in the Reservations videos.',
        ml: 'ശ്രദ്ധിക്കുക: ബുക്കിംഗുകൾ എങ്ങനെ ചെയ്യാമെന്ന് Reservations വീഡിയോകളിൽ വിശദീകരിക്കുന്നു.',
        run: (d) => d.wait(800),
      },
      {
        en: 'You can now see every booking at a glance on the room calendar. Thank you for watching.',
        ml: 'ഇനി റൂം കലണ്ടറിൽ എല്ലാ ബുക്കിംഗുകളും ഒറ്റനോട്ടത്തിൽ കാണാം. കണ്ടതിന് നന്ദി.',
      },
    ],
  },
  {
    id: 'housekeeping-status',
    module: MODULE,
    category: CATEGORY,
    order: 10,
    title: 'How to Manage Housekeeping (Clean and Dirty Rooms)',
    titleMl: 'ഹൗസ്‌കീപ്പിംഗ് കൈകാര്യം ചെയ്യുന്ന വിധം (വൃത്തിയുള്ളതും അല്ലാത്തതുമായ റൂമുകൾ)',
    description: 'See the rooms waiting for cleaning, assign a task to a staff member, start and finish it, and add a task of your own.',
    descriptionMl: 'വൃത്തിയാക്കാൻ കാത്തിരിക്കുന്ന റൂമുകൾ കാണുക, ഒരു ടാസ്ക് ജീവനക്കാരന് നൽകുക, അത് തുടങ്ങുകയും പൂർത്തിയാക്കുകയും ചെയ്യുക, സ്വന്തമായി ടാസ്ക് ചേർക്കുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      {
        en: 'Welcome to CloudMyHotel. In this video, you will learn how to manage housekeeping: which rooms need cleaning, and who cleans them.',
        ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഹൗസ്‌കീപ്പിംഗ് എങ്ങനെ കൈകാര്യം ചെയ്യാമെന്ന് ഈ വീഡിയോയിൽ കാണാം: ഏതൊക്കെ റൂമുകൾ വൃത്തിയാക്കണം, ആര് വൃത്തിയാക്കും.',
        run: (d) => d.wait(1500),
      },
      {
        en: 'When a guest checks out, CloudMyHotel adds a cleaning task for the room by itself. Open Housekeeping in the menu.',
        ml: 'അതിഥി ചെക്ക്-ഔട്ട് ചെയ്യുമ്പോൾ CloudMyHotel ആ റൂമിനായി ഒരു ക്ലീനിംഗ് ടാസ്ക് സ്വയം ചേർക്കുന്നു. മെനുവിൽ Housekeeping തുറക്കുക.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Housekeeping', exact: true }));
          await d.page.getByRole('heading', { name: 'Housekeeping', level: 1 }).waitFor();
        },
      },
      {
        en: 'The counters show the tasks waiting, assigned, being cleaned, and done today.',
        ml: 'കൗണ്ടറുകൾ കാത്തിരിക്കുന്നവ, നൽകിയവ, വൃത്തിയാക്കിക്കൊണ്ടിരിക്കുന്നവ, ഇന്ന് പൂർത്തിയായവ എന്നീ ടാസ്കുകൾ കാണിക്കുന്നു.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(main(d.page).getByRole('list', { name: 'Housekeeping counts' }), undefined, 3000);
        },
      },
      {
        en: 'Room 104 is waiting for cleaning after this morning’s checkout. Assign it to a staff member: we choose Suresh Kumar.',
        ml: 'ഇന്ന് രാവിലത്തെ ചെക്ക്-ഔട്ടിന് ശേഷം റൂം 104 വൃത്തിയാക്കാൻ കാത്തിരിക്കുന്നു. അത് ഒരു ജീവനക്കാരന് നൽകുക: നമ്മൾ Suresh Kumar-നെ തിരഞ്ഞെടുക്കുന്നു.',
        run: async (d) => {
          await d.choose(main(d.page).getByRole('combobox', { name: 'Assign room 104' }), 'Suresh Kumar');
          await d.page.getByText('Room 104 assigned to Suresh Kumar.').waitFor();
        },
      },
      {
        en: 'Suresh sees the task in his staff app. When cleaning starts, click Start.',
        ml: 'Suresh തന്റെ സ്റ്റാഫ് ആപ്പിൽ ടാസ്ക് കാണും. ക്ലീനിംഗ് തുടങ്ങുമ്പോൾ Start ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Start cleaning room 104' }));
          await d.page.getByText('Cleaning of room 104 started.').waitFor();
        },
      },
      {
        en: 'When the room is ready, click Done. The room is clean again, and available on the dashboard.',
        ml: 'റൂം തയ്യാറാകുമ്പോൾ Done ക്ലിക്ക് ചെയ്യുക. റൂം വീണ്ടും വൃത്തിയായി, ഡാഷ്‌ബോർഡിൽ Available ആയി.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Mark room 104 done' }));
          await d.page.getByText(/^Room 104 is done/).waitFor();
        },
      },
      {
        en: 'You can also add a task yourself, for example when a guest asks for fresh towels. Click Add task.',
        ml: 'സ്വന്തമായും ടാസ്ക് ചേർക്കാം, ഉദാഹരണത്തിന് ഒരു അതിഥി പുതിയ ടവ്വലുകൾ ചോദിക്കുമ്പോൾ. Add task ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Add task' }));
          await dialog(d.page, 'Add housekeeping task').waitFor();
        },
      },
      {
        en: 'Choose the room, write what is needed, and assign it if you like. Then click Add task.',
        ml: 'റൂം തിരഞ്ഞെടുത്ത്, എന്താണ് വേണ്ടതെന്ന് എഴുതി, വേണമെങ്കിൽ ആർക്കെങ്കിലും നൽകുക. തുടർന്ന് Add task ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          const add = dialog(d.page, 'Add housekeeping task');
          await d.choose(field(add, 'Room'), (await field(add, 'Room').locator('option', { hasText: '102' }).first().textContent())!.trim());
          await d.type(field(add, 'Note'), 'Fresh towels and water bottles');
          await d.choose(field(add, 'Assign to'), 'Suresh Kumar');
          await d.click(add.getByRole('button', { name: 'Add task' }));
          await d.page.getByText('Task added for room 102.').waitFor();
        },
      },
      {
        en: 'The new task is in the list. Completed, at the top, shows the tasks finished in the last thirty days.',
        ml: 'പുതിയ ടാസ്ക് ലിസ്റ്റിലുണ്ട്. മുകളിലുള്ള Completed കഴിഞ്ഞ മുപ്പത് ദിവസത്തിൽ പൂർത്തിയാക്കിയ ടാസ്കുകൾ കാണിക്കുന്നു.',
        run: async (d) => {
          await d.point(main(d.page).getByRole('row').filter({ hasText: 'Fresh towels' }), 'Room 102', 2000);
          await d.point(main(d.page).getByRole('button', { name: 'Completed (30 days)' }), undefined, 1600);
        },
      },
      {
        en: 'Note: a room with a guest in it stays occupied while it is cleaned. Only empty rooms show as needing cleaning.',
        ml: 'ശ്രദ്ധിക്കുക: അതിഥി താമസിക്കുന്ന റൂം വൃത്തിയാക്കുമ്പോഴും Occupied ആയി തുടരും. ഒഴിഞ്ഞ റൂമുകൾ മാത്രമേ വൃത്തിയാക്കേണ്ടതായി കാണിക്കൂ.',
        run: (d) => d.wait(800),
      },
      {
        en: 'You can now keep track of which rooms are clean, and who is cleaning them. Thank you for watching.',
        ml: 'ഇനി ഏതൊക്കെ റൂമുകൾ വൃത്തിയാണെന്നും ആരാണ് വൃത്തിയാക്കുന്നതെന്നും ശ്രദ്ധിക്കാം. കണ്ടതിന് നന്ദി.',
      },
    ],
  },
  {
    id: 'conference-halls',
    module: MODULE,
    category: CATEGORY,
    order: 11,
    title: 'How to Set Up Conference Halls',
    titleMl: 'കോൺഫറൻസ് ഹാളുകൾ സജ്ജമാക്കുന്ന വിധം',
    description: 'Add a conference or meeting hall with its seats and its hourly, half-day, and full-day rates.',
    descriptionMl: 'സീറ്റുകളും മണിക്കൂർ, അര ദിവസം, മുഴുവൻ ദിവസം എന്നീ നിരക്കുകളും സഹിതം ഒരു കോൺഫറൻസ് അല്ലെങ്കിൽ മീറ്റിംഗ് ഹാൾ ചേർക്കുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      {
        en: 'Welcome to CloudMyHotel. In this video, you will learn how to set up a conference hall, so you can book it for meetings and events.',
        ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. മീറ്റിംഗുകൾക്കും പരിപാടികൾക്കും ബുക്ക് ചെയ്യാൻ ഒരു കോൺഫറൻസ് ഹാൾ എങ്ങനെ സജ്ജമാക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.',
        run: (d) => d.wait(1500),
      },
      {
        en: 'Open your account menu, choose Settings, and click Conference Halls.',
        ml: 'അക്കൗണ്ട് മെനു തുറന്ന് Settings തിരഞ്ഞെടുത്ത് Conference Halls ക്ലിക്ക് ചെയ്യുക.',
        run: (d, demo) => openPropertySetup(d, demo.users.ADMIN.name, 'Conference Halls'),
      },
      {
        en: 'Halls are optional: add one only if your hotel has a hall to book. Click Add hall.',
        ml: 'ഹാളുകൾ ഓപ്ഷണലാണ്: ബുക്ക് ചെയ്യാൻ ഹാൾ ഉണ്ടെങ്കിൽ മാത്രം ചേർക്കുക. Add hall ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.click(main(d.page).getByRole('button', { name: 'Add hall' }));
          await dialog(d.page, 'Add conference hall').waitFor();
        },
      },
      {
        en: 'Type the hall’s name and how many seats it has.',
        ml: 'ഹാളിന്റെ പേരും അതിൽ എത്ര സീറ്റുകൾ ഉണ്ടെന്നും ടൈപ്പ് ചെയ്യുക.',
        run: async (d) => {
          await d.type(field(dialog(d.page, 'Add conference hall'), 'Name'), 'Cardamom Hall');
          await d.type(field(dialog(d.page, 'Add conference hall'), 'Seats'), '60');
        },
      },
      {
        en: 'Then the three rates: per hour, for half a day, and for a full day.',
        ml: 'തുടർന്ന് മൂന്ന് നിരക്കുകൾ: മണിക്കൂറിന്, അര ദിവസത്തിന്, മുഴുവൻ ദിവസത്തിന്.',
        run: async (d) => {
          await d.type(field(dialog(d.page, 'Add conference hall'), 'Hourly rate'), '1500');
          await d.type(field(dialog(d.page, 'Add conference hall'), 'Half-day rate'), '5000');
          await d.type(field(dialog(d.page, 'Add conference hall'), 'Full-day rate'), '9000');
        },
      },
      {
        en: 'In Notes, list what the hall has, for example a projector and a sound system. Click Add hall.',
        ml: 'Notes-ൽ ഹാളിൽ എന്തൊക്കെയുണ്ടെന്ന് എഴുതുക, ഉദാഹരണത്തിന് പ്രൊജക്ടർ, സൗണ്ട് സിസ്റ്റം. Add hall ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.type(field(dialog(d.page, 'Add conference hall'), 'Notes'), 'Projector, sound system, stage');
          await d.click(dialog(d.page, 'Add conference hall').getByRole('button', { name: 'Add hall' }));
          await d.page.getByText('Conference hall added.').waitFor();
        },
      },
      {
        en: 'Cardamom Hall is now in the list. The pencil button changes its details and rates.',
        ml: 'Cardamom Hall ഇപ്പോൾ ലിസ്റ്റിലുണ്ട്. പെൻസിൽ ബട്ടൺ അതിന്റെ വിവരങ്ങളും നിരക്കുകളും മാറ്റുന്നു.',
        run: async (d) => {
          await d.point(roomRow(d.page, 'Cardamom Hall'), 'Cardamom Hall', 2200);
          await d.point(main(d.page).getByRole('button', { name: 'Edit hall Cardamom Hall' }), 'Edit', 1500);
        },
      },
      {
        en: 'Once a hall is added, Conference Hall appears in the menu under Reservations. That is where you book it, and it has its own video.',
        ml: 'ഒരു ഹാൾ ചേർത്താൽ, മെനുവിൽ Reservations-ന് താഴെ Conference Hall കാണാം. അവിടെയാണ് ഹാൾ ബുക്ക് ചെയ്യുന്നത്, അതിന് പ്രത്യേക വീഡിയോ ഉണ്ട്.',
        run: async (d) => {
          await d.page.reload();
          await d.point(nav(d.page).getByRole('link', { name: 'Conference Hall' }), 'Conference Hall', 2200);
        },
      },
      {
        en: 'You can now set up your conference halls and their rates. Thank you for watching.',
        ml: 'ഇനി കോൺഫറൻസ് ഹാളുകളും അവയുടെ നിരക്കുകളും സജ്ജമാക്കാം. കണ്ടതിന് നന്ദി.',
      },
    ],
  },
];
