// Module N. Enquiry Management (owner request 2026-12-08: "create balance steps videos"), scripted from the real Enquiries
// page (busy demo hotel, which has Lakshmi Iyer's enquiry from three days ago, due for a follow-up today): the counts,
// the tabs, search, New enquiry, the row actions (edit, mark booked, close, open again), the WhatsApp follow-up, and the
// reminder bell. WhatsApp itself is never opened in the recordings (the link is blocked); CloudMyHotel only prepares the
// message. English narration only (no Malayalam voice yet).
import type { Locator, Page } from '@playwright/test';
import type { Director } from '../kit/director';
import type { TutorialScript } from '../kit/types';

const MODULE = 'N. Enquiry Management';
const CATEGORY = 'enquiry-management';
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const main = (page: Page) => page.getByRole('main');
const dialog = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name });
const field = (scope: Locator, label: string) => scope.getByLabel(new RegExp(`^${label}`));
const row = (page: Page, name: string) => main(page).getByRole('table', { name: 'Enquiries' }).getByRole('row').filter({ hasText: name });

// Opens Enquiries from the side menu.
async function openEnquiries(d: Director): Promise<void> {
  await d.click(nav(d.page).getByRole('link', { name: 'Enquiries', exact: true }));
  await d.page.getByRole('heading', { name: 'Enquiries', level: 1 }).waitFor();
}

// Chooses an action of an enquiry's row.
async function rowAction(d: Director, name: string, action: string): Promise<void> {
  await d.click(main(d.page).getByRole('button', { name: `Actions for enquiry of ${name}` }));
  await d.click(d.page.getByRole('menu', { name: `Actions for enquiry of ${name}` }).getByRole('menuitem', { name: action }));
}

