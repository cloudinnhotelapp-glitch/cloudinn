// Module D. Guest Management (owner request 2026-12-08: "create balance steps videos"), scripted from the real screens
// (tutorials/explore.spec.ts, busy demo hotel): the Guests list (search, filters, the row menu), the guest page (contact,
// identification, history, bills, ID documents), and the "New guest" popup on the walk-in check-in page (CloudMyHotel has no
// Add button on the Guests page: guests are added where they arrive). Guests cannot be removed, so there is no archive video.
// English narration only (no Malayalam voice yet).
import type { Locator, Page } from '@playwright/test';
import type { Director } from '../kit/director';
import { sampleIdCard } from '../kit/sample-files';
import type { TutorialScript } from '../kit/types';

const MODULE = 'D. Guest Management';
const CATEGORY = 'guest-management';
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const main = (page: Page) => page.getByRole('main');
const dialog = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name });
// A form field by the start of its label (a required label ends with a star).
const field = (scope: Locator, label: string) => scope.getByLabel(new RegExp(`^${label}`));
const guestRow = (page: Page, name: string) => main(page).getByRole('row').filter({ has: page.getByRole('link', { name, exact: true }) });

// Opens Guests from the side menu.
async function openGuests(d: Director): Promise<void> {
  await d.click(nav(d.page).getByRole('link', { name: 'Guests', exact: true }));
  await d.page.getByRole('heading', { name: 'Guests', level: 1 }).waitFor();
}

// Opens a guest's page from the Guests list.
async function openGuest(d: Director, name: string): Promise<void> {
  await d.click(guestRow(d.page, name).getByRole('link', { name, exact: true }));
  await d.page.getByRole('heading', { name, level: 1 }).waitFor();
}

