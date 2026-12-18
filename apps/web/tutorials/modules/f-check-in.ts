// Module F. Check-in Process (owner request 2026-12-08: "create balance steps videos"), scripted from the real screens
// (tutorials/explore.spec.ts, busy demo hotel): checking in today's arrival (GVM-R4, Sneha Varghese, room 103) step by
// step (guest and ID, stay, travel details, payment, review), a walk-in check-in, the Guest Registration Card (GRC) and
// how to print or send it, and moving an in-house guest to another room. English narration only (no Malayalam voice yet).
import type { Locator, Page } from '@playwright/test';
import { callApi } from '../kit/api';
import type { Director } from '../kit/director';
import { sampleIdCard } from '../kit/sample-files';
import type { DemoHotel, TutorialScript } from '../kit/types';

const MODULE = 'F. Check-in Process';
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const main = (page: Page) => page.getByRole('main');
const dialog = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name });
const field = (scope: Locator, label: string) => scope.getByLabel(new RegExp(`^${label}`));
const step = (page: Page, name: RegExp) => main(page).getByRole('region', { name });

// Opens today's arrival GVM-R4 from Reservations, then its Check in button.
async function openArrival(d: Director): Promise<void> {
  await d.click(nav(d.page).getByRole('link', { name: 'Reservations', exact: true }));
  await d.page.getByRole('heading', { name: 'Reservations', level: 1 }).waitFor();
  await d.click(main(d.page).getByRole('link', { name: 'GVM-R4', exact: true }));
  await d.page.getByRole('heading', { name: 'GVM-R4', level: 1 }).waitFor();
  await d.click(main(d.page).getByRole('link', { name: 'Check in', exact: true }));
  await step(d.page, /Guest and ID/).waitFor();
}

// Opens Check-in from the side menu: the list of guests checked in now.
async function openCheckedIn(d: Director): Promise<void> {
  await d.click(nav(d.page).getByRole('link', { name: 'Check-in', exact: true }));
  await d.page.getByRole('heading', { name: 'Check-in', level: 1 }).waitFor();
}

// A guest's row on the Check-in list.
const inHouseRow = (page: Page, guest: string) => main(page).getByRole('row').filter({ hasText: guest });

// Uploads a sample ID for the arriving guest in the Guest and ID step (off the narration's focus, but on screen).
async function uploadArrivalId(d: Director, guestName: string): Promise<void> {
  const panel = step(d.page, /Guest and ID/).getByRole('region', { name: 'ID documents' });
  await d.click(panel.getByRole('button', { name: 'Upload ID document' }));
  const form = dialog(d.page, 'Upload ID document');
  await form.waitFor();
  await d.choose(field(form, 'Document type'), 'Aadhaar');
  const card = await sampleIdCard(d.page, guestName);
  await d.moveTo(field(form, 'File'));
  await field(form, 'File').setInputFiles(card);
  await d.click(form.getByRole('button', { name: 'Upload', exact: true }));
  await form.waitFor({ state: 'hidden', timeout: 30_000 });
  await panel.getByRole('list', { name: 'Uploaded ID documents' }).waitFor();
}

// Chooses "No payment received" in the Payment step.
async function noPayment(d: Director): Promise<void> {
  await d.click(step(d.page, /Payment/).getByRole('radio', { name: 'No payment received' }));
}

