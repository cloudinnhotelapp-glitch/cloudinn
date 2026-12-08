// Module B. Dashboard (owner request 2026-12-05), scripted from the real screens (tutorials/explore.spec.ts, busy demo
// hotel): the room status counters and cards, searching and filtering, today's arrivals and departures, the occupied
// rooms, the card shortcuts, and the check-out and enquiry reminders. Every video uses the "busy" demo hotel: Arjun Pillai
// in 101 (leaving today), Meera Krishnan in 102, Sneha Varghese arriving in 103, room 104 to clean, David Thomas in 201
// (overdue), 202 free, 203 out of service, and Lakshmi Iyer's enquiry due for a follow-up.
// The Malayalam lines say the same as the English ones; button and page names stay in English, as on screen.
import type { Page } from '@playwright/test';
import type { TutorialScript } from '../kit/types';

const MODULE = 'B. Dashboard';
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const counter = (page: Page, label: string) => page.getByRole('list', { name: 'Status counts' }).getByRole('button', { name: new RegExp(`^\\d+ ${label}$`) });
const tile = (page: Page, room: string) => page.getByTestId(`room-tile-${room}`).filter({ visible: true });
const floor = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const summary = (page: Page, index: number) => page.getByRole('region', { name: 'Today', exact: true }).locator('dl > *').nth(index);
const dock = (page: Page) => page.getByRole('region', { name: 'Notifications' });
const checkoutBell = (page: Page) => dock(page).getByRole('button', { name: /^Check-outs today/ });
const enquiryBell = (page: Page) => dock(page).getByRole('button', { name: /^Enquiry follow-ups/ });

// Opens the dashboard from the menu (after visiting another page).
const backToDashboard = async (page: Page, click: (target: ReturnType<Page['getByRole']>) => Promise<void>) => {
  await click(nav(page).getByRole('link', { name: 'Dashboard', exact: true }));
  await page.getByRole('heading', { name: 'Dashboard', level: 1 }).waitFor();
  await counter(page, 'Total rooms').waitFor();
};