export const guestManagement: TutorialScript[] = [
  {
    id: 'add-guest',
    module: MODULE,
    category: CATEGORY,
    order: 1,
    title: 'How to Add a New Guest',
    titleMl: 'പുതിയ ഒരു അതിഥിയെ ചേർക്കുന്ന വിധം',
    description: 'Add a new guest with the New guest popup on the walk-in check-in page: contact details, ID type, and ID file.',
    descriptionMl: 'വാക്ക്-ഇൻ ചെക്ക്-ഇൻ പേജിലെ New guest പോപ്പപ്പിൽ പുതിയ അതിഥിയെ ചേർക്കുക: ഫോൺ, ഇമെയിൽ, ID തരം, ID ഫയൽ.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to add a new guest.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. പുതിയ ഒരു അതിഥിയെ എങ്ങനെ ചേർക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'In CloudMyHotel, a new guest is added where they arrive: at check-in, or while making a reservation. Open Check-in, and click New check-in.',
        ml: 'CloudMyHotel-ൽ പുതിയ അതിഥിയെ ചേർക്കുന്നത് അവർ എത്തുന്നിടത്താണ്: ചെക്ക്-ഇൻ ചെയ്യുമ്പോഴോ റിസർവേഷൻ എടുക്കുമ്പോഴോ. Check-in തുറന്ന് New check-in ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Check-in', exact: true }));
          await d.page.getByRole('heading', { name: 'Check-in', level: 1 }).waitFor();
          await d.click(main(d.page).getByRole('link', { name: 'New check-in' }));
          await d.page.getByRole('heading', { name: 'Walk-in check-in', level: 1 }).waitFor();
        },
      },
      {
        en: 'Under Guest and ID, first search for the guest, in case they have stayed before. If they are new, click New guest.',
        ml: 'Guest and ID എന്ന ഭാഗത്ത് ആദ്യം അതിഥിയെ തിരയുക, മുമ്പ് താമസിച്ചിട്ടുണ്ടെങ്കിൽ കാണാം. പുതിയ ആളാണെങ്കിൽ New guest ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          const section = main(d.page).getByRole('region', { name: /Guest and ID/ });
          await d.point(section.getByRole('textbox', { name: 'Find a guest' }), 'Find a guest', 1800);
          await d.click(section.getByRole('button', { name: 'New guest' }));
          await dialog(d.page, 'Add guest').waitFor();
        },
      },
      {
        en: 'Type the guest’s full name and mobile number. These two are required. The email address is optional.',
        ml: 'അതിഥിയുടെ മുഴുവൻ പേരും മൊബൈൽ നമ്പറും ടൈപ്പ് ചെയ്യുക. ഇവ രണ്ടും നിർബന്ധമാണ്. ഇമെയിൽ വിലാസം നൽകണമെന്നില്ല.',
        run: async (d) => {
          const form = dialog(d.page, 'Add guest');
          await d.keepThumbnail();
          await d.type(field(form, 'Full name'), 'Priya Raman');
          await d.type(form.getByRole('textbox', { name: /^Mobile number/ }), '94470 26815');
          await d.type(field(form, 'Email address'), 'priya.raman@example.com');
        },
      },
      {
        en: 'Under Identification, choose the type of ID the guest has shown, for example Aadhaar.',
        ml: 'Identification എന്ന ഭാഗത്ത് അതിഥി കാണിച്ച ID-യുടെ തരം തിരഞ്ഞെടുക്കുക, ഉദാഹരണത്തിന് ആധാർ.',
        run: async (d) => {
          await d.choose(field(dialog(d.page, 'Add guest'), 'ID type'), 'Aadhaar');
        },
      },
      {
        en: 'Then add a photo or scan of the ID. Upload from computer picks a file; Scan using printer picks up the latest scan from your printer.',
        ml: 'തുടർന്ന് ID-യുടെ ഫോട്ടോയോ സ്കാനോ ചേർക്കുക. Upload from computer ഒരു ഫയൽ തിരഞ്ഞെടുക്കുന്നു; Scan using printer നിങ്ങളുടെ പ്രിന്ററിലെ ഏറ്റവും പുതിയ സ്കാൻ എടുക്കുന്നു.',
        run: async (d) => {
          const form = dialog(d.page, 'Add guest');
          await d.point(form.getByRole('group', { name: 'How to add the ID' }), undefined, 2200);
          const card = await sampleIdCard(d.page, 'Priya Raman');
          await d.moveTo(field(form, 'ID files'));
          await field(form, 'ID files').setInputFiles(card);
          await form.getByRole('list', { name: 'Chosen ID files' }).waitFor();
        },
      },
      {
        en: 'The address and city are optional. You can fill them now or later.',
        ml: 'വിലാസവും നഗരവും നൽകണമെന്നില്ല. ഇപ്പോഴോ പിന്നീടോ പൂരിപ്പിക്കാം.',
        run: async (d) => {
          await d.type(field(dialog(d.page, 'Add guest'), 'City'), 'Chennai');
        },
      },
      {
        en: 'Click Add guest. The guest is saved, and chosen for this check-in.',
        ml: 'Add guest ക്ലിക്ക് ചെയ്യുക. അതിഥിയെ സേവ് ചെയ്ത് ഈ ചെക്ക്-ഇന്നിനായി തിരഞ്ഞെടുക്കുന്നു.',
        run: async (d) => {
          await d.click(dialog(d.page, 'Add guest').getByRole('button', { name: 'Add guest' }));
          await dialog(d.page, 'Add guest').waitFor({ state: 'hidden', timeout: 20_000 });
          await d.wait(1200);
        },
      },
      {
        en: 'Open Guests in the side menu. Priya Raman is now in the guest list, ready for her next visit too.',
        ml: 'സൈഡ് മെനുവിൽ Guests തുറക്കുക. പ്രിയ രാമൻ ഇപ്പോൾ അതിഥി ലിസ്റ്റിലുണ്ട്, അടുത്ത വരവിനും തയ്യാർ.',
        run: async (d) => {
          await openGuests(d);
          await d.point(guestRow(d.page, 'Priya Raman'), undefined, 2600);
        },
      },
      { en: 'You can now add new guests in CloudMyHotel. Thank you for watching.', ml: 'ഇനി നിങ്ങൾക്ക് CloudMyHotel-ൽ പുതിയ അതിഥികളെ ചേർക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'edit-guest',
    module: MODULE,
    category: CATEGORY,
    order: 2,
    title: 'How to Edit Guest Details',
    titleMl: 'അതിഥിയുടെ വിവരങ്ങൾ മാറ്റുന്ന വിധം',
    description: 'Change a guest’s contact details, ID type, or address from the Guests list or the guest page.',
    descriptionMl: 'Guests ലിസ്റ്റിൽ നിന്നോ അതിഥിയുടെ പേജിൽ നിന്നോ ഫോൺ, ഇമെയിൽ, ID തരം, വിലാസം എന്നിവ മാറ്റുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to change a guest’s details.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു അതിഥിയുടെ വിവരങ്ങൾ എങ്ങനെ മാറ്റാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Guests from the side menu.', ml: 'സൈഡ് മെനുവിൽ നിന്ന് Guests തുറക്കുക.', run: (d) => openGuests(d) },
      {
        en: 'Find the guest, and open the actions button at the end of the row. Choose Edit guest.',
        ml: 'അതിഥിയെ കണ്ടെത്തി, വരിയുടെ അവസാനമുള്ള ആക്ഷൻസ് ബട്ടൺ തുറക്കുക. Edit guest തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          const row = guestRow(d.page, 'Meera Krishnan');
          await d.click(row.getByRole('button', { name: 'Actions for guest Meera Krishnan' }));
          await d.click(d.page.getByRole('menu', { name: 'Actions for guest Meera Krishnan' }).getByRole('menuitem', { name: 'Edit guest' }));
          await dialog(d.page, 'Edit guest').waitFor();
          await d.keepThumbnail();
        },
      },
      {
        en: 'The Edit guest popup shows the saved details. Here, the guest has a new email address. Change it.',
        ml: 'Edit guest പോപ്പപ്പിൽ സേവ് ചെയ്ത വിവരങ്ങൾ കാണാം. ഇവിടെ അതിഥിക്ക് പുതിയ ഇമെയിൽ വിലാസമുണ്ട്. അത് മാറ്റുക.',
        run: async (d) => {
          await d.type(field(dialog(d.page, 'Edit guest'), 'Email address'), 'meera.krishnan@example.com');
        },
      },
      {
        en: 'You can also complete the address. We add the postal code.',
        ml: 'വിലാസവും പൂർത്തിയാക്കാം. നമ്മൾ പിൻകോഡ് ചേർക്കുന്നു.',
        run: async (d) => {
          await d.type(field(dialog(d.page, 'Edit guest'), 'Postal code'), '680001');
        },
      },
      {
        en: 'Click Save changes. A message confirms that the guest is saved.',
        ml: 'Save changes ക്ലിക്ക് ചെയ്യുക. അതിഥിയെ സേവ് ചെയ്തതായി ഒരു സന്ദേശം കാണിക്കും.',
        run: async (d) => {
          await d.click(dialog(d.page, 'Edit guest').getByRole('button', { name: 'Save changes' }));
          await dialog(d.page, 'Edit guest').waitFor({ state: 'hidden', timeout: 20_000 });
          await d.wait(1200);
        },
      },
      {
        en: 'The new email is in the list. You can also edit a guest from their own page, with the Edit guest button at the top.',
        ml: 'പുതിയ ഇമെയിൽ ലിസ്റ്റിൽ കാണാം. അതിഥിയുടെ സ്വന്തം പേജിൽ മുകളിലുള്ള Edit guest ബട്ടൺ വഴിയും മാറ്റം വരുത്താം.',
        run: async (d) => {
          await d.point(guestRow(d.page, 'Meera Krishnan'), undefined, 1800);
          await openGuest(d, 'Meera Krishnan');
          await d.point(main(d.page).getByRole('button', { name: 'Edit guest' }), 'Edit guest', 1800);
        },
      },
      { en: 'You can now keep your guests’ details up to date. Thank you for watching.', ml: 'ഇനി നിങ്ങളുടെ അതിഥികളുടെ വിവരങ്ങൾ എപ്പോഴും പുതുക്കി സൂക്ഷിക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'search-guest',
    module: MODULE,
    category: CATEGORY,
    order: 3,
    title: 'How to Search for an Existing Guest',
    titleMl: 'മുമ്പ് വന്ന ഒരു അതിഥിയെ തിരയുന്ന വിധം',
    description: 'Find a guest by name, phone, email, or ID number; filter by ID type; and sort the Guests list.',
    descriptionMl: 'പേര്, ഫോൺ, ഇമെയിൽ, ID നമ്പർ എന്നിവ ഉപയോഗിച്ച് അതിഥിയെ കണ്ടെത്തുക; ID തരം അനുസരിച്ച് ഫിൽട്ടർ ചെയ്യുക; Guests ലിസ്റ്റ് ക്രമീകരിക്കുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to find a guest who has stayed with you before.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. മുമ്പ് നിങ്ങളുടെ ഹോട്ടലിൽ താമസിച്ച ഒരു അതിഥിയെ എങ്ങനെ കണ്ടെത്താമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Guests from the side menu. Every guest of your hotel is listed here, the newest first.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Guests തുറക്കുക. നിങ്ങളുടെ ഹോട്ടലിലെ എല്ലാ അതിഥികളും ഇവിടെയുണ്ട്, ഏറ്റവും പുതിയവർ ആദ്യം.',
        run: async (d) => {
          await openGuests(d);
          await d.keepThumbnail();
        },
      },
      {
        en: 'Type part of the name, the phone number, the email, or the ID number in the search box, and click Search.',
        ml: 'പേരിന്റെ ഒരു ഭാഗം, ഫോൺ നമ്പർ, ഇമെയിൽ, അല്ലെങ്കിൽ ID നമ്പർ സെർച്ച് ബോക്സിൽ ടൈപ്പ് ചെയ്ത് Search ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.type(main(d.page).getByRole('textbox', { name: 'Search guests' }), 'David');
          await d.click(main(d.page).getByRole('button', { name: 'Search', exact: true }));
          await guestRow(d.page, 'Arjun Pillai').waitFor({ state: 'hidden' });
        },
      },
      { en: 'Only the matching guest is shown. The row has the phone, city, ID type, and how many reservations they have.', ml: 'യോജിക്കുന്ന അതിഥിയെ മാത്രം കാണിക്കുന്നു. ആ വരിയിൽ ഫോൺ, നഗരം, ID തരം, എത്ര റിസർവേഷനുകൾ ഉണ്ട് എന്നിവ കാണാം.', run: (d) => d.point(guestRow(d.page, 'David Thomas'), undefined, 3200) },
      {
        en: 'A phone number works too. Here we search for the last digits of a mobile number.',
        ml: 'ഫോൺ നമ്പർ കൊണ്ടും തിരയാം. ഇവിടെ ഒരു മൊബൈൽ നമ്പറിന്റെ അവസാന അക്കങ്ങൾ കൊണ്ട് തിരയുന്നു.',
        run: async (d) => {
          await d.type(main(d.page).getByRole('textbox', { name: 'Search guests' }), '33418');
          await d.click(main(d.page).getByRole('button', { name: 'Search', exact: true }));
          await guestRow(d.page, 'Sneha Varghese').waitFor();
          await d.wait(1200);
        },
      },
      {
        en: 'Clear the search to see everyone again. The ID type filter shows only guests with, for example, a passport. Sort by name puts the list in A to Z order.',
        ml: 'എല്ലാവരെയും വീണ്ടും കാണാൻ സെർച്ച് മായ്ക്കുക. ID type ഫിൽട്ടർ, ഉദാഹരണത്തിന് പാസ്പോർട്ട് ഉള്ള അതിഥികളെ മാത്രം കാണിക്കുന്നു. പേര് അനുസരിച്ച് ക്രമീകരിച്ചാൽ ലിസ്റ്റ് A മുതൽ Z വരെ ആകും.',
        run: async (d) => {
          await main(d.page).getByRole('textbox', { name: 'Search guests' }).fill('');
          await d.click(main(d.page).getByRole('button', { name: 'Search', exact: true }));
          await guestRow(d.page, 'Arjun Pillai').waitFor();
          await d.point(main(d.page).getByRole('combobox', { name: 'ID type' }), 'ID type', 1500);
          await d.choose(main(d.page).getByRole('combobox', { name: 'Sort by' }), 'Name A–Z');
          await d.wait(1200);
        },
      },
      { en: 'Click a guest’s name to open their page with all their details.', ml: 'എല്ലാ വിവരങ്ങളുമുള്ള പേജ് തുറക്കാൻ അതിഥിയുടെ പേരിൽ ക്ലിക്ക് ചെയ്യുക.', run: (d) => openGuest(d, 'Arjun Pillai') },
      { en: 'You can now find any returning guest in seconds. Thank you for watching.', ml: 'ഇനി വീണ്ടും വരുന്ന ഏത് അതിഥിയെയും നിമിഷങ്ങൾക്കുള്ളിൽ കണ്ടെത്താം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'guest-history',
    module: MODULE,
    category: CATEGORY,
    order: 4,
    title: 'How to View a Guest’s Stay History',
    titleMl: 'ഒരു അതിഥിയുടെ മുൻ താമസങ്ങൾ കാണുന്ന വിധം',
    description: 'Open a guest’s page to see their reservations and bills, and list all their stays in Reservations.',
    descriptionMl: 'അതിഥിയുടെ പേജ് തുറന്ന് റിസർവേഷനുകളും ബില്ലുകളും കാണുക, Reservations-ൽ എല്ലാ താമസങ്ങളും ലിസ്റ്റ് ചെയ്യുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to see a guest’s stays with your hotel.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു അതിഥി നിങ്ങളുടെ ഹോട്ടലിൽ താമസിച്ചതിന്റെ വിവരങ്ങൾ എങ്ങനെ കാണാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Guests from the side menu, and click the guest’s name.', ml: 'സൈഡ് മെനുവിൽ നിന്ന് Guests തുറന്ന് അതിഥിയുടെ പേരിൽ ക്ലിക്ക് ചെയ്യുക.', run: async (d) => {
          await openGuests(d);
          await openGuest(d, 'Sneha Varghese');
          await d.keepThumbnail();
        } },
      {
        en: 'The guest page shows the contact details, address, and identification.',
        ml: 'അതിഥിയുടെ പേജിൽ ഫോൺ, ഇമെയിൽ, വിലാസം, ID വിവരങ്ങൾ എന്നിവ കാണാം.',
        run: async (d) => {
          await d.point(main(d.page).getByRole('region', { name: 'Contact' }), undefined, 1500);
          await d.point(main(d.page).getByRole('region', { name: 'Identification' }), undefined, 1500);
        },
      },
      { en: 'History shows how many reservations the guest has made, and since when they are your guest.', ml: 'History-യിൽ അതിഥി എത്ര റിസർവേഷനുകൾ എടുത്തു, എന്നു മുതൽ നിങ്ങളുടെ അതിഥിയാണ് എന്നിവ കാണാം.', run: (d) => d.point(main(d.page).getByRole('region', { name: 'History' }), 'History', 2800) },
      { en: 'Bills lists the guest’s bills at this location, with their totals and what is still due.', ml: 'Bills-ൽ ഈ ലൊക്കേഷനിലെ അതിഥിയുടെ ബില്ലുകൾ, ആകെ തുകയും ഇനി അടയ്ക്കാനുള്ളതും സഹിതം കാണാം.', run: (d) => d.point(main(d.page).getByRole('region', { name: 'Bills' }), 'Bills', 2600) },
      {
        en: 'To see every stay in detail, open Reservations and search for the guest’s name.',
        ml: 'ഓരോ താമസവും വിശദമായി കാണാൻ Reservations തുറന്ന് അതിഥിയുടെ പേര് തിരയുക.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Reservations', exact: true }));
          await d.page.getByRole('heading', { name: 'Reservations', level: 1 }).waitFor();
          await d.type(main(d.page).getByRole('textbox', { name: 'Search reservations' }), 'Sneha');
          await d.click(main(d.page).getByRole('button', { name: 'Search', exact: true }));
          await d.wait(1500);
        },
      },
      {
        en: 'Each row is one stay: the reservation number, room, dates, status, and amount. Click the number to open it.',
        ml: 'ഓരോ വരിയും ഒരു താമസമാണ്: റിസർവേഷൻ നമ്പർ, റൂം, തീയതികൾ, സ്റ്റാറ്റസ്, തുക. തുറക്കാൻ നമ്പറിൽ ക്ലിക്ക് ചെയ്യുക.',
        run: (d) => d.point(main(d.page).getByRole('row').filter({ hasText: 'Sneha Varghese' }).first(), undefined, 3000),
      },
      { en: 'You can now look back at any guest’s stays. Thank you for watching.', ml: 'ഇനി ഏത് അതിഥിയുടെയും മുൻ താമസങ്ങൾ നോക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'upload-guest-id',
    module: MODULE,
    category: CATEGORY,
    order: 5,
    title: 'How to Upload a Guest’s ID Document',
    titleMl: 'അതിഥിയുടെ ID രേഖ അപ്‌ലോഡ് ചെയ്യുന്ന വിധം',
    description: 'Upload a photo or PDF of a guest’s ID on their page, then preview or download it. ID documents are private.',
    descriptionMl: 'അതിഥിയുടെ പേജിൽ ID-യുടെ ഫോട്ടോയോ PDF-ഓ അപ്‌ലോഡ് ചെയ്യുക, പിന്നീട് കാണുകയോ ഡൗൺലോഡ് ചെയ്യുകയോ ചെയ്യാം. ID രേഖകൾ സ്വകാര്യമാണ്.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to save a copy of a guest’s ID.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. അതിഥിയുടെ ID-യുടെ ഒരു കോപ്പി എങ്ങനെ സൂക്ഷിക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Guests from the side menu, and click the guest’s name.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Guests തുറന്ന് അതിഥിയുടെ പേരിൽ ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await openGuests(d);
          await openGuest(d, 'David Thomas');
        },
      },
      {
        en: 'Scroll to ID documents. These files are private: only your hotel’s staff can open them. Click Upload ID document.',
        ml: 'ID documents വരെ സ്ക്രോൾ ചെയ്യുക. ഈ ഫയലുകൾ സ്വകാര്യമാണ്: നിങ്ങളുടെ ഹോട്ടൽ ജീവനക്കാർക്ക് മാത്രമേ തുറക്കാനാകൂ. Upload ID document ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          const panel = main(d.page).getByRole('region', { name: 'ID documents' });
          await d.point(panel, undefined, 1500);
          await d.click(panel.getByRole('button', { name: 'Upload ID document' }));
          await dialog(d.page, 'Upload ID document').waitFor();
          await d.keepThumbnail();
        },
      },
      { en: 'Choose the document type, for example Aadhaar.', ml: 'രേഖയുടെ തരം തിരഞ്ഞെടുക്കുക, ഉദാഹരണത്തിന് ആധാർ.', run: (d) => d.choose(field(dialog(d.page, 'Upload ID document'), 'Document type'), 'Aadhaar') },
      {
        en: 'Keep Upload from computer, and choose the file: a photo or a PDF of up to 5 megabytes.',
        ml: 'Upload from computer അതുപോലെ വെച്ച് ഫയൽ തിരഞ്ഞെടുക്കുക: 5 മെഗാബൈറ്റ് വരെയുള്ള ഫോട്ടോയോ PDF-ഓ.',
        run: async (d) => {
          const form = dialog(d.page, 'Upload ID document');
          await d.point(form.getByRole('button', { name: 'Upload from computer' }), undefined, 1200);
          const card = await sampleIdCard(d.page, 'David Thomas');
          await d.moveTo(field(form, 'File'));
          await field(form, 'File').setInputFiles(card);
          await d.wait(800);
        },
      },
      {
        en: 'Click Upload. The file is added to the guest’s ID documents.',
        ml: 'Upload ക്ലിക്ക് ചെയ്യുക. ഫയൽ അതിഥിയുടെ ID രേഖകളിൽ ചേർക്കുന്നു.',
        run: async (d) => {
          await d.click(dialog(d.page, 'Upload ID document').getByRole('button', { name: 'Upload', exact: true }));
          await dialog(d.page, 'Upload ID document').waitFor({ state: 'hidden', timeout: 30_000 });
          await main(d.page).getByRole('list', { name: 'Uploaded ID documents' }).waitFor();
        },
      },
      {
        en: 'The actions button of the file lets you preview it, download it, or, for Admins and Managers, delete it.',
        ml: 'ഫയലിന്റെ ആക്ഷൻസ് ബട്ടൺ വഴി അത് കാണാനും ഡൗൺലോഡ് ചെയ്യാനും, അഡ്മിനും മാനേജർക്കും ഡിലീറ്റ് ചെയ്യാനും കഴിയും.',
        run: async (d) => {
          const list = main(d.page).getByRole('list', { name: 'Uploaded ID documents' });
          const actions = list.getByRole('button', { name: /^Actions for document/ }).first();
          await d.click(actions);
          await d.point(d.page.getByRole('menu', { name: /^Actions for document/ }), undefined, 2400);
          await d.page.keyboard.press('Escape');
        },
      },
      { en: 'You can also add ID files when you add or edit a guest, and at check-in. Thank you for watching.', ml: 'അതിഥിയെ ചേർക്കുമ്പോഴോ മാറ്റുമ്പോഴോ ചെക്ക്-ഇൻ സമയത്തോ ID ഫയലുകൾ ചേർക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'scan-guest-id',
    module: MODULE,
    category: CATEGORY,
    order: 6,
    title: 'How to Scan a Guest’s ID Document',
    titleMl: 'അതിഥിയുടെ ID രേഖ സ്കാൻ ചെയ്യുന്ന വിധം',
    description: 'Add an ID by scanning it on your printer, or with the camera of your computer or phone.',
    descriptionMl: 'പ്രിന്ററിൽ സ്കാൻ ചെയ്തോ കമ്പ്യൂട്ടറിന്റെയോ ഫോണിന്റെയോ ക്യാമറ ഉപയോഗിച്ചോ ID ചേർക്കുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn the ways to scan a guest’s ID instead of uploading a file.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഫയൽ അപ്‌ലോഡ് ചെയ്യുന്നതിനു പകരം അതിഥിയുടെ ID സ്കാൻ ചെയ്യാനുള്ള വഴികൾ ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open the guest’s page from Guests, and click Upload ID document.',
        ml: 'Guests-ൽ നിന്ന് അതിഥിയുടെ പേജ് തുറന്ന് Upload ID document ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await openGuests(d);
          await openGuest(d, 'Meera Krishnan');
          await d.click(main(d.page).getByRole('region', { name: 'ID documents' }).getByRole('button', { name: 'Upload ID document' }));
          await dialog(d.page, 'Upload ID document').waitFor();
        },
      },
      { en: 'There are three ways to add the ID: upload a file, scan it on your printer, or scan it with a camera.', ml: 'ID ചേർക്കാൻ മൂന്ന് വഴികളുണ്ട്: ഫയൽ അപ്‌ലോഡ് ചെയ്യുക, പ്രിന്ററിൽ സ്കാൻ ചെയ്യുക, അല്ലെങ്കിൽ ക്യാമറ കൊണ്ട് സ്കാൻ ചെയ്യുക.', run: (d) => d.point(dialog(d.page, 'Upload ID document').getByRole('group', { name: 'How to add the ID' }), undefined, 3000) },
      {
        en: 'Choose Scan using printer. The steps are shown here: scan the ID on your printer as usual, into a scan folder on this computer.',
        ml: 'Scan using printer തിരഞ്ഞെടുക്കുക. ചെയ്യേണ്ട കാര്യങ്ങൾ ഇവിടെ കാണാം: സാധാരണ പോലെ പ്രിന്ററിൽ ID സ്കാൻ ചെയ്ത് ഈ കമ്പ്യൂട്ടറിലെ ഒരു സ്കാൻ ഫോൾഡറിലേക്ക് സേവ് ചെയ്യുക.',
        run: async (d) => {
          const form = dialog(d.page, 'Upload ID document');
          await d.click(form.getByRole('button', { name: 'Scan using printer' }));
          await d.wait(600);
          await d.keepThumbnail();
          await d.point(form.getByRole('note').or(form.getByRole('list')).first(), undefined, 2600);
        },
      },
      {
        en: 'The first time, choose that scan folder. After that, click Use latest scan, and the newest scan is picked up, ready to upload.',
        ml: 'ആദ്യ തവണ ആ സ്കാൻ ഫോൾഡർ തിരഞ്ഞെടുക്കുക. അതിനു ശേഷം Use latest scan ക്ലിക്ക് ചെയ്താൽ ഏറ്റവും പുതിയ സ്കാൻ എടുത്ത് അപ്‌ലോഡിന് തയ്യാറാക്കും.',
        run: async (d) => {
          await d.point(dialog(d.page, 'Upload ID document').getByRole('button', { name: 'Use latest scan' }), 'Use latest scan', 3000);
        },
      },
      {
        en: 'Scan with camera uses the camera of your computer, tablet, or phone. Hold the ID in front of it and take the picture.',
        ml: 'Scan with camera നിങ്ങളുടെ കമ്പ്യൂട്ടറിന്റെയോ ടാബ്‌ലെറ്റിന്റെയോ ഫോണിന്റെയോ ക്യാമറ ഉപയോഗിക്കുന്നു. ID ക്യാമറയുടെ മുന്നിൽ പിടിച്ച് ഫോട്ടോ എടുക്കുക.',
        run: (d) => d.point(dialog(d.page, 'Upload ID document').getByRole('button', { name: 'Scan with camera' }), 'Scan with camera', 2800),
      },
      {
        en: 'Then click Upload, just like with a file. At check-in, the same printer scan is offered for the guest’s ID.',
        ml: 'തുടർന്ന് ഫയൽ പോലെ തന്നെ Upload ക്ലിക്ക് ചെയ്യുക. ചെക്ക്-ഇൻ സമയത്തും അതിഥിയുടെ ID-ക്കായി ഇതേ പ്രിന്റർ സ്കാൻ ലഭ്യമാണ്.',
        run: async (d) => {
          await d.point(dialog(d.page, 'Upload ID document').getByRole('button', { name: 'Upload', exact: true }), 'Upload', 1800);
          await d.page.keyboard.press('Escape');
        },
      },
      { en: 'You can now scan guest IDs straight into CloudMyHotel. Thank you for watching.', ml: 'ഇനി അതിഥികളുടെ ID നേരിട്ട് CloudMyHotel-ലേക്ക് സ്കാൻ ചെയ്യാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
];