// Check-in, then Confirm check-in; ends on the GRC page.
async function confirmCheckIn(d: Director, title: RegExp): Promise<void> {
  await d.click(main(d.page).getByRole('button', { name: 'Check-in', exact: true }));
  const review = dialog(d.page, title);
  await review.waitFor();
  await d.wait(1200);
  await d.click(review.getByRole('button', { name: /^Confirm check-in/ }));
  await d.page.waitForURL(/\/registration-cards\//, { timeout: 30_000 });
  await d.page.getByRole('heading', { name: /^Guest Registration Card/, level: 1 }).waitFor();
}

// Room 103 may take up to two extra beds (the demo rooms take none).
const extraBedsIn103 = async (api: Parameters<NonNullable<TutorialScript['prepare']>>[0], demo: DemoHotel) => {
  await callApi(api, 'PATCH', `/rooms/${demo.rooms.find((room) => room.roomNumber === '103')!.id}`, { maxExtraBeds: 2 });
};

export const checkIn: TutorialScript[] = [
  {
    id: 'check-in-reservation',
    module: MODULE,
    category: 'check-in-process',
    order: 1,
    title: 'How to Check In a Guest with a Reservation',
    titleMl: 'റിസർവേഷനുള്ള അതിഥിയെ ചെക്ക്-ഇൻ ചെയ്യുന്ന വിധം',
    description: 'Check in today’s arrival: confirm the reservation, the guest and ID, the stay, and the payment, then confirm.',
    descriptionMl: 'ഇന്ന് എത്തുന്ന അതിഥിയെ ചെക്ക്-ഇൻ ചെയ്യുക: റിസർവേഷൻ, അതിഥിയും ID-യും, താമസം, പേയ്‌മെന്റ് എന്നിവ പരിശോധിച്ച് ഉറപ്പാക്കുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to check in a guest who has a reservation.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. റിസർവേഷനുള്ള ഒരു അതിഥിയെ എങ്ങനെ ചെക്ക്-ഇൻ ചെയ്യാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Reservations, and click the guest’s reservation number. You can also start from the room card on the Dashboard. Click Check in.',
        ml: 'Reservations തുറന്ന് അതിഥിയുടെ റിസർവേഷൻ നമ്പറിൽ ക്ലിക്ക് ചെയ്യുക. ഡാഷ്‌ബോർഡിലെ റൂം കാർഡിൽ നിന്നും തുടങ്ങാം. Check in ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await openArrival(d);
          await d.keepThumbnail();
        },
      },
      { en: 'Step one shows the reservation: the guest, the room, the dates, and any advance already received.', ml: 'ഒന്നാമത്തെ ഘട്ടത്തിൽ റിസർവേഷൻ കാണാം: അതിഥി, റൂം, തീയതികൾ, നേരത്തെ ലഭിച്ച അഡ്വാൻസ്.', run: (d) => d.point(step(d.page, /Reservation/), undefined, 2800) },
      {
        en: 'Step two is the guest and ID. Check the guest’s details. Upload a photo or scan of the ID shown at the desk.',
        ml: 'രണ്ടാമത്തെ ഘട്ടം അതിഥിയും ID-യുമാണ്. അതിഥിയുടെ വിവരങ്ങൾ പരിശോധിക്കുക. ഡെസ്കിൽ കാണിച്ച ID-യുടെ ഫോട്ടോയോ സ്കാനോ അപ്‌ലോഡ് ചെയ്യുക.',
        run: (d) => uploadArrivalId(d, 'Sneha Varghese'),
      },
      {
        en: 'Step three is the stay. Confirm the number of guests in the room, the actual check-in time, and the expected departure time.',
        ml: 'മൂന്നാമത്തെ ഘട്ടം താമസമാണ്. റൂമിലെ അതിഥികളുടെ എണ്ണം, യഥാർത്ഥ ചെക്ക്-ഇൻ സമയം, പ്രതീക്ഷിക്കുന്ന പോകുന്ന സമയം എന്നിവ ഉറപ്പാക്കുക.',
        run: async (d) => {
          await d.point(main(d.page).getByRole('table', { name: 'Guests per room' }), undefined, 1800);
          await d.point(field(step(d.page, /Stay/), 'Actual check-in'), undefined, 1300);
        },
      },
      {
        en: 'Step four is the payment. If the guest pays now, choose Payment received. Here, the guest will pay at check-out, so choose No payment received.',
        ml: 'നാലാമത്തെ ഘട്ടം പേയ്‌മെന്റാണ്. അതിഥി ഇപ്പോൾ പണം നൽകുന്നുണ്ടെങ്കിൽ Payment received തിരഞ്ഞെടുക്കുക. ഇവിടെ അതിഥി ചെക്ക്-ഔട്ട് സമയത്ത് പണം നൽകും, അതിനാൽ No payment received തിരഞ്ഞെടുക്കുക.',
        run: (d) => noPayment(d),
      },
      { en: 'The estimated bill on the right shows the room charges, tax, and what will be outstanding after check-in.', ml: 'വലതുവശത്തെ ഏകദേശ ബില്ലിൽ റൂം ചാർജ്, ടാക്സ്, ചെക്ക്-ഇന്നിനു ശേഷം അടയ്ക്കാൻ ബാക്കിയുള്ളത് എന്നിവ കാണാം.', run: (d) => d.point(main(d.page).getByRole('complementary', { name: 'Estimate' }), 'Estimated bill', 2600) },
      {
        en: 'Click Check-in. Check the summary, then click Confirm check-in.',
        ml: 'Check-in ക്ലിക്ക് ചെയ്യുക. സംഗ്രഹം പരിശോധിച്ച് Confirm check-in ക്ലിക്ക് ചെയ്യുക.',
        run: (d) => confirmCheckIn(d, /^Confirm check-in of GVM-R4/),
      },
      {
        en: 'The guest is checked in, and the Guest Registration Card opens, ready to print or send. The room now shows as occupied.',
        ml: 'അതിഥി ചെക്ക്-ഇൻ ആയി, പ്രിന്റ് ചെയ്യാനോ അയയ്ക്കാനോ തയ്യാറായി ഗസ്റ്റ് രജിസ്ട്രേഷൻ കാർഡ് തുറക്കുന്നു. റൂം ഇപ്പോൾ ആളുള്ളതായി കാണിക്കും.',
        run: (d) => d.point(main(d.page).getByRole('article').first(), undefined, 2800),
      },
      { en: 'You can now check in guests with a reservation. Thank you for watching.', ml: 'ഇനി റിസർവേഷനുള്ള അതിഥികളെ ചെക്ക്-ഇൻ ചെയ്യാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'check-in-walk-in',
    module: MODULE,
    category: 'check-in-process',
    order: 2,
    title: 'How to Check In a Walk-in Guest',
    titleMl: 'റിസർവേഷനില്ലാതെ വരുന്ന അതിഥിയെ ചെക്ക്-ഇൻ ചെയ്യുന്ന വിധം',
    description: 'Check in a guest without a reservation: pick a free room, enter the guest and ID, choose billing, and confirm.',
    descriptionMl: 'റിസർവേഷനില്ലാത്ത അതിഥിയെ ചെക്ക്-ഇൻ ചെയ്യുക: ഒഴിവുള്ള റൂം എടുക്കുക, അതിഥിയെയും ID-യും നൽകുക, ബില്ലിംഗ് തിരഞ്ഞെടുത്ത് ഉറപ്പാക്കുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to check in a guest who arrives without a reservation.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. റിസർവേഷനില്ലാതെ എത്തുന്ന അതിഥിയെ എങ്ങനെ ചെക്ക്-ഇൻ ചെയ്യാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Check-in from the side menu, and click New check-in.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Check-in തുറന്ന് New check-in ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Check-in', exact: true }));
          await d.page.getByRole('heading', { name: 'Check-in', level: 1 }).waitFor();
          await d.click(main(d.page).getByRole('link', { name: 'New check-in' }));
          await d.page.getByRole('heading', { name: 'Walk-in check-in', level: 1 }).waitFor();
          await d.keepThumbnail();
        },
      },
      {
        en: 'Under Stay, check-in is now. Choose the check-out date, and the number of adults and children.',
        ml: 'Stay എന്ന ഭാഗത്ത് ചെക്ക്-ഇൻ ഇപ്പോഴാണ്. ചെക്ക്-ഔട്ട് തീയതിയും മുതിർന്നവരുടെയും കുട്ടികളുടെയും എണ്ണവും തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          const stay = step(d.page, /Stay/).first();
          await d.point(stay.getByLabel(/^Check-out date/), undefined, 1500);
          await d.type(stay.getByRole('spinbutton', { name: 'Adults' }), '2');
        },
      },
      {
        en: 'Under Room, pick a free room. Rooms that are occupied, booked, or under maintenance cannot be chosen. Here, room 202.',
        ml: 'Room എന്ന ഭാഗത്ത് ഒഴിവുള്ള റൂം എടുക്കുക. ആളുള്ളതോ ബുക്ക് ചെയ്തതോ സർവീസിന് പുറത്തുള്ളതോ ആയ റൂമുകൾ തിരഞ്ഞെടുക്കാനാകില്ല. ഇവിടെ റൂം 202.',
        run: async (d) => {
          await d.point(main(d.page).getByRole('list', { name: 'Rooms' }), undefined, 1500);
          await d.click(main(d.page).getByRole('list', { name: 'Rooms' }).getByRole('radio', { name: 'Room 202' }));
        },
      },
      {
        en: 'Under Guest and ID, search for the guest. For a new guest, click New guest, fill in the details, and add the ID file.',
        ml: 'Guest and ID-ൽ അതിഥിയെ തിരയുക. പുതിയ അതിഥിയാണെങ്കിൽ New guest ക്ലിക്ക് ചെയ്ത് വിവരങ്ങൾ പൂരിപ്പിച്ച് ID ഫയൽ ചേർക്കുക.',
        run: async (d) => {
          const section = step(d.page, /Guest and ID/);
          await d.click(section.getByRole('button', { name: 'New guest' }));
          const form = dialog(d.page, 'Add guest');
          await form.waitFor();
          await d.type(field(form, 'Full name'), 'Vivek Shenoy');
          await d.type(form.getByRole('textbox', { name: /^Mobile number/ }), '98472 60193');
          await d.choose(field(form, 'ID type'), 'Driving licence');
          await field(form, 'ID files').setInputFiles(await sampleIdCard(d.page, 'Vivek Shenoy'));
          await d.click(form.getByRole('button', { name: 'Add guest' }));
          await form.waitFor({ state: 'hidden', timeout: 20_000 });
        },
      },
      {
        en: 'Under Stay details and billing, choose With GST, and add any extra beds. Under Payment, record what the guest pays now, or No payment received.',
        ml: 'Stay details and billing-ൽ With GST തിരഞ്ഞെടുത്ത് ആവശ്യമെങ്കിൽ എക്സ്ട്രാ ബെഡ് ചേർക്കുക. Payment-ൽ അതിഥി ഇപ്പോൾ അടയ്ക്കുന്നത് രേഖപ്പെടുത്തുക, അല്ലെങ്കിൽ No payment received.',
        run: async (d) => {
          await d.point(step(d.page, /Stay details and billing/), undefined, 1800);
          await noPayment(d);
        },
      },
      {
        en: 'Click Check-in, check the summary, and click Confirm check-in.',
        ml: 'Check-in ക്ലിക്ക് ചെയ്ത്, സംഗ്രഹം പരിശോധിച്ച്, Confirm check-in ക്ലിക്ക് ചെയ്യുക.',
        run: (d) => confirmCheckIn(d, /^Confirm/),
      },
      {
        en: 'The guest is checked in, with a GRC number, and the registration card opens.',
        ml: 'GRC നമ്പറോടെ അതിഥി ചെക്ക്-ഇൻ ആയി, രജിസ്ട്രേഷൻ കാർഡ് തുറക്കുന്നു.',
        run: (d) => d.point(main(d.page).getByRole('article').first(), undefined, 2600),
      },
      { en: 'You can now check in walk-in guests. Thank you for watching.', ml: 'ഇനി റിസർവേഷനില്ലാതെ വരുന്ന അതിഥികളെ ചെക്ക്-ഇൻ ചെയ്യാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'check-in-id-proof',
    module: MODULE,
    category: 'check-in-process',
    order: 3,
    title: 'How to Add ID Proof During Check-in',
    titleMl: 'ചെക്ക്-ഇൻ സമയത്ത് ID പ്രൂഫ് ചേർക്കുന്ന വിധം',
    description: 'Add or correct the guest’s ID type and upload the ID document in the Guest and ID step of check-in.',
    descriptionMl: 'ചെക്ക്-ഇന്നിലെ Guest and ID ഘട്ടത്തിൽ അതിഥിയുടെ ID തരം ചേർക്കുകയോ തിരുത്തുകയോ ചെയ്ത് ID രേഖ അപ്‌ലോഡ് ചെയ്യുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to add the guest’s ID proof while checking in.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ചെക്ക്-ഇൻ ചെയ്യുമ്പോൾ അതിഥിയുടെ ID പ്രൂഫ് എങ്ങനെ ചേർക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open the arriving guest’s reservation from Reservations, and click Check in.', ml: 'Reservations-ൽ നിന്ന് എത്തുന്ന അതിഥിയുടെ റിസർവേഷൻ തുറന്ന് Check in ക്ലിക്ക് ചെയ്യുക.', run: (d) => openArrival(d) },
      {
        en: 'Step two, Guest and ID, shows the guest’s details and their identification. The ID type is required before check-in.',
        ml: 'രണ്ടാമത്തെ ഘട്ടമായ Guest and ID-ൽ അതിഥിയുടെ വിവരങ്ങളും ID-യും കാണാം. ചെക്ക്-ഇന്നിന് മുമ്പ് ID തരം നിർബന്ധമാണ്.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(step(d.page, /Guest and ID/), undefined, 2800);
        },
      },
      {
        en: 'To add or correct the ID type, click Edit guest details. Choose the ID type, and click Save changes.',
        ml: 'ID തരം ചേർക്കാനോ തിരുത്താനോ Edit guest details ക്ലിക്ക് ചെയ്യുക. ID തരം തിരഞ്ഞെടുത്ത് Save changes ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(step(d.page, /Guest and ID/).getByRole('button', { name: 'Edit guest details' }));
          const form = dialog(d.page, 'Edit guest');
          await form.waitFor();
          await d.choose(field(form, 'ID type'), 'Aadhaar');
          await d.click(form.getByRole('button', { name: 'Save changes' }));
          await form.waitFor({ state: 'hidden', timeout: 20_000 });
        },
      },
      {
        en: 'Then upload a copy of the ID under ID documents: click Upload ID document, choose the type and the file, and click Upload.',
        ml: 'തുടർന്ന് ID documents-ൽ ID-യുടെ കോപ്പി അപ്‌ലോഡ് ചെയ്യുക: Upload ID document ക്ലിക്ക് ചെയ്ത്, തരവും ഫയലും തിരഞ്ഞെടുത്ത്, Upload ക്ലിക്ക് ചെയ്യുക.',
        run: (d) => uploadArrivalId(d, 'Sneha Varghese'),
      },
      {
        en: 'The ID is saved privately with the guest. If your hotel requires an uploaded ID, check-in cannot continue without one, unless an Admin or Manager gives a reason.',
        ml: 'ID അതിഥിയോടൊപ്പം സ്വകാര്യമായി സൂക്ഷിക്കുന്നു. നിങ്ങളുടെ ഹോട്ടലിൽ ID അപ്‌ലോഡ് നിർബന്ധമാണെങ്കിൽ, അഡ്മിനോ മാനേജറോ കാരണം നൽകാതെ അതില്ലാതെ ചെക്ക്-ഇൻ തുടരാനാകില്ല.',
        run: (d) => d.point(step(d.page, /Guest and ID/).getByRole('list', { name: 'Uploaded ID documents' }), undefined, 3000),
      },
      { en: 'Continue with the stay and payment steps as usual. Thank you for watching.', ml: 'താമസം, പേയ്‌മെന്റ് ഘട്ടങ്ങൾ സാധാരണ പോലെ തുടരുക. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'check-in-advance',
    module: MODULE,
    category: 'check-in-process',
    order: 4,
    title: 'How to Record an Advance Payment at Check-in',
    titleMl: 'ചെക്ക്-ഇൻ സമയത്ത് അഡ്വാൻസ് പേയ്‌മെന്റ് രേഖപ്പെടുത്തുന്ന വിധം',
    description: 'Record the money a guest pays at check-in, split over several payment methods if needed.',
    descriptionMl: 'ചെക്ക്-ഇൻ സമയത്ത് അതിഥി നൽകുന്ന പണം രേഖപ്പെടുത്തുക, ആവശ്യമെങ്കിൽ പല പേയ്‌മെന്റ് രീതികളായി.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to record a payment when the guest checks in.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. അതിഥി ചെക്ക്-ഇൻ ചെയ്യുമ്പോൾ പേയ്‌മെന്റ് എങ്ങനെ രേഖപ്പെടുത്താമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open the arriving guest’s reservation from Reservations, and click Check in. Complete the guest and stay steps as usual.',
        ml: 'Reservations-ൽ നിന്ന് എത്തുന്ന അതിഥിയുടെ റിസർവേഷൻ തുറന്ന് Check in ക്ലിക്ക് ചെയ്യുക. അതിഥി, താമസം എന്നീ ഘട്ടങ്ങൾ സാധാരണ പോലെ പൂർത്തിയാക്കുക.',
        run: async (d) => {
          await openArrival(d);
          await uploadArrivalId(d, 'Sneha Varghese');
        },
      },
      {
        en: 'In step four, Payment, choose Payment received.',
        ml: 'നാലാമത്തെ ഘട്ടമായ Payment-ൽ Payment received തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          await d.click(step(d.page, /Payment/).getByRole('radio', { name: 'Payment received', exact: true }));
          await d.keepThumbnail();
        },
      },
      {
        en: 'Enter the amount, and choose the method, for example Cash.',
        ml: 'തുക നൽകി രീതി തിരഞ്ഞെടുക്കുക, ഉദാഹരണത്തിന് Cash.',
        run: async (d) => {
          const pay = step(d.page, /Payment/);
          await d.type(field(pay, 'Amount').first(), '3000');
          await d.choose(field(pay, 'Method').first(), 'Cash');
        },
      },
      {
        en: 'If the guest pays part by another method, click Add another payment. Here, the rest is paid by UPI, with its reference.',
        ml: 'അതിഥി ഒരു ഭാഗം മറ്റൊരു രീതിയിൽ അടയ്ക്കുന്നെങ്കിൽ Add another payment ക്ലിക്ക് ചെയ്യുക. ഇവിടെ ബാക്കി UPI വഴി, റഫറൻസ് സഹിതം.',
        run: async (d) => {
          const pay = step(d.page, /Payment/);
          await d.click(pay.getByRole('button', { name: 'Add another payment' }));
          await d.type(field(pay, 'Amount').nth(1), '2000');
          await d.choose(field(pay, 'Method').nth(1), 'UPI');
          await d.type(field(pay, 'Reference').nth(1), 'UPI 5521 0934');
        },
      },
      {
        en: 'The total entered and the balance after are shown. The estimated bill shows what is paid now and what stays outstanding.',
        ml: 'നൽകിയ ആകെ തുകയും ശേഷമുള്ള ബാക്കിയും കാണാം. ഇപ്പോൾ അടച്ചതും ബാക്കി നിൽക്കുന്നതും ഏകദേശ ബില്ലിൽ കാണാം.',
        run: (d) => d.point(main(d.page).getByRole('complementary', { name: 'Estimate' }), 'Estimated bill', 2800),
      },
      {
        en: 'Click Check-in, and Confirm check-in. The payments are saved on the guest’s bill.',
        ml: 'Check-in, തുടർന്ന് Confirm check-in ക്ലിക്ക് ചെയ്യുക. പേയ്‌മെന്റുകൾ അതിഥിയുടെ ബില്ലിൽ സേവ് ആകുന്നു.',
        run: (d) => confirmCheckIn(d, /^Confirm check-in of GVM-R4/),
      },
      { en: 'You can now record payments at check-in. Thank you for watching.', ml: 'ഇനി ചെക്ക്-ഇൻ സമയത്ത് പേയ്‌മെന്റുകൾ രേഖപ്പെടുത്താം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'check-in-extra-bed',
    module: MODULE,
    category: 'check-in-process',
    order: 5,
    title: 'How to Add an Extra Bed or Extra Charges at Check-in',
    titleMl: 'ചെക്ക്-ഇൻ സമയത്ത് എക്സ്ട്രാ ബെഡോ അധിക ചാർജോ ചേർക്കുന്ന വിധം',
    description: 'Add extra beds to a room while checking in, and see how they are charged on the bill.',
    descriptionMl: 'ചെക്ക്-ഇൻ ചെയ്യുമ്പോൾ റൂമിൽ എക്സ്ട്രാ ബെഡ് ചേർക്കുക, ബില്ലിൽ അത് എങ്ങനെ ചാർജ് ചെയ്യുന്നു എന്ന് കാണുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    prepare: extraBedsIn103,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to add an extra bed while checking in.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ചെക്ക്-ഇൻ ചെയ്യുമ്പോൾ എക്സ്ട്രാ ബെഡ് എങ്ങനെ ചേർക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open the arriving guest’s reservation from Reservations, and click Check in. Complete the guest and ID step.',
        ml: 'Reservations-ൽ നിന്ന് എത്തുന്ന അതിഥിയുടെ റിസർവേഷൻ തുറന്ന് Check in ക്ലിക്ക് ചെയ്യുക. അതിഥിയും ID-യും എന്ന ഘട്ടം പൂർത്തിയാക്കുക.',
        run: async (d) => {
          await openArrival(d);
          await uploadArrivalId(d, 'Sneha Varghese');
        },
      },
      {
        en: 'In step three, Stay, the table lists each room with its guests. The family has a third person, so add one adult and one extra bed.',
        ml: 'മൂന്നാമത്തെ ഘട്ടമായ Stay-ൽ ഓരോ റൂമും അതിലെ അതിഥികളും പട്ടികയിൽ കാണാം. കുടുംബത്തിൽ മൂന്നാമതൊരാൾ ഉണ്ട്, അതിനാൽ ഒരു മുതിർന്നയാളെയും ഒരു എക്സ്ട്രാ ബെഡും ചേർക്കുക.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.type(main(d.page).getByRole('spinbutton', { name: 'Adults in room 103' }), '3');
          await d.choose(main(d.page).getByRole('combobox', { name: 'Extra beds in room 103' }), '1');
        },
      },
      {
        en: 'Each room can take only as many extra beds as set for it in Property Setup. The extra-bed rate is charged for every night.',
        ml: 'Property Setup-ൽ നൽകിയിട്ടുള്ളത്ര എക്സ്ട്രാ ബെഡുകൾ മാത്രമേ ഓരോ റൂമിലും ചേർക്കാനാകൂ. എക്സ്ട്രാ ബെഡ് നിരക്ക് എല്ലാ രാത്രിക്കും ചാർജ് ചെയ്യും.',
        run: (d) => d.point(main(d.page).getByRole('complementary', { name: 'Estimate' }).getByText('Extra beds'), 'Extra beds', 2800),
      },
      {
        en: 'Add any special requests here. Then record the payment, and confirm the check-in as usual.',
        ml: 'പ്രത്യേക ആവശ്യങ്ങൾ ഉണ്ടെങ്കിൽ ഇവിടെ ചേർക്കുക. തുടർന്ന് പേയ്‌മെന്റ് രേഖപ്പെടുത്തി സാധാരണ പോലെ ചെക്ക്-ഇൻ ഉറപ്പാക്കുക.',
        run: async (d) => {
          await d.type(field(step(d.page, /Stay/), 'Special requests'), 'Extra pillow and blanket');
          await noPayment(d);
          await confirmCheckIn(d, /^Confirm check-in of GVM-R4/);
        },
      },
      {
        en: 'After check-in, more extra beds can be added from the reservation, with Add extra bed. Other charges, like food or laundry, are added during the stay or at check-out.',
        ml: 'ചെക്ക്-ഇന്നിനു ശേഷം റിസർവേഷനിൽ Add extra bed വഴി കൂടുതൽ എക്സ്ട്രാ ബെഡുകൾ ചേർക്കാം. ഭക്ഷണം, ലോൺഡ്രി പോലുള്ള മറ്റ് ചാർജുകൾ താമസത്തിനിടയിലോ ചെക്ക്-ഔട്ട് സമയത്തോ ചേർക്കുന്നു.',
        run: (d) => d.wait(2000),
      },
      { en: 'You can now add extra beds at check-in. Thank you for watching.', ml: 'ഇനി ചെക്ക്-ഇൻ സമയത്ത് എക്സ്ട്രാ ബെഡുകൾ ചേർക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'complete-grc',
    module: MODULE,
    category: 'guest-registration-card',
    order: 1,
    title: 'How to Complete the Guest Registration Card (GRC)',
    titleMl: 'ഗസ്റ്റ് രജിസ്ട്രേഷൻ കാർഡ് (GRC) പൂർത്തിയാക്കുന്ന വിധം',
    description: 'Fill in the travel details at check-in, and read the Guest Registration Card that CloudMyHotel makes for each room.',
    descriptionMl: 'ചെക്ക്-ഇൻ സമയത്ത് യാത്രാ വിവരങ്ങൾ പൂരിപ്പിക്കുക, ഓരോ റൂമിനും CloudMyHotel തയ്യാറാക്കുന്ന ഗസ്റ്റ് രജിസ്ട്രേഷൻ കാർഡ് കാണുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how the Guest Registration Card, or GRC, is filled in.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഗസ്റ്റ് രജിസ്ട്രേഷൻ കാർഡ് അഥവാ GRC എങ്ങനെ പൂരിപ്പിക്കുന്നു എന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'The GRC is made at check-in from what you enter. Open the arriving guest’s reservation, and click Check in. Their details and ID come from step two.',
        ml: 'ചെക്ക്-ഇൻ സമയത്ത് നിങ്ങൾ നൽകുന്ന വിവരങ്ങളിൽ നിന്നാണ് GRC തയ്യാറാക്കുന്നത്. എത്തുന്ന അതിഥിയുടെ റിസർവേഷൻ തുറന്ന് Check in ക്ലിക്ക് ചെയ്യുക. അവരുടെ വിവരങ്ങളും ID-യും രണ്ടാമത്തെ ഘട്ടത്തിൽ നിന്ന് വരുന്നു.',
        run: async (d) => {
          await openArrival(d);
          await uploadArrivalId(d, 'Sneha Varghese');
        },
      },
      {
        en: 'In step three, fill in the travel details for the card: where the guest is arriving from, where they go next, and the purpose of the visit.',
        ml: 'മൂന്നാമത്തെ ഘട്ടത്തിൽ കാർഡിനുള്ള യാത്രാ വിവരങ്ങൾ പൂരിപ്പിക്കുക: അതിഥി എവിടെ നിന്ന് വരുന്നു, അടുത്തതായി എവിടേക്ക് പോകുന്നു, സന്ദർശനത്തിന്റെ ഉദ്ദേശ്യം.',
        run: async (d) => {
          const stay = step(d.page, /Stay/);
          await d.type(field(stay, 'Arriving from'), 'Kottayam');
          await d.type(field(stay, 'Going to'), 'Thekkady');
          await d.type(field(stay, 'Purpose of visit'), 'Holiday');
        },
      },
      {
        en: 'Record the payment, and confirm the check-in.',
        ml: 'പേയ്‌മെന്റ് രേഖപ്പെടുത്തി ചെക്ക്-ഇൻ ഉറപ്പാക്കുക.',
        run: async (d) => {
          await noPayment(d);
          await confirmCheckIn(d, /^Confirm check-in of GVM-R4/);
          await d.keepThumbnail();
        },
      },
      {
        en: 'The card shows the GRC number, the guest’s details and ID, the room and stay, the travel details, and the charges and payments.',
        ml: 'കാർഡിൽ GRC നമ്പർ, അതിഥിയുടെ വിവരങ്ങളും ID-യും, റൂമും താമസവും, യാത്രാ വിവരങ്ങൾ, ചാർജുകളും പേയ്‌മെന്റുകളും കാണാം.',
        run: (d) => d.point(main(d.page).getByRole('article').first(), undefined, 3200),
      },
      {
        en: 'At the bottom are the lines for the guest’s and the hotel’s signatures, for the printed card.',
        ml: 'പ്രിന്റ് ചെയ്ത കാർഡിനായി ഏറ്റവും താഴെ അതിഥിയുടെയും ഹോട്ടലിന്റെയും ഒപ്പിനുള്ള വരികളുണ്ട്.',
        run: async (d) => {
          await d.page.mouse.wheel(0, 900);
          await d.wait(2200);
        },
      },
      { en: 'You can now complete the Guest Registration Card. The next video shows how to print or send it. Thank you for watching.', ml: 'ഇനി ഗസ്റ്റ് രജിസ്ട്രേഷൻ കാർഡ് പൂർത്തിയാക്കാം. അത് പ്രിന്റ് ചെയ്യുന്നതോ അയയ്ക്കുന്നതോ അടുത്ത വീഡിയോയിൽ കാണാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'print-grc',
    module: MODULE,
    category: 'guest-registration-card',
    order: 2,
    title: 'How to Print or Send the GRC',
    titleMl: 'GRC പ്രിന്റ് ചെയ്യുന്നതോ അയയ്ക്കുന്നതോ ആയ വിധം',
    description: 'Open a guest’s registration card from their reservation, print it, or send it to the guest on WhatsApp.',
    descriptionMl: 'അതിഥിയുടെ റിസർവേഷനിൽ നിന്ന് രജിസ്ട്രേഷൻ കാർഡ് തുറന്ന് പ്രിന്റ് ചെയ്യുക, അല്ലെങ്കിൽ WhatsApp-ൽ അതിഥിക്ക് അയയ്ക്കുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to print the Guest Registration Card, or send it on WhatsApp.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഗസ്റ്റ് രജിസ്ട്രേഷൻ കാർഡ് എങ്ങനെ പ്രിന്റ് ചെയ്യാം, അല്ലെങ്കിൽ WhatsApp-ൽ അയയ്ക്കാം എന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'The card opens by itself after check-in. To open it later, open Check-in from the side menu, and click the guest’s GRC number.',
        ml: 'ചെക്ക്-ഇന്നിനു ശേഷം കാർഡ് സ്വയം തുറക്കും. പിന്നീട് തുറക്കാൻ സൈഡ് മെനുവിൽ നിന്ന് Check-in തുറന്ന് അതിഥിയുടെ GRC നമ്പറിൽ ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await openCheckedIn(d);
          await d.click(inHouseRow(d.page, 'Meera Krishnan').getByRole('link').first());
          await d.page.getByRole('heading', { name: /^GRC / , level: 1 }).waitFor();
        },
      },
      {
        en: 'Click Registration cards.',
        ml: 'Registration cards ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('link', { name: 'Registration cards' }));
          await d.page.getByRole('heading', { name: /^Guest Registration Card/, level: 1 }).waitFor();
          await d.keepThumbnail();
        },
      },
      {
        en: 'Print prints only the card, with the signature lines, for the guest to sign at the desk.',
        ml: 'Print ഒപ്പിനുള്ള വരികൾ സഹിതം കാർഡ് മാത്രം പ്രിന്റ് ചെയ്യുന്നു, അതിഥിക്ക് ഡെസ്കിൽ ഒപ്പിടാൻ.',
        run: (d) => d.point(main(d.page).getByRole('button', { name: 'Print', exact: true }), 'Print', 2600),
      },
      {
        en: 'Send on WhatsApp prepares a message with the stay details and the bill so far. Check the guest’s number.',
        ml: 'Send on WhatsApp താമസ വിവരങ്ങളും ഇതുവരെയുള്ള ബില്ലും ചേർത്ത് ഒരു സന്ദേശം തയ്യാറാക്കുന്നു. അതിഥിയുടെ നമ്പർ പരിശോധിക്കുക.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Send on WhatsApp' }));
          await dialog(d.page, /^Send to .* on WhatsApp/).waitFor();
          await d.wait(2400);
        },
      },
      {
        en: 'Open WhatsApp opens the chat with the message ready. You press send in WhatsApp yourself; CloudMyHotel does not send anything on its own.',
        ml: 'Open WhatsApp സന്ദേശം തയ്യാറാക്കി ചാറ്റ് തുറക്കുന്നു. WhatsApp-ൽ send അമർത്തുന്നത് നിങ്ങൾ തന്നെയാണ്; CloudMyHotel സ്വയം ഒന്നും അയയ്ക്കുന്നില്ല.',
        run: async (d) => {
          await d.point(dialog(d.page, /^Send to .* on WhatsApp/).getByRole('button', { name: 'Open WhatsApp' }), 'Open WhatsApp', 2400);
          await d.page.keyboard.press('Escape');
        },
      },
      { en: 'You can now print or send the GRC. Thank you for watching.', ml: 'ഇനി GRC പ്രിന്റ് ചെയ്യുകയോ അയയ്ക്കുകയോ ചെയ്യാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'shift-room',
    module: MODULE,
    category: 'check-in-process',
    order: 6,
    title: 'How to Move a Guest to Another Room',
    titleMl: 'അതിഥിയെ മറ്റൊരു റൂമിലേക്ക് മാറ്റുന്ന വിധം',
    description: 'Shift an in-house guest to a free room, with a reason; the stay and bill move with them.',
    descriptionMl: 'താമസിക്കുന്ന അതിഥിയെ കാരണം സഹിതം ഒഴിവുള്ള റൂമിലേക്ക് മാറ്റുക; താമസവും ബില്ലും കൂടെ മാറും.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to move a guest who is staying with you to another room.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. നിങ്ങളുടെ ഹോട്ടലിൽ താമസിക്കുന്ന അതിഥിയെ മറ്റൊരു റൂമിലേക്ക് എങ്ങനെ മാറ്റാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Check-in from the side menu. It lists the guests who are checked in now. Open the actions button at the end of the guest’s row.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Check-in തുറക്കുക. ഇപ്പോൾ ചെക്ക്-ഇൻ ആയ അതിഥികളെ ഇവിടെ കാണാം. അതിഥിയുടെ വരിയുടെ അവസാനമുള്ള ആക്ഷൻസ് ബട്ടൺ തുറക്കുക.',
        run: async (d) => {
          await openCheckedIn(d);
          await d.click(inHouseRow(d.page, 'Meera Krishnan').getByRole('button', { name: /^Actions for/ }));
        },
      },
      {
        en: 'Choose Shift room.',
        ml: 'Shift room തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          await d.click(d.page.getByRole('menu', { name: /^Actions for/ }).getByRole('menuitem', { name: /^Shift room/ }));
          await dialog(d.page, /^Shift room/).waitFor();
          await d.keepThumbnail();
        },
      },
      {
        en: 'Move to room lists only the rooms that are free for the rest of the stay. Choose the new room.',
        ml: 'Move to room-ൽ ബാക്കി താമസ കാലയളവിൽ ഒഴിവുള്ള റൂമുകൾ മാത്രം കാണാം. പുതിയ റൂം തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          const form = dialog(d.page, /^Shift room/);
          const select = field(form, 'Move to room');
          await d.moveTo(select);
          const option = await select.locator('option').filter({ hasText: /^\s*202 / }).first().textContent();
          await d.choose(select, option!.trim());
        },
      },
      { en: 'Add a reason if you like, for example the air conditioning needs repair.', ml: 'വേണമെങ്കിൽ ഒരു കാരണം ചേർക്കുക, ഉദാഹരണത്തിന് AC റിപ്പയർ ചെയ്യണം.', run: (d) => d.type(field(dialog(d.page, /^Shift room/), 'Reason'), 'AC not cooling, guest asked to move') },
      {
        en: 'Click Shift room. The guest, the stay, and the bill move to the new room. The old room is marked for cleaning.',
        ml: 'Shift room ക്ലിക്ക് ചെയ്യുക. അതിഥിയും താമസവും ബില്ലും പുതിയ റൂമിലേക്ക് മാറുന്നു. പഴയ റൂം വൃത്തിയാക്കാനായി അടയാളപ്പെടുത്തുന്നു.',
        run: async (d) => {
          const form = dialog(d.page, /^Shift room/);
          await d.click(form.getByRole('button', { name: 'Shift room' }));
          await form.waitFor({ state: 'hidden', timeout: 20_000 });
          await d.wait(1500);
        },
      },
      { en: 'You can also shift a room from the room card on the Dashboard. Thank you for watching.', ml: 'ഡാഷ്‌ബോർഡിലെ റൂം കാർഡിൽ നിന്നും റൂം മാറ്റാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
];