export const dashboard: TutorialScript[] = [
  {
    id: 'dashboard-room-status',
    module: MODULE,
    category: 'dashboard-overview',
    order: 1,
    title: 'How to Read the Dashboard Room Status Cards',
    titleMl: 'ഡാഷ്‌ബോർഡിലെ റൂം സ്റ്റാറ്റസ് കാർഡുകൾ വായിക്കുന്ന വിധം',
    description: 'What the coloured counters and the room cards tell you, how to show the rooms of one status, and how the board stays up to date.',
    descriptionMl: 'നിറമുള്ള കൗണ്ടറുകളും റൂം കാർഡുകളും എന്താണ് പറയുന്നത്, ഒരു സ്റ്റാറ്റസിലുള്ള റൂമുകൾ മാത്രം കാണുന്നത്, ബോർഡ് എങ്ങനെ പുതുക്കപ്പെടുന്നു എന്നിവ.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      {
        en: 'Welcome to CloudInn. In this video, you will learn how to read the room status cards on the dashboard.',
        ml: 'CloudInn-ലേക്ക് സ്വാഗതം. ഡാഷ്‌ബോർഡിലെ റൂം സ്റ്റാറ്റസ് കാർഡുകൾ എങ്ങനെ വായിക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.',
        run: (d) => d.wait(1500),
      },
      {
        en: 'The dashboard opens as soon as you sign in. You can always come back to it with Dashboard, at the top of the menu.',
        ml: 'സൈൻ ഇൻ ചെയ്താലുടൻ ഡാഷ്‌ബോർഡ് തുറക്കും. മെനുവിന്റെ മുകളിലുള്ള Dashboard ക്ലിക്ക് ചെയ്ത് എപ്പോൾ വേണമെങ്കിലും ഇവിടേക്ക് തിരിച്ചുവരാം.',
        run: (d) => d.point(nav(d.page).getByRole('link', { name: 'Dashboard', exact: true })),
      },
      {
        en: 'Under the title, you see the property you are working in, and today’s date.',
        ml: 'തലക്കെട്ടിന് താഴെ നിങ്ങൾ ജോലി ചെയ്യുന്ന പ്രോപ്പർട്ടിയും ഇന്നത്തെ തീയതിയും കാണാം.',
        run: (d) => d.point(d.page.getByText(/· Today:/)),
      },
      {
        en: 'The row of coloured counters counts your rooms by status. Total rooms is every room in this property.',
        ml: 'നിറമുള്ള കൗണ്ടറുകളുടെ നിര റൂമുകളെ സ്റ്റാറ്റസ് അനുസരിച്ച് എണ്ണുന്നു. Total rooms ഈ പ്രോപ്പർട്ടിയിലെ എല്ലാ റൂമുകളുമാണ്.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(counter(d.page, 'Total rooms'), 'Total rooms');
        },
      },
      {
        en: 'Available rooms are clean and empty, ready for a guest.',
        ml: 'Available റൂമുകൾ വൃത്തിയുള്ളതും ഒഴിഞ്ഞതുമാണ്, അതിഥിക്കായി തയ്യാർ.',
        run: (d) => d.point(counter(d.page, 'Available'), 'Available'),
      },
      {
        en: 'Reserved today are rooms booked for today, where the guest has not checked in yet.',
        ml: 'Reserved today എന്നാൽ ഇന്നത്തേക്ക് ബുക്ക് ചെയ്തതും അതിഥി ഇതുവരെ ചെക്ക് ഇൻ ചെയ്യാത്തതുമായ റൂമുകൾ.',
        run: (d) => d.point(counter(d.page, 'Reserved today'), 'Reserved today'),
      },
      {
        en: 'Occupied rooms have a guest in house.',
        ml: 'Occupied റൂമുകളിൽ ഇപ്പോൾ അതിഥി താമസിക്കുന്നു.',
        run: (d) => d.point(counter(d.page, 'Occupied'), 'Occupied'),
      },
      {
        en: 'Needs cleaning means the guest has left, and housekeeping has not finished the room yet.',
        ml: 'Needs cleaning എന്നാൽ അതിഥി പോയി, ഹൗസ്‌കീപ്പിംഗ് റൂം വൃത്തിയാക്കി തീർന്നിട്ടില്ല.',
        run: (d) => d.point(counter(d.page, 'Needs cleaning'), 'Needs cleaning'),
      },
      {
        en: 'Out of service rooms cannot be given to guests, for example while they are being repaired.',
        ml: 'Out of service റൂമുകൾ അതിഥികൾക്ക് നൽകാൻ കഴിയില്ല, ഉദാഹരണത്തിന് അറ്റകുറ്റപ്പണി നടക്കുമ്പോൾ.',
        run: (d) => d.point(counter(d.page, 'Out of service'), 'Out of service'),
      },
      {
        en: 'Below the counters, every room has its own card, grouped by floor. The colour and the label on each card show the same status.',
        ml: 'കൗണ്ടറുകൾക്ക് താഴെ ഓരോ റൂമിനും ഒരു കാർഡ് ഉണ്ട്, നിലകൾ അനുസരിച്ച്. ഓരോ കാർഡിന്റെയും നിറവും ലേബലും അതേ സ്റ്റാറ്റസ് കാണിക്കുന്നു.',
        run: (d) => d.point(floor(d.page, 'Ground Floor'), 'Ground Floor', 2600),
      },
      {
        en: 'An occupied card shows the guest’s name, the GRC number, and the checkout date and time.',
        ml: 'Occupied കാർഡിൽ അതിഥിയുടെ പേര്, GRC നമ്പർ, ചെക്ക്-ഔട്ട് തീയതിയും സമയവും കാണാം.',
        run: (d) => d.point(tile(d.page, '102'), undefined, 2800),
      },
      {
        en: 'A reserved card shows the guest, the reservation number, and the dates. A blue label says when the guest arrives today.',
        ml: 'Reserved കാർഡിൽ അതിഥി, റിസർവേഷൻ നമ്പർ, തീയതികൾ എന്നിവ കാണാം. അതിഥി ഇന്ന് എത്തുന്നുണ്ടെങ്കിൽ ഒരു നീല ലേബൽ അത് കാണിക്കും.',
        run: (d) => d.point(tile(d.page, '103'), undefined, 3000),
      },
      {
        en: 'When a guest stays past the checkout date, the checkout line turns red and says overdue.',
        ml: 'ചെക്ക്-ഔട്ട് തീയതി കഴിഞ്ഞിട്ടും അതിഥി താമസിക്കുകയാണെങ്കിൽ, ചെക്ക്-ഔട്ട് വരി ചുവപ്പാകും, overdue എന്ന് കാണിക്കും.',
        run: (d) => d.point(tile(d.page, '201'), 'Overdue', 3000),
      },
      {
        en: 'Click a counter to show only the rooms with that status. Here, we click Occupied.',
        ml: 'ആ സ്റ്റാറ്റസിലുള്ള റൂമുകൾ മാത്രം കാണാൻ ഒരു കൗണ്ടറിൽ ക്ലിക്ക് ചെയ്യുക. ഇവിടെ നമ്മൾ Occupied ക്ലിക്ക് ചെയ്യുന്നു.',
        run: (d) => d.click(counter(d.page, 'Occupied')),
      },
      {
        en: 'Now only the three occupied rooms are shown. Click Total rooms to see every room again.',
        ml: 'ഇപ്പോൾ Occupied ആയ മൂന്ന് റൂമുകൾ മാത്രം കാണിക്കുന്നു. എല്ലാ റൂമുകളും വീണ്ടും കാണാൻ Total rooms ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await tile(d.page, '202').waitFor({ state: 'hidden' });
          await d.wait(1800);
          await d.click(counter(d.page, 'Total rooms'));
          await tile(d.page, '202').waitFor();
        },
      },
      {
        en: 'The board updates itself every thirty seconds, and whenever you come back to the window. To update it straight away, click Refresh.',
        ml: 'ബോർഡ് ഓരോ മുപ്പത് സെക്കൻഡിലും, നിങ്ങൾ വിൻഡോയിലേക്ക് തിരിച്ചുവരുമ്പോഴും സ്വയം പുതുക്കും. ഉടൻ പുതുക്കാൻ Refresh ക്ലിക്ക് ചെയ്യുക.',
        run: (d) => d.click(d.page.getByRole('button', { name: 'Refresh' })),
      },
      {
        en: 'Note: the buttons on each card depend on your role. You only see the actions you are allowed to do.',
        ml: 'ശ്രദ്ധിക്കുക: ഓരോ കാർഡിലെയും ബട്ടണുകൾ നിങ്ങളുടെ റോൾ അനുസരിച്ചാണ്. നിങ്ങൾക്ക് അനുവാദമുള്ള പ്രവർത്തനങ്ങൾ മാത്രമേ കാണൂ.',
        run: (d) => d.wait(1000),
      },
      {
        en: 'You can now read your rooms’ status at a glance and show the rooms of one status. Thank you for watching.',
        ml: 'ഇനി നിങ്ങളുടെ റൂമുകളുടെ സ്റ്റാറ്റസ് ഒറ്റനോട്ടത്തിൽ മനസ്സിലാക്കാനും ഒരു സ്റ്റാറ്റസിലുള്ള റൂമുകൾ മാത്രം കാണാനും കഴിയും. കണ്ടതിന് നന്ദി.',
      },
    ],
  },
  {
    id: 'dashboard-search-filter',
    module: MODULE,
    category: 'dashboard-overview',
    order: 2,
    title: 'How to Search and Filter Rooms on the Dashboard',
    titleMl: 'ഡാഷ്‌ബോർഡിൽ റൂമുകൾ തിരയുകയും ഫിൽട്ടർ ചെയ്യുകയും ചെയ്യുന്ന വിധം',
    description: 'Find a room by guest name, room, GRC, or reservation number, and show one floor, room type, or status.',
    descriptionMl: 'അതിഥിയുടെ പേര്, റൂം, GRC അല്ലെങ്കിൽ റിസർവേഷൻ നമ്പർ ഉപയോഗിച്ച് റൂം കണ്ടെത്തുക; ഒരു നില, റൂം തരം അല്ലെങ്കിൽ സ്റ്റാറ്റസ് മാത്രം കാണുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      {
        en: 'Welcome to CloudInn. In this video, you will learn how to search and filter the rooms on the dashboard.',
        ml: 'CloudInn-ലേക്ക് സ്വാഗതം. ഡാഷ്‌ബോർഡിലെ റൂമുകൾ എങ്ങനെ തിരയാമെന്നും ഫിൽട്ടർ ചെയ്യാമെന്നും ഈ വീഡിയോയിൽ കാണാം.',
        run: (d) => d.wait(1500),
      },
      {
        en: 'Above the room cards there is a search box and three filters: floor, room type, and status.',
        ml: 'റൂം കാർഡുകൾക്ക് മുകളിൽ ഒരു സെർച്ച് ബോക്സും മൂന്ന് ഫിൽട്ടറുകളും ഉണ്ട്: നില, റൂം തരം, സ്റ്റാറ്റസ്.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(d.page.getByRole('group', { name: 'Filters' }), undefined, 2800);
        },
      },
      {
        en: 'You can search by room number, guest name, GRC number, or reservation number. Type part of a guest’s name, and click Search.',
        ml: 'റൂം നമ്പർ, അതിഥിയുടെ പേര്, GRC നമ്പർ അല്ലെങ്കിൽ റിസർവേഷൻ നമ്പർ ഉപയോഗിച്ച് തിരയാം. അതിഥിയുടെ പേരിന്റെ ഒരു ഭാഗം ടൈപ്പ് ചെയ്ത് Search ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.type(d.page.getByLabel('Search rooms'), 'Meera');
          await d.click(d.page.getByRole('button', { name: 'Search', exact: true }));
        },
      },
      {
        en: 'Only Meera Krishnan’s room is shown: room 102.',
        ml: 'Meera Krishnan-ന്റെ റൂം മാത്രം കാണിക്കുന്നു: റൂം 102.',
        run: async (d) => {
          await tile(d.page, '101').waitFor({ state: 'hidden' });
          await d.point(tile(d.page, '102'));
        },
      },
      {
        en: 'To see all rooms again, clear the search box and click Search.',
        ml: 'എല്ലാ റൂമുകളും വീണ്ടും കാണാൻ സെർച്ച് ബോക്സ് മായ്ച്ച് Search ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(d.page.getByLabel('Search rooms'));
          await d.page.getByLabel('Search rooms').fill('');
          await d.click(d.page.getByRole('button', { name: 'Search', exact: true }));
          await tile(d.page, '101').waitFor();
        },
      },
      {
        en: 'To see one floor, use the floor filter. Here, we choose First Floor.',
        ml: 'ഒരു നില മാത്രം കാണാൻ ഫ്ലോർ ഫിൽട്ടർ ഉപയോഗിക്കുക. ഇവിടെ നമ്മൾ First Floor തിരഞ്ഞെടുക്കുന്നു.',
        run: (d) => d.choose(d.page.getByRole('combobox', { name: 'Floor', exact: true }), 'First Floor'),
      },
      {
        en: 'Now only the rooms on the first floor are listed.',
        ml: 'ഇപ്പോൾ ഒന്നാം നിലയിലെ റൂമുകൾ മാത്രം കാണിക്കുന്നു.',
        run: async (d) => {
          await floor(d.page, 'Ground Floor').waitFor({ state: 'hidden' });
          await d.point(floor(d.page, 'First Floor'), 'First Floor');
        },
      },
      {
        en: 'The room type filter works the same way. Set the floor back to All floors, and choose Deluxe Room.',
        ml: 'റൂം തരം ഫിൽട്ടറും ഇതുപോലെ തന്നെ. ഫ്ലോർ വീണ്ടും All floors ആക്കി, Deluxe Room തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          await d.choose(d.page.getByRole('combobox', { name: 'Floor', exact: true }), 'All floors');
          await d.choose(d.page.getByRole('combobox', { name: 'Room type', exact: true }), 'Deluxe Room');
        },
      },
      {
        en: 'Now you see only the deluxe rooms.',
        ml: 'ഇപ്പോൾ ഡീലക്സ് റൂമുകൾ മാത്രം കാണാം.',
        run: async (d) => {
          await floor(d.page, 'First Floor').waitFor({ state: 'hidden' });
          await d.point(floor(d.page, 'Ground Floor'), 'Deluxe Room');
        },
      },
      {
        en: 'The status filter shows one status, just like clicking a counter. Choose Needs cleaning.',
        ml: 'സ്റ്റാറ്റസ് ഫിൽട്ടർ ഒരു സ്റ്റാറ്റസ് മാത്രം കാണിക്കുന്നു, കൗണ്ടറിൽ ക്ലിക്ക് ചെയ്യുന്നതുപോലെ. Needs cleaning തിരഞ്ഞെടുക്കുക.',
        run: (d) => d.choose(d.page.getByRole('combobox', { name: 'Status', exact: true }), 'Needs cleaning'),
      },
      {
        en: 'The filters work together. This shows the deluxe rooms that need cleaning, which is room 104.',
        ml: 'ഫിൽട്ടറുകൾ ഒരുമിച്ച് പ്രവർത്തിക്കുന്നു. ഇത് വൃത്തിയാക്കേണ്ട ഡീലക്സ് റൂമുകൾ കാണിക്കുന്നു, അതായത് റൂം 104.',
        run: async (d) => {
          await tile(d.page, '101').waitFor({ state: 'hidden' });
          await d.point(tile(d.page, '104'));
        },
      },
      {
        en: 'When you are done, set the filters back to All, so that you see every room again.',
        ml: 'കഴിഞ്ഞാൽ, എല്ലാ റൂമുകളും വീണ്ടും കാണാൻ ഫിൽട്ടറുകൾ All ആക്കി മാറ്റുക.',
        run: async (d) => {
          await d.choose(d.page.getByRole('combobox', { name: 'Room type', exact: true }), 'All room types');
          await d.choose(d.page.getByRole('combobox', { name: 'Status', exact: true }), 'All statuses');
          await tile(d.page, '201').waitFor();
        },
      },
      {
        en: 'Note: searching and filtering only change what you see. They never change a room or a booking.',
        ml: 'ശ്രദ്ധിക്കുക: തിരയലും ഫിൽട്ടറുകളും നിങ്ങൾ കാണുന്നത് മാത്രമേ മാറ്റൂ. റൂമിനെയോ ബുക്കിംഗിനെയോ ഒരിക്കലും മാറ്റില്ല.',
        run: (d) => d.wait(1000),
      },
      {
        en: 'You can now find any room quickly on the dashboard. Thank you for watching.',
        ml: 'ഇനി ഡാഷ്‌ബോർഡിൽ ഏത് റൂമും വേഗത്തിൽ കണ്ടെത്താം. കണ്ടതിന് നന്ദി.',
      },
    ],
  },
  {
    id: 'dashboard-today-arrivals-departures',
    module: MODULE,
    category: 'dashboard-overview',
    order: 3,
    title: 'How to See Today’s Check-ins and Check-outs',
    titleMl: 'ഇന്നത്തെ ചെക്ക്-ഇന്നുകളും ചെക്ക്-ഔട്ടുകളും കാണുന്ന വിധം',
    description: 'Read the Today section of the dashboard, find the guests arriving today, and see the rooms due to check out.',
    descriptionMl: 'ഡാഷ്‌ബോർഡിലെ Today ഭാഗം വായിക്കുക, ഇന്ന് എത്തുന്ന അതിഥികളെ കണ്ടെത്തുക, ചെക്ക്-ഔട്ട് ചെയ്യേണ്ട റൂമുകൾ കാണുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      {
        en: 'Welcome to CloudInn. In this video, you will learn how to see today’s check-ins and check-outs on the dashboard.',
        ml: 'CloudInn-ലേക്ക് സ്വാഗതം. ഇന്നത്തെ ചെക്ക്-ഇന്നുകളും ചെക്ക്-ഔട്ടുകളും ഡാഷ്‌ബോർഡിൽ എങ്ങനെ കാണാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.',
        run: (d) => d.wait(1500),
      },
      {
        en: 'Scroll down below the room cards. The Today section sums up the day in four cards.',
        ml: 'റൂം കാർഡുകൾക്ക് താഴേക്ക് സ്ക്രോൾ ചെയ്യുക. Today ഭാഗം ഇന്നത്തെ ദിവസം നാല് കാർഡുകളിൽ ചുരുക്കി കാണിക്കുന്നു.',
        run: async (d) => {
          await d.point(d.page.getByRole('region', { name: 'Today', exact: true }).locator('dl'), undefined, 2400);
          await d.keepThumbnail();
        },
      },
      {
        en: 'Today’s Arrivals counts the guests expected to check in today.',
        ml: 'Today’s Arrivals ഇന്ന് ചെക്ക് ഇൻ ചെയ്യാൻ പ്രതീക്ഷിക്കുന്ന അതിഥികളെ എണ്ണുന്നു.',
        run: (d) => d.point(summary(d.page, 0), 'Today’s Arrivals'),
      },
      {
        en: 'Today’s Departures counts the guests due to check out today.',
        ml: 'Today’s Departures ഇന്ന് ചെക്ക്-ഔട്ട് ചെയ്യേണ്ട അതിഥികളെ എണ്ണുന്നു.',
        run: (d) => d.point(summary(d.page, 1), 'Today’s Departures'),
      },
      {
        en: 'Current Reservations counts the bookings that are confirmed or already in house.',
        ml: 'Current Reservations സ്ഥിരീകരിച്ചതോ ഇപ്പോൾ താമസിക്കുന്നതോ ആയ ബുക്കിംഗുകൾ എണ്ണുന്നു.',
        run: (d) => d.point(summary(d.page, 2), 'Current Reservations'),
      },
      {
        en: 'And Pending Housekeeping counts the open cleaning tasks.',
        ml: 'Pending Housekeeping തീരാത്ത ക്ലീനിംഗ് ജോലികൾ എണ്ണുന്നു.',
        run: (d) => d.point(summary(d.page, 3), 'Pending Housekeeping'),
      },
      {
        en: 'To see who arrives today, look for the blue Arriving today label on the room cards. Sneha Varghese arrives in room 103 at two in the afternoon.',
        ml: 'ഇന്ന് ആരാണ് എത്തുന്നതെന്ന് അറിയാൻ റൂം കാർഡുകളിലെ നീല Arriving today ലേബൽ നോക്കുക. Sneha Varghese ഉച്ചയ്ക്ക് രണ്ട് മണിക്ക് റൂം 103-ൽ എത്തും.',
        run: (d) => d.point(tile(d.page, '103'), 'Arriving today', 3200),
      },
      {
        en: 'To see who leaves today, use the Check-outs today bell on the right edge of the screen. Its number counts the rooms due today, and any overdue rooms.',
        ml: 'ഇന്ന് ആരാണ് പോകുന്നതെന്ന് അറിയാൻ സ്ക്രീനിന്റെ വലതുവശത്തുള്ള Check-outs today ബെൽ ഉപയോഗിക്കുക. അതിലെ നമ്പർ ഇന്ന് പോകേണ്ട റൂമുകളും വൈകിയ റൂമുകളും എണ്ണുന്നു.',
        run: (d) => d.point(checkoutBell(d.page), 'Check-outs today', 3000),
      },
      {
        en: 'Click the bell to see the list. Arjun Pillai in room 101 is due today, and David Thomas in room 201 is overdue.',
        ml: 'ലിസ്റ്റ് കാണാൻ ബെൽ ക്ലിക്ക് ചെയ്യുക. റൂം 101-ലെ Arjun Pillai ഇന്ന് പോകണം, റൂം 201-ലെ David Thomas വൈകിയിരിക്കുന്നു.',
        run: async (d) => {
          await d.click(checkoutBell(d.page));
          const panel = d.page.getByRole('region', { name: 'Check-outs today' });
          await d.point(panel.getByRole('list', { name: 'Due today' }), undefined, 2000);
          await d.point(panel.getByRole('list', { name: 'Overdue' }), undefined, 2000);
        },
      },
      {
        en: 'Press Escape to close the list. Further down, the Housekeeping panel shows the rooms waiting for cleaning.',
        ml: 'ലിസ്റ്റ് അടയ്ക്കാൻ Escape അമർത്തുക. താഴെ, Housekeeping പാനൽ വൃത്തിയാക്കാൻ കാത്തിരിക്കുന്ന റൂമുകൾ കാണിക്കുന്നു.',
        run: async (d) => {
          await d.page.keyboard.press('Escape');
          await d.point(d.page.getByRole('region', { name: 'Housekeeping', exact: true }), 'Housekeeping', 2600);
        },
      },
      {
        en: 'Quick Links open the pages you use often, such as rooms, floors, and room types.',
        ml: 'Quick Links നിങ്ങൾ പതിവായി ഉപയോഗിക്കുന്ന പേജുകൾ തുറക്കുന്നു, ഉദാഹരണത്തിന് റൂമുകൾ, നിലകൾ, റൂം തരങ്ങൾ.',
        run: (d) => d.point(d.page.getByRole('region', { name: 'Quick Links' }), 'Quick Links'),
      },
      {
        en: 'You can now see today’s arrivals and departures at a glance. Thank you for watching.',
        ml: 'ഇനി ഇന്നത്തെ വരവുകളും പോക്കുകളും ഒറ്റനോട്ടത്തിൽ കാണാം. കണ്ടതിന് നന്ദി.',
      },
    ],
  },
  {
    id: 'dashboard-occupancy',
    module: MODULE,
    category: 'dashboard-overview',
    order: 4,
    title: 'How to See Which Rooms Are Occupied',
    titleMl: 'ഏതൊക്കെ റൂമുകളിൽ അതിഥികളുണ്ടെന്ന് കാണുന്ന വിധം',
    description: 'Show only the occupied rooms, read who is in each room and when they leave, and open a room’s details.',
    descriptionMl: 'Occupied റൂമുകൾ മാത്രം കാണുക, ഓരോ റൂമിലും ആരാണെന്നും എപ്പോൾ പോകുമെന്നും അറിയുക, റൂമിന്റെ വിവരങ്ങൾ തുറക്കുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      {
        en: 'Welcome to CloudInn. In this video, you will learn how to see which rooms are occupied, and who is staying in them.',
        ml: 'CloudInn-ലേക്ക് സ്വാഗതം. ഏതൊക്കെ റൂമുകളിൽ അതിഥികളുണ്ടെന്നും അവിടെ ആരാണ് താമസിക്കുന്നതെന്നും ഈ വീഡിയോയിൽ കാണാം.',
        run: (d) => d.wait(1500),
      },
      {
        en: 'On the dashboard, the Occupied counter shows how many rooms have a guest in house. Click it.',
        ml: 'ഡാഷ്‌ബോർഡിൽ Occupied കൗണ്ടർ എത്ര റൂമുകളിൽ അതിഥികളുണ്ടെന്ന് കാണിക്കുന്നു. അതിൽ ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.point(counter(d.page, 'Occupied'), 'Occupied', 1600);
          await d.click(counter(d.page, 'Occupied'));
          await tile(d.page, '202').waitFor({ state: 'hidden' });
        },
      },
      {
        en: 'Now the board shows only the occupied rooms.',
        ml: 'ഇപ്പോൾ ബോർഡ് Occupied റൂമുകൾ മാത്രം കാണിക്കുന്നു.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(floor(d.page, 'Ground Floor'), undefined, 2000);
        },
      },
      {
        en: 'Each card shows the guest’s name, the GRC number, and when the guest is due to check out.',
        ml: 'ഓരോ കാർഡിലും അതിഥിയുടെ പേര്, GRC നമ്പർ, ചെക്ക്-ഔട്ട് ചെയ്യേണ്ട സമയം എന്നിവ കാണാം.',
        run: (d) => d.point(tile(d.page, '102'), undefined, 3000),
      },
      {
        en: 'Room 201 is overdue: the guest was due to leave yesterday, and has not checked out yet.',
        ml: 'റൂം 201 overdue ആണ്: അതിഥി ഇന്നലെ പോകേണ്ടതായിരുന്നു, ഇതുവരെ ചെക്ക്-ഔട്ട് ചെയ്തിട്ടില്ല.',
        run: (d) => d.point(tile(d.page, '201'), 'Overdue', 3000),
      },
      {
        en: 'For more, click the round Details button on a card. We open room 102.',
        ml: 'കൂടുതൽ വിവരങ്ങൾക്ക് കാർഡിലെ വട്ടത്തിലുള്ള Details ബട്ടൺ ക്ലിക്ക് ചെയ്യുക. നമ്മൾ റൂം 102 തുറക്കുന്നു.',
        run: async (d) => {
          await d.click(d.page.getByRole('button', { name: 'Details of room 102' }));
          await d.page.getByRole('dialog', { name: 'Room 102' }).waitFor();
        },
      },
      {
        en: 'The details show the guest, the GRC number, when the guest checked in, the expected checkout, and the number of guests.',
        ml: 'വിവരങ്ങളിൽ അതിഥി, GRC നമ്പർ, ചെക്ക് ഇൻ ചെയ്ത സമയം, പ്രതീക്ഷിക്കുന്ന ചെക്ക്-ഔട്ട്, അതിഥികളുടെ എണ്ണം എന്നിവ കാണാം.',
        run: (d) => d.point(d.page.getByRole('dialog', { name: 'Room 102' }).locator('dl'), undefined, 3600),
      },
      {
        en: 'It also shows the estimated total for the stay, what has been paid so far, and the amount still outstanding.',
        ml: 'താമസത്തിന്റെ ഏകദേശ മൊത്തം തുക, ഇതുവരെ അടച്ചത്, ഇനി ബാക്കിയുള്ള തുക എന്നിവയും കാണിക്കുന്നു.',
        run: (d) => d.point(d.page.getByRole('dialog', { name: 'Room 102' }).getByText('Outstanding', { exact: true }), 'Outstanding', 2600),
      },
      {
        en: 'Close the details with the close button at the top.',
        ml: 'മുകളിലെ ക്ലോസ് ബട്ടൺ ഉപയോഗിച്ച് വിവരങ്ങൾ അടയ്ക്കുക.',
        run: async (d) => {
          await d.click(d.page.getByRole('dialog', { name: 'Room 102' }).getByRole('button', { name: 'Close' }));
          await d.page.getByRole('dialog', { name: 'Room 102' }).waitFor({ state: 'hidden' });
        },
      },
      {
        en: 'Click Total rooms to see every room again.',
        ml: 'എല്ലാ റൂമുകളും വീണ്ടും കാണാൻ Total rooms ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(counter(d.page, 'Total rooms'));
          await tile(d.page, '202').waitFor();
        },
      },
      {
        en: 'You can now see which rooms are occupied, who is staying, and when each guest leaves. Thank you for watching.',
        ml: 'ഇനി ഏതൊക്കെ റൂമുകളിൽ അതിഥികളുണ്ടെന്നും ആരാണ് താമസിക്കുന്നതെന്നും ഓരോരുത്തരും എപ്പോൾ പോകുമെന്നും കാണാം. കണ്ടതിന് നന്ദി.',
      },
    ],
  },
  {
    id: 'dashboard-room-shortcuts',
    module: MODULE,
    category: 'dashboard-overview',
    order: 5,
    title: 'How to Use the Room Card Shortcuts (Check-in, Details)',
    titleMl: 'റൂം കാർഡിലെ ഷോർട്ട്കട്ടുകൾ ഉപയോഗിക്കുന്ന വിധം (ചെക്ക്-ഇൻ, വിവരങ്ങൾ)',
    description: 'Start a check-in, open a reservation, mark a room cleaned, and open a room’s details, straight from its card.',
    descriptionMl: 'റൂം കാർഡിൽ നിന്ന് നേരിട്ട് ചെക്ക്-ഇൻ തുടങ്ങുക, റിസർവേഷൻ തുറക്കുക, റൂം വൃത്തിയാക്കിയതായി രേഖപ്പെടുത്തുക, റൂമിന്റെ വിവരങ്ങൾ തുറക്കുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      {
        en: 'Welcome to CloudInn. In this video, you will learn how to use the shortcut buttons on the dashboard’s room cards.',
        ml: 'CloudInn-ലേക്ക് സ്വാഗതം. ഡാഷ്‌ബോർഡിലെ റൂം കാർഡുകളിലെ ഷോർട്ട്കട്ട് ബട്ടണുകൾ എങ്ങനെ ഉപയോഗിക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.',
        run: (d) => d.wait(1500),
      },
      {
        en: 'Each room card has a button for the next job in that room, and a round Details button.',
        ml: 'ഓരോ റൂം കാർഡിലും ആ റൂമിലെ അടുത്ത ജോലിക്കുള്ള ഒരു ബട്ടണും, വട്ടത്തിലുള്ള ഒരു Details ബട്ടണും ഉണ്ട്.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(tile(d.page, '101'), undefined, 2600);
        },
      },
      {
        en: 'On an available room, Check in starts a walk-in check-in with that room already chosen. Let’s click Check in on room 202.',
        ml: 'Available റൂമിൽ Check in ആ റൂം തിരഞ്ഞെടുത്ത് ഒരു വാക്ക്-ഇൻ ചെക്ക്-ഇൻ തുടങ്ങുന്നു. റൂം 202-ലെ Check in ക്ലിക്ക് ചെയ്യാം.',
        run: async (d) => {
          await d.click(tile(d.page, '202').getByRole('link', { name: 'Check in', exact: true }));
          await d.page.getByRole('heading', { name: 'Walk-in check-in', level: 1 }).waitFor();
        },
      },
      {
        en: 'The walk-in check-in opens with room 202 selected. Walk-in check-in has its own video, so we go back to the dashboard.',
        ml: 'റൂം 202 തിരഞ്ഞെടുത്ത് വാക്ക്-ഇൻ ചെക്ക്-ഇൻ തുറക്കുന്നു. വാക്ക്-ഇൻ ചെക്ക്-ഇന്നിന് പ്രത്യേക വീഡിയോ ഉള്ളതിനാൽ നമ്മൾ ഡാഷ്‌ബോർഡിലേക്ക് തിരിച്ചുപോകുന്നു.',
        run: async (d) => {
          await d.page.getByRole('region', { name: 'Selected room' }).getByText('202').first().waitFor();
          await d.point(d.page.getByRole('region', { name: 'Selected room' }), 'Room 202 is chosen', 2600);
          await backToDashboard(d.page, (target) => d.click(target));
        },
      },
      {
        en: 'On a reserved room, Check in opens that guest’s reservation, ready to check in. Click it on room 103.',
        ml: 'Reserved റൂമിൽ Check in ആ അതിഥിയുടെ റിസർവേഷൻ ചെക്ക് ഇൻ ചെയ്യാൻ തയ്യാറായി തുറക്കുന്നു. റൂം 103-ൽ അത് ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(tile(d.page, '103').getByRole('link', { name: /^Check in reservation/ }));
          await d.page.getByRole('heading', { name: /^Check in /, level: 1 }).waitFor();
        },
      },
      {
        en: 'Here you check the booking and check the guest in. This also has its own video, so we go back again.',
        ml: 'ഇവിടെ ബുക്കിംഗ് പരിശോധിച്ച് അതിഥിയെ ചെക്ക് ഇൻ ചെയ്യാം. ഇതിനും പ്രത്യേക വീഡിയോ ഉണ്ട്, അതിനാൽ നമ്മൾ വീണ്ടും തിരിച്ചുപോകുന്നു.',
        run: async (d) => {
          await d.point(d.page.getByRole('heading', { name: /^Check in /, level: 1 }), undefined, 2200);
          await backToDashboard(d.page, (target) => d.click(target));
        },
      },
      {
        en: 'On an occupied room, Check out opens the guest’s checkout and bill.',
        ml: 'Occupied റൂമിൽ Check out അതിഥിയുടെ ചെക്ക്-ഔട്ടും ബില്ലും തുറക്കുന്നു.',
        run: (d) => d.point(d.page.getByRole('link', { name: 'Check out room 101' }), 'Check out'),
      },
      {
        en: 'When a room needs cleaning, Mark cleaned tells everyone the room is ready again. Click it on room 104, and a message confirms it.',
        ml: 'റൂം വൃത്തിയാക്കേണ്ടതാണെങ്കിൽ, Mark cleaned റൂം വീണ്ടും തയ്യാറാണെന്ന് എല്ലാവരെയും അറിയിക്കുന്നു. റൂം 104-ൽ അത് ക്ലിക്ക് ചെയ്യുക, ഒരു സന്ദേശം അത് സ്ഥിരീകരിക്കും.',
        run: async (d) => {
          await d.click(d.page.getByRole('button', { name: 'Mark room 104 cleaned' }));
          await d.page.getByText('Room 104 marked cleaned.').waitFor();
        },
      },
      {
        en: 'Room 104 is now available, ready for the next guest.',
        ml: 'റൂം 104 ഇപ്പോൾ Available ആണ്, അടുത്ത അതിഥിക്കായി തയ്യാർ.',
        run: async (d) => {
          await tile(d.page, '104').getByText('Available', { exact: true }).waitFor();
          await d.point(tile(d.page, '104'), 'Available');
        },
      },
      {
        en: 'The round Details button shows more about any room. Let’s open room 203, which is out of service.',
        ml: 'വട്ടത്തിലുള്ള Details ബട്ടൺ ഏത് റൂമിനെക്കുറിച്ചും കൂടുതൽ വിവരങ്ങൾ കാണിക്കുന്നു. Out of service ആയ റൂം 203 തുറക്കാം.',
        run: async (d) => {
          await d.click(d.page.getByRole('button', { name: 'Details of room 203' }));
          await d.page.getByRole('dialog', { name: 'Room 203' }).waitFor();
        },
      },
      {
        en: 'The details say why the room is out of service. To change its status, edit the room in Settings, under Rooms.',
        ml: 'റൂം എന്തുകൊണ്ട് Out of service ആണെന്ന് വിവരങ്ങളിൽ കാണാം. സ്റ്റാറ്റസ് മാറ്റാൻ Settings-ൽ Rooms എന്നതിൽ റൂം എഡിറ്റ് ചെയ്യുക.',
        run: (d) => d.point(d.page.getByRole('dialog', { name: 'Room 203' }), undefined, 3200),
      },
      {
        en: 'Close the details. Remember: the buttons on a card depend on your role.',
        ml: 'വിവരങ്ങൾ അടയ്ക്കുക. ഓർക്കുക: കാർഡിലെ ബട്ടണുകൾ നിങ്ങളുടെ റോൾ അനുസരിച്ചാണ്.',
        run: async (d) => {
          await d.click(d.page.getByRole('dialog', { name: 'Room 203' }).getByRole('button', { name: 'Close' }));
          await d.page.getByRole('dialog', { name: 'Room 203' }).waitFor({ state: 'hidden' });
        },
      },
      {
        en: 'You can now start the next job for any room straight from its card. Thank you for watching.',
        ml: 'ഇനി ഏത് റൂമിന്റെയും അടുത്ത ജോലി അതിന്റെ കാർഡിൽ നിന്ന് നേരിട്ട് തുടങ്ങാം. കണ്ടതിന് നന്ദി.',
      },
    ],
  },
  {
    id: 'dashboard-reminders',
    module: MODULE,
    category: 'dashboard-overview',
    order: 6,
    title: 'How to Use the Check-out and Enquiry Reminders',
    titleMl: 'ചെക്ക്-ഔട്ട്, എൻക്വയറി റിമൈൻഡറുകൾ ഉപയോഗിക്കുന്ന വിധം',
    description: 'The two reminder buttons on the right edge of every page: rooms due to check out today, and enquiries due for a follow-up.',
    descriptionMl: 'ഓരോ പേജിന്റെയും വലതുവശത്തുള്ള രണ്ട് റിമൈൻഡർ ബട്ടണുകൾ: ഇന്ന് ചെക്ക്-ഔട്ട് ചെയ്യേണ്ട റൂമുകൾ, ഫോളോ-അപ്പ് ചെയ്യേണ്ട എൻക്വയറികൾ.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      {
        en: 'Welcome to CloudInn. In this video, you will learn how to use the check-out and enquiry reminders.',
        ml: 'CloudInn-ലേക്ക് സ്വാഗതം. ചെക്ക്-ഔട്ട്, എൻക്വയറി റിമൈൻഡറുകൾ എങ്ങനെ ഉപയോഗിക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.',
        run: (d) => d.wait(1500),
      },
      {
        en: 'On the right edge of every page, there are two reminder buttons.',
        ml: 'ഓരോ പേജിന്റെയും വലതുവശത്ത് രണ്ട് റിമൈൻഡർ ബട്ടണുകൾ ഉണ്ട്.',
        run: async (d) => {
          await d.point(checkoutBell(d.page), undefined, 1400);
          await d.point(enquiryBell(d.page), undefined, 1400);
        },
      },
      {
        en: 'The top one is Check-outs today. Its number counts the rooms due to check out today, and any overdue rooms. While rooms are due, the bell beats.',
        ml: 'മുകളിലുള്ളത് Check-outs today. അതിലെ നമ്പർ ഇന്ന് ചെക്ക്-ഔട്ട് ചെയ്യേണ്ട റൂമുകളും വൈകിയ റൂമുകളും എണ്ണുന്നു. റൂമുകൾ ബാക്കിയുള്ളപ്പോൾ ബെൽ മിടിച്ചുകൊണ്ടിരിക്കും.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(checkoutBell(d.page), 'Check-outs today', 3600);
        },
      },
      {
        en: 'Click it to open the list. The rooms due today come first, with the guest’s name and the checkout time.',
        ml: 'ലിസ്റ്റ് തുറക്കാൻ അതിൽ ക്ലിക്ക് ചെയ്യുക. ഇന്ന് പോകേണ്ട റൂമുകൾ ആദ്യം, അതിഥിയുടെ പേരും ചെക്ക്-ഔട്ട് സമയവും സഹിതം.',
        run: async (d) => {
          await d.click(checkoutBell(d.page));
          await d.point(d.page.getByRole('region', { name: 'Check-outs today' }).getByRole('list', { name: 'Due today' }), undefined, 2600);
        },
      },
      {
        en: 'Rooms whose guests should already have left are shown in red, under Overdue.',
        ml: 'അതിഥികൾ നേരത്തെ പോകേണ്ടിയിരുന്ന റൂമുകൾ Overdue എന്നതിന് കീഴിൽ ചുവപ്പിൽ കാണിക്കുന്നു.',
        run: (d) => d.point(d.page.getByRole('region', { name: 'Check-outs today' }).getByRole('list', { name: 'Overdue' }), 'Overdue', 2600),
      },
      {
        en: 'Check out opens that room’s checkout straight away. Open the Check-in list shows every guest in house.',
        ml: 'Check out ആ റൂമിന്റെ ചെക്ക്-ഔട്ട് ഉടൻ തുറക്കുന്നു. Open the Check-in list താമസിക്കുന്ന എല്ലാ അതിഥികളെയും കാണിക്കുന്നു.',
        run: async (d) => {
          const panel = d.page.getByRole('region', { name: 'Check-outs today' });
          await d.point(panel.getByRole('link', { name: 'Check out room 101' }), 'Check out', 1800);
          await d.point(panel.getByRole('link', { name: 'Open the Check-in list' }), undefined, 1800);
        },
      },
      {
        en: 'Press Escape, or click anywhere outside, to close it.',
        ml: 'അടയ്ക്കാൻ Escape അമർത്തുക, അല്ലെങ്കിൽ പുറത്ത് എവിടെയെങ്കിലും ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.page.keyboard.press('Escape');
          await d.page.getByRole('region', { name: 'Check-outs today' }).waitFor({ state: 'hidden' });
        },
      },
      {
        en: 'The second button is Enquiry follow-ups. It counts the enquiries that are due for a follow-up call or message.',
        ml: 'രണ്ടാമത്തെ ബട്ടൺ Enquiry follow-ups. ഫോളോ-അപ്പ് കോളോ സന്ദേശമോ വേണ്ട എൻക്വയറികൾ അത് എണ്ണുന്നു.',
        run: (d) => d.point(enquiryBell(d.page), 'Enquiry follow-ups', 2800),
      },
      {
        en: 'Click it to see them. Lakshmi Iyer asked about a family trip three days ago, so today she is due for a follow-up.',
        ml: 'അവ കാണാൻ അതിൽ ക്ലിക്ക് ചെയ്യുക. Lakshmi Iyer മൂന്ന് ദിവസം മുമ്പ് ഒരു ഫാമിലി ട്രിപ്പിനെക്കുറിച്ച് ചോദിച്ചു, അതിനാൽ ഇന്ന് ഫോളോ-അപ്പ് ചെയ്യണം.',
        run: async (d) => {
          await d.click(enquiryBell(d.page));
          await d.point(d.page.getByRole('region', { name: 'Enquiry follow-ups' }).getByRole('list', { name: 'Due for a follow-up' }), undefined, 3000);
        },
      },
      {
        en: 'The WhatsApp button prepares a follow-up message to her. Open Enquiries takes you to the full list of enquiries.',
        ml: 'WhatsApp ബട്ടൺ അവർക്കുള്ള ഒരു ഫോളോ-അപ്പ് സന്ദേശം തയ്യാറാക്കുന്നു. Open Enquiries എല്ലാ എൻക്വയറികളുടെയും ലിസ്റ്റ് തുറക്കുന്നു.',
        run: async (d) => {
          const panel = d.page.getByRole('region', { name: 'Enquiry follow-ups' });
          await d.point(panel.getByRole('list', { name: 'Due for a follow-up' }).getByRole('button').first(), 'WhatsApp', 2000);
          await d.point(panel.getByRole('link', { name: 'Open Enquiries' }), undefined, 1800);
        },
      },
      {
        en: 'Note: the reminders update by themselves and appear on every page, so you will not miss a checkout or a follow-up.',
        ml: 'ശ്രദ്ധിക്കുക: റിമൈൻഡറുകൾ സ്വയം പുതുക്കപ്പെടുകയും എല്ലാ പേജിലും കാണുകയും ചെയ്യും, അതിനാൽ ഒരു ചെക്ക്-ഔട്ടോ ഫോളോ-അപ്പോ നഷ്ടപ്പെടില്ല.',
        run: async (d) => {
          await d.page.keyboard.press('Escape');
          await d.wait(800);
        },
      },
      {
        en: 'You can now keep track of today’s check-outs and your enquiry follow-ups. Thank you for watching.',
        ml: 'ഇനി ഇന്നത്തെ ചെക്ക്-ഔട്ടുകളും എൻക്വയറി ഫോളോ-അപ്പുകളും ശ്രദ്ധിക്കാം. കണ്ടതിന് നന്ദി.',
      },
    ],
  },
];
