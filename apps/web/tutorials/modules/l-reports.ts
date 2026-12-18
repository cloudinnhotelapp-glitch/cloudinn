// Module L. Reports and Analytics (owner request 2026-12-08: "create balance steps videos"), scripted from the real Reports
// page (busy demo hotel): one page per location with the date range (quick ranges or From/To), Key figures (occupancy,
// room revenue, average rate), Arrivals (bookings, check-ins, check-outs), Payments by method, Room types, Day by day
// (with a CSV download), and Staff Performance (its own video in module K). Bills are made off camera so the payment
// figures are not empty. English narration only (no Malayalam voice yet).
import type { APIRequestContext, Page } from '@playwright/test';
import { checkOutRoom } from '../kit/api';
import type { Director } from '../kit/director';
import type { TutorialScript } from '../kit/types';

const MODULE = 'L. Reports and Analytics';
const CATEGORY = 'reports-and-analytics';
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const main = (page: Page) => page.getByRole('main');
const region = (page: Page, name: string) => main(page).getByRole('region', { name, exact: true });

// Opens Reports from the side menu.
async function openReports(d: Director): Promise<void> {
  await d.click(nav(d.page).getByRole('link', { name: 'Reports', exact: true }));
  await d.page.getByRole('heading', { name: 'Reports', level: 1 }).waitFor();
  await region(d.page, 'Key figures').waitFor();
}

// Room 101 checked out and paid (off camera), so payments show in the reports.
const somePayments = async (api: APIRequestContext) => {
  await checkOutRoom(api, '101');
};