// Keeps WhatsApp from opening in the recording browser (the button opens wa.me in a new tab).
async function blockWhatsApp(d: Director): Promise<void> {
  await d.page.context().route(/https:\/\/(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)\//, (route) => route.abort());
}

export const enquiries: TutorialScript[] = [
  {
    id: 'add-enquiry',
    module: MODULE,
    category: CATEGORY,
    order: 1,
    title: 'How to Add a New Enquiry',
    titleMl: 'പുതിയ ഒരു എൻക്വയറി ചേർക്കുന്ന വിധം',
    description: 'Record a customer’s enquiry: name, number, how they asked, dates, guests, room types, and the amount quoted.',
    descriptionMl: 'ഒരു കസ്റ്റമറുടെ എൻക്വയറി രേഖപ്പെടുത്തുക: പേര്, നമ്പർ, എങ്ങനെ ചോദിച്ചു, തീയതികൾ, അതിഥികൾ, റൂം തരങ്ങൾ, പറഞ്ഞ തുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to record an enquiry from a customer.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു കസ്റ്റമറുടെ എൻക്വയറി എങ്ങനെ രേഖപ്പെടുത്താമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Enquiries from the side menu, and click New enquiry.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Enquiries തുറന്ന് New enquiry ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await openEnquiries(d);
          await d.click(main(d.page).getByRole('button', { name: 'New enquiry' }));
          await dialog(d.page, 'New enquiry').waitFor();
          await d.keepThumbnail();
        },
      },
      {
        en: 'Type the customer’s name and mobile or WhatsApp number, and choose how they enquired, for example by phone.',
        ml: 'കസ്റ്റമറുടെ പേരും മൊബൈൽ അല്ലെങ്കിൽ WhatsApp നമ്പറും ടൈപ്പ് ചെയ്ത് എങ്ങനെ അന്വേഷിച്ചു എന്ന് തിരഞ്ഞെടുക്കുക, ഉദാഹരണത്തിന് ഫോൺ വഴി.',
        run: async (d) => {
          const form = dialog(d.page, 'New enquiry');
          await d.type(field(form, 'Customer name'), 'Ravi Shankar');
          await d.type(form.getByRole('textbox', { name: /^Mobile \/ WhatsApp number/ }), '98470 33219');
          const source = field(form, 'Enquired by');
          await d.moveTo(source);
          const option = (await source.locator('option').filter({ hasText: /phone/i }).first().textContent())!.trim();
          await d.choose(source, option);
        },
      },
      {
        en: 'Enter the dates they asked for, and the number of adults and children.',
        ml: 'അവർ ചോദിച്ച തീയതികളും മുതിർന്നവരുടെയും കുട്ടികളുടെയും എണ്ണവും നൽകുക.',
        run: async (d) => {
          const form = dialog(d.page, 'New enquiry');
          await d.click(field(form, 'Check-in date'));
          await field(form, 'Check-in date').fill(new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10));
          await d.click(field(form, 'Check-out date'));
          await field(form, 'Check-out date').fill(new Date(Date.now() + 22 * 86_400_000).toISOString().slice(0, 10));
          await d.type(field(form, 'Adults'), '2');
        },
      },
      {
        en: 'Choose the room type and the number of rooms. The rate and the amount are worked out, and you can type your own quote.',
        ml: 'റൂം തരവും റൂമുകളുടെ എണ്ണവും തിരഞ്ഞെടുക്കുക. നിരക്കും തുകയും സ്വയം കണക്കാക്കും, നിങ്ങളുടെ സ്വന്തം തുകയും ടൈപ്പ് ചെയ്യാം.',
        run: async (d) => {
          const form = dialog(d.page, 'New enquiry');
          await d.choose(form.getByRole('combobox', { name: 'Room type 1' }), 'Deluxe Room');
          await d.point(field(form, 'Amount quoted'), 'Amount quoted', 1600);
        },
      },
      { en: 'Add what the customer needs in Requirement or notes.', ml: 'കസ്റ്റമർക്ക് വേണ്ടത് Requirement or notes-ൽ ചേർക്കുക.', run: (d) => d.type(field(dialog(d.page, 'New enquiry'), 'Requirement'), 'Anniversary trip, would like a valley view') },
      {
        en: 'Click Save enquiry. It is listed as active, and a follow-up reminder is set for three days later.',
        ml: 'Save enquiry ക്ലിക്ക് ചെയ്യുക. അത് ആക്ടീവായി ലിസ്റ്റിൽ വരുന്നു, മൂന്ന് ദിവസം കഴിഞ്ഞ് ഫോളോ-അപ്പ് റിമൈൻഡറും വെക്കുന്നു.',
        run: async (d) => {
          const form = dialog(d.page, 'New enquiry');
          await d.click(form.getByRole('button', { name: 'Save enquiry' }));
          await form.waitFor({ state: 'hidden', timeout: 20_000 });
          await d.point(row(d.page, 'Ravi Shankar'), undefined, 2400);
        },
      },
      { en: 'You can now record every enquiry. Thank you for watching.', ml: 'ഇനി എല്ലാ എൻക്വയറികളും രേഖപ്പെടുത്താം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'view-enquiries',
    module: MODULE,
    category: CATEGORY,
    order: 2,
    title: 'How to View and Search Enquiries',
    titleMl: 'എൻക്വയറികൾ കാണുകയും തിരയുകയും ചെയ്യുന്ന വിധം',
    description: 'Use the counts, the tabs (active, due, booked, closed, all), and the search box to find enquiries.',
    descriptionMl: 'എൻക്വയറികൾ കണ്ടെത്താൻ എണ്ണങ്ങൾ, ടാബുകൾ (ആക്ടീവ്, ഫോളോ-അപ്പ് സമയമായവ, ബുക്ക് ചെയ്തവ, അടച്ചവ, എല്ലാം), സെർച്ച് ബോക്സ് എന്നിവ ഉപയോഗിക്കുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to find your enquiries.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. നിങ്ങളുടെ എൻക്വയറികൾ എങ്ങനെ കണ്ടെത്താമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Enquiries from the side menu. The counts at the top show active enquiries, those due for a follow-up, those followed up, and those booked.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Enquiries തുറക്കുക. ആക്ടീവ് എൻക്വയറികൾ, ഫോളോ-അപ്പ് സമയമായവ, ഫോളോ-അപ്പ് ചെയ്തവ, ബുക്ക് ചെയ്തവ എന്നിവയുടെ എണ്ണം മുകളിൽ കാണാം.',
        run: async (d) => {
          await openEnquiries(d);
          await d.keepThumbnail();
          await d.point(main(d.page).getByRole('list', { name: 'Enquiry counts' }), undefined, 3000);
        },
      },
      {
        en: 'Each row shows the customer, the stay they asked for, their requirement, the follow-up date, and the status.',
        ml: 'ഓരോ വരിയിലും കസ്റ്റമർ, ചോദിച്ച താമസം, അവരുടെ ആവശ്യം, ഫോളോ-അപ്പ് തീയതി, സ്റ്റാറ്റസ് എന്നിവ കാണാം.',
        run: (d) => d.point(row(d.page, 'Lakshmi Iyer'), undefined, 3000),
      },
      {
        en: 'The tabs show Active, Due for follow-up, Booked, Closed, or All enquiries.',
        ml: 'ടാബുകൾ Active, Due for follow-up, Booked, Closed, അല്ലെങ്കിൽ All എൻക്വയറികൾ കാണിക്കുന്നു.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('tab', { name: 'Due for follow-up' }));
          await d.wait(1200);
          await d.click(main(d.page).getByRole('tab', { name: 'All' }));
          await d.wait(1000);
        },
      },
      {
        en: 'Search by name, phone, email, or requirement, and click Search.',
        ml: 'പേര്, ഫോൺ, ഇമെയിൽ, ആവശ്യം എന്നിവ കൊണ്ട് തിരഞ്ഞ് Search ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.type(main(d.page).getByRole('textbox', { name: 'Search enquiries' }), 'Lakshmi');
          await d.click(main(d.page).getByRole('button', { name: 'Search', exact: true }));
          await d.wait(1400);
        },
      },
      { en: 'You can now find any enquiry quickly. Thank you for watching.', ml: 'ഇനി ഏത് എൻക്വയറിയും വേഗത്തിൽ കണ്ടെത്താം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'enquiry-status',
    module: MODULE,
    category: CATEGORY,
    order: 3,
    title: 'How to Update an Enquiry’s Status',
    titleMl: 'ഒരു എൻക്വയറിയുടെ സ്റ്റാറ്റസ് മാറ്റുന്ന വിധം',
    description: 'Edit an enquiry, mark it booked, close it, or open it again, from the row’s actions.',
    descriptionMl: 'വരിയിലെ ആക്ഷൻസിൽ നിന്ന് എൻക്വയറി മാറ്റുക, ബുക്ക് ചെയ്തതായി അടയാളപ്പെടുത്തുക, അടയ്ക്കുക, അല്ലെങ്കിൽ വീണ്ടും തുറക്കുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to change an enquiry’s status.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു എൻക്വയറിയുടെ സ്റ്റാറ്റസ് എങ്ങനെ മാറ്റാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Enquiries from the side menu.', ml: 'സൈഡ് മെനുവിൽ നിന്ന് Enquiries തുറക്കുക.', run: (d) => openEnquiries(d) },
      {
        en: 'Open the actions button at the end of the row. Edit changes the details, for example new dates.',
        ml: 'വരിയുടെ അവസാനമുള്ള ആക്ഷൻസ് ബട്ടൺ തുറക്കുക. Edit വിവരങ്ങൾ മാറ്റുന്നു, ഉദാഹരണത്തിന് പുതിയ തീയതികൾ.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Actions for enquiry of Lakshmi Iyer' }));
          await d.keepThumbnail();
          await d.point(d.page.getByRole('menu', { name: 'Actions for enquiry of Lakshmi Iyer' }), undefined, 2400);
          await d.page.keyboard.press('Escape');
        },
      },
      {
        en: 'When the customer decides not to come, choose Close enquiry. It moves to the Closed tab.',
        ml: 'കസ്റ്റമർ വരുന്നില്ലെന്ന് തീരുമാനിച്ചാൽ Close enquiry തിരഞ്ഞെടുക്കുക. അത് Closed ടാബിലേക്ക് മാറും.',
        run: async (d) => {
          await rowAction(d, 'Lakshmi Iyer', 'Close enquiry');
          await d.wait(1200);
          await d.click(main(d.page).getByRole('tab', { name: 'Closed' }));
          await d.wait(1200);
        },
      },
      {
        en: 'If they call back, choose Open again. When they confirm, choose Mark booked.',
        ml: 'അവർ തിരികെ വിളിച്ചാൽ Open again തിരഞ്ഞെടുക്കുക. ഉറപ്പിക്കുമ്പോൾ Mark booked തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          await rowAction(d, 'Lakshmi Iyer', 'Open again');
          await d.wait(1000);
          await d.click(main(d.page).getByRole('tab', { name: 'Active' }));
          await rowAction(d, 'Lakshmi Iyer', 'Mark booked');
          await d.wait(1200);
        },
      },
      { en: 'Booked enquiries are counted at the top, so you can see how many enquiries became bookings. Thank you for watching.', ml: 'ബുക്ക് ചെയ്ത എൻക്വയറികൾ മുകളിൽ എണ്ണുന്നു, അതിനാൽ എത്ര എൻക്വയറികൾ ബുക്കിംഗായി എന്ന് കാണാം. കണ്ടതിന് നന്ദി.', run: (d) => d.point(main(d.page).getByRole('list', { name: 'Enquiry counts' }), undefined, 2000) },
    ],
  },
  {
    id: 'enquiry-follow-up',
    module: MODULE,
    category: CATEGORY,
    order: 4,
    title: 'How to Schedule and Do Follow-ups',
    titleMl: 'ഫോളോ-അപ്പുകൾ നിശ്ചയിക്കുകയും ചെയ്യുകയും ചെയ്യുന്ന വിധം',
    description: 'Follow up an enquiry on WhatsApp from its row; the follow-up is recorded and the next reminder can be set.',
    descriptionMl: 'വരിയിൽ നിന്ന് WhatsApp-ൽ ഒരു എൻക്വയറി ഫോളോ-അപ്പ് ചെയ്യുക; ഫോളോ-അപ്പ് രേഖപ്പെടുത്തും, അടുത്ത റിമൈൻഡറും വെക്കാം.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to follow up an enquiry.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു എൻക്വയറി എങ്ങനെ ഫോളോ-അപ്പ് ചെയ്യാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Enquiries. Every new enquiry gets a follow-up date three days later, shown in the Follow-up column. Open the Due for follow-up tab.',
        ml: 'Enquiries തുറക്കുക. ഓരോ പുതിയ എൻക്വയറിക്കും മൂന്ന് ദിവസം കഴിഞ്ഞുള്ള ഫോളോ-അപ്പ് തീയതി ലഭിക്കുന്നു, അത് Follow-up കോളത്തിൽ കാണാം. Due for follow-up ടാബ് തുറക്കുക.',
        run: async (d) => {
          await blockWhatsApp(d);
          await openEnquiries(d);
          await d.click(main(d.page).getByRole('tab', { name: 'Due for follow-up' }));
          await d.keepThumbnail();
        },
      },
      {
        en: 'Click WhatsApp on the row. CloudMyHotel prepares a polite follow-up message with the dates and rooms asked for.',
        ml: 'വരിയിലെ WhatsApp ക്ലിക്ക് ചെയ്യുക. ചോദിച്ച തീയതികളും റൂമുകളും ചേർത്ത് മര്യാദയുള്ള ഒരു ഫോളോ-അപ്പ് സന്ദേശം CloudMyHotel തയ്യാറാക്കുന്നു.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Send WhatsApp to Lakshmi Iyer' }));
          await dialog(d.page, /on WhatsApp$/).waitFor();
          await d.wait(2400);
        },
      },
      {
        en: 'Check the number and the message. You can tick to set the next reminder, if the customer needs more time.',
        ml: 'നമ്പറും സന്ദേശവും പരിശോധിക്കുക. കസ്റ്റമർക്ക് കൂടുതൽ സമയം വേണമെങ്കിൽ അടുത്ത റിമൈൻഡർ വെക്കാൻ ടിക്ക് ചെയ്യാം.',
        run: (d) => d.point(dialog(d.page, /on WhatsApp$/), undefined, 2800),
      },
      {
        en: 'Click Open WhatsApp. WhatsApp opens with the message, and you send it there. CloudMyHotel records the follow-up.',
        ml: 'Open WhatsApp ക്ലിക്ക് ചെയ്യുക. സന്ദേശവുമായി WhatsApp തുറക്കുന്നു, അവിടെ നിന്ന് നിങ്ങൾ അയയ്ക്കുക. CloudMyHotel ഫോളോ-അപ്പ് രേഖപ്പെടുത്തുന്നു.',
        run: async (d) => {
          await d.click(dialog(d.page, /on WhatsApp$/).getByRole('button', { name: 'Open WhatsApp' }));
          await d.wait(1500);
          for (const extra of d.page.context().pages()) if (extra !== d.page) await extra.close();
          await d.page.bringToFront();
        },
      },
      { en: 'The enquiry now counts as followed up. You can now follow up every enquiry on time. Thank you for watching.', ml: 'ഈ എൻക്വയറി ഇപ്പോൾ ഫോളോ-അപ്പ് ചെയ്തതായി കണക്കാക്കുന്നു. ഇനി എല്ലാ എൻക്വയറികളും സമയത്ത് ഫോളോ-അപ്പ് ചെയ്യാം. കണ്ടതിന് നന്ദി.', run: (d) => d.point(main(d.page).getByRole('list', { name: 'Enquiry counts' }), undefined, 2000) },
    ],
  },
  {
    id: 'enquiry-reminders',
    module: MODULE,
    category: CATEGORY,
    order: 5,
    title: 'How to Use Enquiry Follow-up Reminders',
    titleMl: 'എൻക്വയറി ഫോളോ-അപ്പ് റിമൈൻഡറുകൾ ഉപയോഗിക്കുന്ന വിധം',
    description: 'Use the enquiry reminder bell on every page to see enquiries due for a follow-up and message them.',
    descriptionMl: 'ഫോളോ-അപ്പ് സമയമായ എൻക്വയറികൾ കാണാനും അവർക്ക് സന്ദേശം അയയ്ക്കാനും എല്ലാ പേജിലുമുള്ള എൻക്വയറി റിമൈൻഡർ ബെൽ ഉപയോഗിക്കുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how the enquiry reminders work.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. എൻക്വയറി റിമൈൻഡറുകൾ എങ്ങനെ പ്രവർത്തിക്കുന്നു എന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'On every page, the notifications show how many enquiries are due for a follow-up. Click it.',
        ml: 'എത്ര എൻക്വയറികൾക്ക് ഫോളോ-അപ്പ് സമയമായി എന്ന് എല്ലാ പേജിലും നോട്ടിഫിക്കേഷനുകൾ കാണിക്കുന്നു. അതിൽ ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.click(d.page.getByRole('button', { name: /^Enquiry follow-ups/ }));
          await d.page.getByRole('region', { name: 'Enquiry follow-ups' }).waitFor();
        },
      },
      {
        en: 'The panel lists each enquiry due today or earlier, with the customer and the dates they asked for.',
        ml: 'ഇന്നോ അതിന് മുമ്പോ സമയമായ ഓരോ എൻക്വയറിയും കസ്റ്റമറും ചോദിച്ച തീയതികളും സഹിതം പാനലിൽ കാണാം.',
        run: (d) => d.point(d.page.getByRole('region', { name: 'Enquiry follow-ups' }), undefined, 3000),
      },
      {
        en: 'Click WhatsApp next to an enquiry to follow it up, the same way as on the Enquiries page.',
        ml: 'Enquiries പേജിലെ പോലെ തന്നെ, ഫോളോ-അപ്പ് ചെയ്യാൻ ഒരു എൻക്വയറിക്ക് അടുത്തുള്ള WhatsApp ക്ലിക്ക് ചെയ്യുക.',
        run: (d) => d.point(d.page.getByRole('region', { name: 'Enquiry follow-ups' }).getByRole('button', { name: /WhatsApp/ }).first(), 'WhatsApp', 2400),
      },
      { en: 'The count goes down as you follow up. Thank you for watching.', ml: 'നിങ്ങൾ ഫോളോ-അപ്പ് ചെയ്യുന്നതനുസരിച്ച് എണ്ണം കുറയും. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'enquiry-whatsapp',
    module: MODULE,
    category: CATEGORY,
    order: 6,
    title: 'How to Message a Customer on WhatsApp',
    titleMl: 'WhatsApp-ൽ കസ്റ്റമർക്ക് സന്ദേശം അയയ്ക്കുന്ന വിധം',
    description: 'Send a customer a prepared WhatsApp message from CloudMyHotel; WhatsApp opens and you send it there.',
    descriptionMl: 'CloudMyHotel-ൽ നിന്ന് തയ്യാറാക്കിയ ഒരു WhatsApp സന്ദേശം കസ്റ്റമർക്ക് അയയ്ക്കുക; WhatsApp തുറക്കും, അവിടെ നിന്ന് നിങ്ങൾ അയയ്ക്കുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to message a customer on WhatsApp.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. WhatsApp-ൽ ഒരു കസ്റ്റമർക്ക് എങ്ങനെ സന്ദേശം അയയ്ക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Enquiries, and click WhatsApp on the customer’s row.',
        ml: 'Enquiries തുറന്ന് കസ്റ്റമറുടെ വരിയിലെ WhatsApp ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await blockWhatsApp(d);
          await openEnquiries(d);
          await d.click(main(d.page).getByRole('button', { name: 'Send WhatsApp to Lakshmi Iyer' }));
          await dialog(d.page, /on WhatsApp$/).waitFor();
          await d.keepThumbnail();
        },
      },
      {
        en: 'The number is taken from the enquiry, with the country code. Check it is the customer’s WhatsApp number.',
        ml: 'കൺട്രി കോഡ് സഹിതം നമ്പർ എൻക്വയറിയിൽ നിന്ന് എടുക്കുന്നു. അത് കസ്റ്റമറുടെ WhatsApp നമ്പറാണോ എന്ന് പരിശോധിക്കുക.',
        run: (d) => d.point(dialog(d.page, /on WhatsApp$/).getByRole('textbox').first(), undefined, 2400),
      },
      {
        en: 'The message is ready. Open WhatsApp opens WhatsApp on this computer or phone with it, and you press send there. CloudMyHotel never sends messages by itself.',
        ml: 'സന്ദേശം തയ്യാറാണ്. Open WhatsApp ഈ കമ്പ്യൂട്ടറിലോ ഫോണിലോ സന്ദേശവുമായി WhatsApp തുറക്കുന്നു, അവിടെ നിങ്ങൾ send അമർത്തുക. CloudMyHotel ഒരിക്കലും സ്വയം സന്ദേശങ്ങൾ അയയ്ക്കുന്നില്ല.',
        run: (d) => d.point(dialog(d.page, /on WhatsApp$/).getByRole('button', { name: 'Open WhatsApp' }), 'Open WhatsApp', 3200),
      },
      {
        en: 'The same WhatsApp button is used for the registration card, the bill, and the dashboard reminders.',
        ml: 'രജിസ്ട്രേഷൻ കാർഡ്, ബിൽ, ഡാഷ്‌ബോർഡ് റിമൈൻഡറുകൾ എന്നിവയ്ക്കും ഇതേ WhatsApp ബട്ടൺ ഉപയോഗിക്കുന്നു.',
        run: async (d) => {
          await d.page.keyboard.press('Escape');
          await d.wait(1500);
        },
      },
      { en: 'You can now message customers on WhatsApp. Thank you for watching.', ml: 'ഇനി WhatsApp-ൽ കസ്റ്റമർമാർക്ക് സന്ദേശം അയയ്ക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'enquiry-to-booking',
    module: MODULE,
    category: CATEGORY,
    order: 7,
    title: 'How to Turn an Enquiry into a Booking',
    titleMl: 'ഒരു എൻക്വയറി ബുക്കിംഗാക്കി മാറ്റുന്ന വിധം',
    description: 'When the customer confirms, make the reservation, then mark the enquiry booked.',
    descriptionMl: 'കസ്റ്റമർ ഉറപ്പിക്കുമ്പോൾ റിസർവേഷൻ എടുത്ത്, തുടർന്ന് എൻക്വയറി ബുക്ക് ചെയ്തതായി അടയാളപ്പെടുത്തുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn what to do when an enquiry becomes a booking.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു എൻക്വയറി ബുക്കിംഗാകുമ്പോൾ എന്ത് ചെയ്യണമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Enquiries, and look at the enquiry: the dates, the guests, and the rooms asked for.',
        ml: 'Enquiries തുറന്ന് എൻക്വയറി നോക്കുക: ചോദിച്ച തീയതികൾ, അതിഥികൾ, റൂമുകൾ.',
        run: async (d) => {
          await openEnquiries(d);
          await d.keepThumbnail();
          await d.point(row(d.page, 'Lakshmi Iyer'), undefined, 2800);
        },
      },
      {
        en: 'Make the reservation as usual, in Reservations or Room Reservation, with the customer as a new guest. The reservation videos show how.',
        ml: 'Reservations-ലോ Room Reservation-ലോ കസ്റ്റമറെ പുതിയ അതിഥിയായി ചേർത്ത് സാധാരണ പോലെ റിസർവേഷൻ എടുക്കുക. എങ്ങനെയെന്ന് റിസർവേഷൻ വീഡിയോകളിൽ കാണാം.',
        run: (d) => d.point(nav(d.page).getByRole('link', { name: 'Room Reservation', exact: true }), 'Room Reservation', 2600),
      },
      {
        en: 'Then, back in Enquiries, open the row’s actions, and choose Mark booked.',
        ml: 'തുടർന്ന് Enquiries-ൽ തിരികെ വന്ന് വരിയിലെ ആക്ഷൻസ് തുറന്ന് Mark booked തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          await rowAction(d, 'Lakshmi Iyer', 'Mark booked');
          await d.wait(1200);
        },
      },
      {
        en: 'The enquiry moves to the Booked tab, and the Booked count goes up. No more reminders are shown for it.',
        ml: 'എൻക്വയറി Booked ടാബിലേക്ക് മാറുന്നു, Booked എണ്ണം കൂടുന്നു. ഇനി അതിന് റിമൈൻഡറുകൾ കാണിക്കില്ല.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('tab', { name: 'Booked' }));
          await d.wait(1600);
        },
      },
      { en: 'You can now turn enquiries into bookings. Thank you for watching.', ml: 'ഇനി എൻക്വയറികൾ ബുക്കിംഗുകളാക്കി മാറ്റാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
];