export const reports: TutorialScript[] = [
  {
    id: 'booking-report',
    module: MODULE,
    category: CATEGORY,
    order: 1,
    title: 'How to View the Booking Report',
    titleMl: 'ബുക്കിംഗ് റിപ്പോർട്ട് കാണുന്ന വിധം',
    description: 'See the bookings arriving in a date range, the guests, and how many were cancelled or did not show.',
    descriptionMl: 'ഒരു തീയതി കാലയളവിൽ എത്തുന്ന ബുക്കിംഗുകൾ, അതിഥികൾ, എത്രയെണ്ണം റദ്ദാക്കി അല്ലെങ്കിൽ വന്നില്ല എന്നിവ കാണുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to see your bookings in Reports.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. Reports-ൽ നിങ്ങളുടെ ബുക്കിംഗുകൾ എങ്ങനെ കാണാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Reports from the side menu. Reports are for the location you are working at, and for the dates at the top: this month to begin with.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Reports തുറക്കുക. നിങ്ങൾ ജോലി ചെയ്യുന്ന ലൊക്കേഷന്റെയും മുകളിലെ തീയതികളുടെയും റിപ്പോർട്ടുകളാണ് കാണുന്നത്: തുടക്കത്തിൽ ഈ മാസം.',
        run: async (d) => {
          await openReports(d);
          await d.keepThumbnail();
        },
      },
      {
        en: 'Arrivals counts the bookings arriving in these dates, and their guests.',
        ml: 'ഈ തീയതികളിൽ എത്തുന്ന ബുക്കിംഗുകളും അവരുടെ അതിഥികളും Arrivals-ൽ എണ്ണുന്നു.',
        run: (d) => d.point(region(d.page, 'Arrivals'), 'Arrivals', 3000),
      },
      {
        en: 'It also shows how many are still to arrive, and how many were cancelled or were a no-show.',
        ml: 'ഇനി എത്ര പേർ എത്താനുണ്ടെന്നും എത്രയെണ്ണം റദ്ദാക്കി അല്ലെങ്കിൽ നോ-ഷോ ആയി എന്നും ഇത് കാണിക്കുന്നു.',
        run: (d) => d.point(region(d.page, 'Arrivals').getByText('Still to arrive'), undefined, 2600),
      },
      {
        en: 'For the list of the bookings themselves, open Reservations, where you can filter by dates and status, and download Excel or PDF.',
        ml: 'ബുക്കിംഗുകളുടെ ലിസ്റ്റിനായി Reservations തുറക്കുക; അവിടെ തീയതിയും സ്റ്റാറ്റസും അനുസരിച്ച് ഫിൽട്ടർ ചെയ്യാനും Excel അല്ലെങ്കിൽ PDF ഡൗൺലോഡ് ചെയ്യാനും കഴിയും.',
        run: (d) => d.wait(2600),
      },
      { en: 'You can now see your bookings at a glance. Thank you for watching.', ml: 'ഇനി നിങ്ങളുടെ ബുക്കിംഗുകൾ ഒറ്റനോട്ടത്തിൽ കാണാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'check-in-out-report',
    module: MODULE,
    category: CATEGORY,
    order: 2,
    title: 'How to View Check-in and Check-out Reports',
    titleMl: 'ചെക്ക്-ഇൻ, ചെക്ക്-ഔട്ട് റിപ്പോർട്ടുകൾ കാണുന്ന വിധം',
    description: 'See how many guests checked in and out in a date range, and the bills made at check-out.',
    descriptionMl: 'ഒരു തീയതി കാലയളവിൽ എത്ര അതിഥികൾ ചെക്ക്-ഇൻ, ചെക്ക്-ഔട്ട് ചെയ്തു എന്നും ചെക്ക്-ഔട്ടിൽ ഉണ്ടായ ബില്ലുകളും കാണുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    prepare: somePayments,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to see check-ins and check-outs in Reports.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. Reports-ൽ ചെക്ക്-ഇന്നുകളും ചെക്ക്-ഔട്ടുകളും എങ്ങനെ കാണാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Reports from the side menu.', ml: 'സൈഡ് മെനുവിൽ നിന്ന് Reports തുറക്കുക.', run: (d) => openReports(d) },
      {
        en: 'Under Arrivals, Checked in and Checked out count the guests for the dates chosen.',
        ml: 'Arrivals-ൽ, തിരഞ്ഞെടുത്ത തീയതികളിലെ അതിഥികളെ Checked in, Checked out എന്നിവ എണ്ണുന്നു.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(region(d.page, 'Arrivals').getByText('Checked in', { exact: true }), undefined, 1800);
          await d.point(region(d.page, 'Arrivals').getByText('Checked out', { exact: true }), undefined, 1800);
        },
      },
      {
        en: 'Bills finalized counts the bills made at check-out, with the amount billed, and any reversals, refunds, and credit notes.',
        ml: 'ചെക്ക്-ഔട്ടിൽ ഉണ്ടായ ബില്ലുകൾ, ബിൽ ചെയ്ത തുക, റദ്ദാക്കലുകൾ, റീഫണ്ടുകൾ, ക്രെഡിറ്റ് നോട്ടുകൾ എന്നിവ Bills finalized-ൽ എണ്ണുന്നു.',
        run: (d) => d.point(region(d.page, 'Arrivals').getByText('Bills finalized'), undefined, 3000),
      },
      {
        en: 'For the names, open Check-in for the guests in house, and Check-out for those who have left. Both have Excel and PDF downloads.',
        ml: 'പേരുകൾക്കായി, താമസിക്കുന്ന അതിഥികൾക്ക് Check-in-ഉം പോയവർക്ക് Check-out-ഉം തുറക്കുക. രണ്ടിലും Excel, PDF ഡൗൺലോഡുകളുണ്ട്.',
        run: (d) => d.wait(2600),
      },
      { en: 'You can now follow your check-ins and check-outs. Thank you for watching.', ml: 'ഇനി നിങ്ങളുടെ ചെക്ക്-ഇന്നുകളും ചെക്ക്-ഔട്ടുകളും ശ്രദ്ധിക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'collection-report',
    module: MODULE,
    category: CATEGORY,
    order: 3,
    title: 'How to View the Collection Report',
    titleMl: 'കളക്ഷൻ റിപ്പോർട്ട് കാണുന്ന വിധം',
    description: 'See the money collected in a date range by payment method: cash, card, UPI, and bank transfer.',
    descriptionMl: 'ഒരു തീയതി കാലയളവിൽ വാങ്ങിയ പണം പേയ്‌മെന്റ് രീതി അനുസരിച്ച് കാണുക: ക്യാഷ്, കാർഡ്, UPI, ബാങ്ക് ട്രാൻസ്ഫർ.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    prepare: somePayments,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to see the money collected.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. വാങ്ങിയ പണം എങ്ങനെ കാണാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Reports from the side menu.', ml: 'സൈഡ് മെനുവിൽ നിന്ന് Reports തുറക്കുക.', run: (d) => openReports(d) },
      {
        en: 'Payments by method shows how much was collected in cash, card, UPI, bank transfer, and other methods, for the dates chosen.',
        ml: 'തിരഞ്ഞെടുത്ത തീയതികളിൽ ക്യാഷ്, കാർഡ്, UPI, ബാങ്ക് ട്രാൻസ്ഫർ, മറ്റ് രീതികൾ എന്നിവയിൽ എത്ര വാങ്ങി എന്ന് Payments by method കാണിക്കുന്നു.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(region(d.page, 'Payments by method'), 'Payments by method', 3400);
        },
      },
      {
        en: 'Use it to match your cash drawer and bank statement at the end of the day. Choose Last 7 days, or set From and To, for another period.',
        ml: 'ദിവസാവസാനം ക്യാഷ് ഡ്രോയറും ബാങ്ക് സ്റ്റേറ്റ്മെന്റും ഒത്തുനോക്കാൻ ഇത് ഉപയോഗിക്കുക. മറ്റൊരു കാലയളവിന് Last 7 days തിരഞ്ഞെടുക്കുക, അല്ലെങ്കിൽ From, To നൽകുക.',
        run: (d) => d.point(main(d.page).getByRole('group', { name: 'Quick ranges' }), undefined, 2600),
      },
      { en: 'Each payment is also on its bill or reservation, with its reference. Thank you for watching.', ml: 'ഓരോ പേയ്‌മെന്റും റഫറൻസ് സഹിതം അതിന്റെ ബില്ലിലോ റിസർവേഷനിലോ ഉണ്ട്. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'revenue-report',
    module: MODULE,
    category: CATEGORY,
    order: 4,
    title: 'How to View the Revenue Report',
    titleMl: 'വരുമാന റിപ്പോർട്ട് കാണുന്ന വിധം',
    description: 'Read the room revenue, average rate, and revenue by room type, and download the day-by-day figures.',
    descriptionMl: 'റൂം വരുമാനം, ശരാശരി നിരക്ക്, റൂം തരം അനുസരിച്ചുള്ള വരുമാനം എന്നിവ നോക്കുക, ദിവസം തോറുമുള്ള കണക്കുകൾ ഡൗൺലോഡ് ചെയ്യുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to see your room revenue.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. നിങ്ങളുടെ റൂം വരുമാനം എങ്ങനെ കാണാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Reports from the side menu.', ml: 'സൈഡ് മെനുവിൽ നിന്ന് Reports തുറക്കുക.', run: (d) => openReports(d) },
      {
        en: 'Key figures shows the room revenue from the nights booked in these dates, before tax, and the average rate per night.',
        ml: 'ഈ തീയതികളിൽ ബുക്ക് ചെയ്ത രാത്രികളിൽ നിന്നുള്ള ടാക്സിന് മുമ്പുള്ള റൂം വരുമാനവും ഒരു രാത്രിയുടെ ശരാശരി നിരക്കും Key figures കാണിക്കുന്നു.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(region(d.page, 'Key figures'), 'Key figures', 3200);
        },
      },
      { en: 'Room types splits the nights and the revenue by room type.', ml: 'Room types രാത്രികളെയും വരുമാനത്തെയും റൂം തരം അനുസരിച്ച് വിഭജിക്കുന്നു.', run: (d) => d.point(region(d.page, 'Room types'), 'Room types', 2600) },
      {
        en: 'Day by day lists each date with its arrivals, departures, rooms occupied, and payments. Download CSV saves it, to open in Excel.',
        ml: 'Day by day ഓരോ തീയതിയും അന്നത്തെ വരവുകൾ, പോക്കുകൾ, ആളുള്ള റൂമുകൾ, പേയ്‌മെന്റുകൾ എന്നിവ സഹിതം കാണിക്കുന്നു. Excel-ൽ തുറക്കാൻ Download CSV അത് സേവ് ചെയ്യുന്നു.',
        run: async (d) => {
          await d.point(region(d.page, 'Day by day'), undefined, 1800);
          await d.point(region(d.page, 'Day by day').getByRole('button', { name: 'Download CSV' }), 'Download CSV', 1800);
        },
      },
      { en: 'Cancelled and no-show bookings are left out of these figures. Thank you for watching.', ml: 'റദ്ദാക്കിയതും നോ-ഷോ ആയതുമായ ബുക്കിംഗുകൾ ഈ കണക്കുകളിൽ ഉൾപ്പെടുത്തുന്നില്ല. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'occupancy-report',
    module: MODULE,
    category: CATEGORY,
    order: 5,
    title: 'How to View the Occupancy Report',
    titleMl: 'ഒക്യുപൻസി റിപ്പോർട്ട് കാണുന്ന വിധം',
    description: 'See the occupancy for a date range: room nights sold out of the nights available, and day by day.',
    descriptionMl: 'ഒരു തീയതി കാലയളവിലെ ഒക്യുപൻസി കാണുക: ലഭ്യമായ രാത്രികളിൽ വിറ്റ റൂം രാത്രികൾ, ദിവസം തോറും.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to see how full your hotel is.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. നിങ്ങളുടെ ഹോട്ടൽ എത്രത്തോളം നിറഞ്ഞിരിക്കുന്നു എന്ന് എങ്ങനെ കാണാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Reports from the side menu.', ml: 'സൈഡ് മെനുവിൽ നിന്ന് Reports തുറക്കുക.', run: (d) => openReports(d) },
      {
        en: 'Occupancy, under Key figures, is the share of room nights sold: the nights booked, out of your rooms times the days chosen.',
        ml: 'Key figures-ലെ Occupancy വിറ്റ റൂം രാത്രികളുടെ പങ്കാണ്: നിങ്ങളുടെ റൂമുകളുടെ എണ്ണത്തെ തിരഞ്ഞെടുത്ത ദിവസങ്ങൾ കൊണ്ട് ഗുണിച്ചതിൽ ബുക്ക് ചെയ്ത രാത്രികൾ.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(region(d.page, 'Key figures').getByText('Occupancy').first(), 'Occupancy', 3200);
        },
      },
      { en: 'Day by day shows, for each date, the arrivals, the departures, the rooms occupied, and the payments, so you can see your busy days.', ml: 'Day by day ഓരോ തീയതിയിലെയും വരവുകൾ, പോക്കുകൾ, ആളുള്ള റൂമുകൾ, പേയ്‌മെന്റുകൾ എന്നിവ കാണിക്കുന്നു, അതിനാൽ തിരക്കുള്ള ദിവസങ്ങൾ കാണാം.', run: (d) => d.point(region(d.page, 'Day by day'), 'Day by day', 3000) },
      { en: 'For today’s rooms, the Dashboard and Room Availability show which rooms are free, booked, or occupied. Thank you for watching.', ml: 'ഇന്നത്തെ റൂമുകൾക്ക്, ഏതൊക്കെ ഒഴിവാണ്, ബുക്ക് ചെയ്തതാണ്, ആളുള്ളതാണ് എന്ന് ഡാഷ്‌ബോർഡും Room Availability-യും കാണിക്കുന്നു. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'report-dates',
    module: MODULE,
    category: CATEGORY,
    order: 6,
    title: 'How to Filter Reports by Date',
    titleMl: 'തീയതി അനുസരിച്ച് റിപ്പോർട്ടുകൾ ഫിൽട്ടർ ചെയ്യുന്ന വിധം',
    description: 'Choose the report period with the quick ranges, or any dates with From and To.',
    descriptionMl: 'ക്വിക്ക് റേഞ്ചുകൾ ഉപയോഗിച്ചോ From, To വഴി ഏത് തീയതികളും നൽകിയോ റിപ്പോർട്ട് കാലയളവ് തിരഞ്ഞെടുക്കുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to choose the dates of your reports.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. നിങ്ങളുടെ റിപ്പോർട്ടുകളുടെ തീയതികൾ എങ്ങനെ തിരഞ്ഞെടുക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Reports from the side menu. The period shown is under the title: this month to begin with.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Reports തുറക്കുക. കാണിക്കുന്ന കാലയളവ് തലക്കെട്ടിന് താഴെയുണ്ട്: തുടക്കത്തിൽ ഈ മാസം.',
        run: async (d) => {
          await openReports(d);
          await d.keepThumbnail();
        },
      },
      {
        en: 'The quick ranges switch to this month, last month, the last 7 days, or the last 30 days. Click Last 7 days.',
        ml: 'ക്വിക്ക് റേഞ്ചുകൾ ഈ മാസം, കഴിഞ്ഞ മാസം, കഴിഞ്ഞ 7 ദിവസം, കഴിഞ്ഞ 30 ദിവസം എന്നിവയിലേക്ക് മാറ്റുന്നു. Last 7 days ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('group', { name: 'Quick ranges' }).getByRole('button', { name: 'Last 7 days' }));
          await d.wait(1500);
        },
      },
      {
        en: 'For any other period, set From and To. Every part of the page follows the dates you choose.',
        ml: 'മറ്റേതെങ്കിലും കാലയളവിന് From, To നൽകുക. പേജിന്റെ എല്ലാ ഭാഗവും നിങ്ങൾ തിരഞ്ഞെടുക്കുന്ന തീയതികൾ അനുസരിക്കും.',
        run: async (d) => {
          await d.point(main(d.page).getByRole('textbox', { name: 'From' }), 'From', 1400);
          await d.point(main(d.page).getByRole('textbox', { name: 'To' }), 'To', 1400);
        },
      },
      {
        en: 'Click Last month to compare with the month before.',
        ml: 'മുമ്പത്തെ മാസവുമായി താരതമ്യം ചെയ്യാൻ Last month ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('group', { name: 'Quick ranges' }).getByRole('button', { name: 'Last month' }));
          await d.wait(1800);
        },
      },
      { en: 'You can now look at any period in Reports. Thank you for watching.', ml: 'ഇനി Reports-ൽ ഏത് കാലയളവും നോക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
];
