// Module H. Billing and Payments (owner request 2026-12-08: "create balance steps videos"), scripted from the real screens
// (busy demo hotel): the final bill (lines, payments, balance, print, WhatsApp), recording later payments by any method,
// outstanding balances on the Check-out list, credit notes, the group discount (percentage or fixed) at a group
// check-in, billing with or without GST, refunds of an unused advance, and Payouts. Bills are made off camera where a
// video needs one (kit/api.ts checkOutRoom). English narration only (no Malayalam voice yet).
import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { callApi, checkOutRoom } from '../kit/api';
import type { Director } from '../kit/director';
import { sampleIdCard } from '../kit/sample-files';
import type { TutorialScript } from '../kit/types';

const MODULE = 'H. Billing and Payments';
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const main = (page: Page) => page.getByRole('main');
const dialog = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name });
const field = (scope: Locator, label: string) => scope.getByLabel(new RegExp(`^${label}`));
const bill = (page: Page) => main(page).getByRole('article').first();

// Arjun Pillai (room 101) checked out off camera: paid in full, or with part of the bill still due.
const paidBill = (api: APIRequestContext) => checkOutRoom(api, '101').then(() => undefined);
const partBill = (api: APIRequestContext) => checkOutRoom(api, '101', { pay: '2000' }).then(() => undefined);

// Opens Check-out (guests who have checked out), then the bill of the first row.
async function openBill(d: Director): Promise<void> {
  await d.click(nav(d.page).getByRole('link', { name: 'Check-out', exact: true }));
  await d.page.getByRole('heading', { name: 'Check-out', level: 1 }).waitFor();
  await d.click(main(d.page).getByRole('link', { name: /^View bill/ }).first());
  await bill(d.page).waitFor();
}

// Record payment on the open bill: the amount (the balance when omitted), the method, and a reference.
async function recordPayment(d: Director, method: string, reference?: string, amount?: string): Promise<void> {
  await d.click(main(d.page).getByRole('button', { name: 'Record payment' }));
  const form = dialog(d.page, /^Record payment on bill/);
  await form.waitFor();
  if (amount) await d.type(field(form, 'Amount'), amount);
  else await d.point(field(form, 'Amount'), 'Balance due', 1500);
  await d.choose(field(form, 'Method'), method);
  if (reference) await d.type(field(form, 'Reference'), reference);
}

// Saves the open Record payment popup.
async function savePayment(d: Director): Promise<void> {
  const form = dialog(d.page, /^Record payment on bill/);
  await d.click(form.getByRole('button', { name: 'Record payment' }));
  await form.waitFor({ state: 'hidden', timeout: 20_000 });
  await d.wait(1000);
}

// Starts a group walk-in check-in of rooms 104 and 202 with a new group leader (for the discount videos).
async function groupCheckIn(d: Director): Promise<void> {
  await d.click(nav(d.page).getByRole('link', { name: 'Check-in', exact: true }));
  await d.page.getByRole('heading', { name: 'Check-in', level: 1 }).waitFor();
  await d.click(main(d.page).getByRole('link', { name: 'New check-in' }));
  await d.page.getByRole('heading', { name: 'Walk-in check-in', level: 1 }).waitFor();
  await d.click(main(d.page).getByRole('radio', { name: 'Group' }));
  const rooms = main(d.page).getByRole('list', { name: 'Rooms' });
  await d.click(rooms.getByRole('checkbox', { name: 'Room 104' }));
  await d.click(rooms.getByRole('checkbox', { name: 'Room 202' }));
  const guest = main(d.page).getByRole('region', { name: /Guest and ID|Group leader/ });
  await d.click(guest.getByRole('button', { name: 'New guest' }));
  const form = dialog(d.page, 'Add guest');
  await form.waitFor();
  await field(form, 'Full name').fill('Sanjay Varma');
  await form.getByRole('textbox', { name: /^Mobile number/ }).fill('98461 73520');
  await field(form, 'ID type').selectOption({ label: 'Aadhaar' });
  await field(form, 'ID files').setInputFiles(await sampleIdCard(d.page, 'Sanjay Varma'));
  await d.click(form.getByRole('button', { name: 'Add guest' }));
  await form.waitFor({ state: 'hidden', timeout: 20_000 });
}

export const billing: TutorialScript[] = [
  {
    id: 'view-bill',
    module: MODULE,
    category: 'billing-and-payments',
    order: 1,
    title: 'How to Open and Read a Guest Bill',
    titleMl: 'അതിഥിയുടെ ബിൽ തുറന്ന് വായിക്കുന്ന വിധം',
    description: 'Find a bill from the Check-out list or the guest’s page, and read its lines, tax, payments, and balance.',
    descriptionMl: 'Check-out ലിസ്റ്റിൽ നിന്നോ അതിഥിയുടെ പേജിൽ നിന്നോ ബിൽ കണ്ടെത്തി അതിലെ വരികൾ, ടാക്സ്, പേയ്‌മെന്റുകൾ, ബാക്കി എന്നിവ നോക്കുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    prepare: paidBill,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to open a guest’s bill and read it.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു അതിഥിയുടെ ബിൽ എങ്ങനെ തുറന്ന് വായിക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'A bill is made when a room checks out. Open Check-out from the side menu. Each row has the bill number, the total, and the balance.',
        ml: 'റൂം ചെക്ക്-ഔട്ട് ചെയ്യുമ്പോഴാണ് ബിൽ ഉണ്ടാകുന്നത്. സൈഡ് മെനുവിൽ നിന്ന് Check-out തുറക്കുക. ഓരോ വരിയിലും ബിൽ നമ്പർ, ആകെ തുക, ബാക്കി എന്നിവയുണ്ട്.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Check-out', exact: true }));
          await d.page.getByRole('heading', { name: 'Check-out', level: 1 }).waitFor();
          await d.point(main(d.page).getByRole('table', { name: 'Checked-out guests' }), undefined, 2600);
        },
      },
      {
        en: 'Click the bill number to open the bill.',
        ml: 'ബിൽ തുറക്കാൻ ബിൽ നമ്പറിൽ ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('link', { name: /^View bill/ }).first());
          await bill(d.page).waitFor();
          await d.keepThumbnail();
        },
      },
      { en: 'At the top are your hotel’s details, the bill number and date, the guest, and the room.', ml: 'മുകളിൽ നിങ്ങളുടെ ഹോട്ടലിന്റെ വിവരങ്ങൾ, ബിൽ നമ്പറും തീയതിയും, അതിഥി, റൂം എന്നിവയുണ്ട്.', run: (d) => d.point(bill(d.page), undefined, 2600) },
      { en: 'The lines show each charge: the room nights, extra beds, food, and other charges, with the tax.', ml: 'വരികളിൽ ഓരോ ചാർജും കാണാം: റൂമിലെ രാത്രികൾ, എക്സ്ട്രാ ബെഡ്, ഭക്ഷണം, മറ്റ് ചാർജുകൾ, ടാക്സ് സഹിതം.', run: (d) => d.point(main(d.page).getByRole('table', { name: 'Bill lines' }), 'Bill lines', 3000) },
      {
        en: 'Payments applied lists every payment, with the method and time. The status shows Paid, or the balance still due.',
        ml: 'Payments applied-ൽ ഓരോ പേയ്‌മെന്റും രീതിയും സമയവും സഹിതം കാണാം. സ്റ്റാറ്റസ് Paid എന്നോ ഇനിയും അടയ്ക്കാനുള്ള ബാക്കിയോ കാണിക്കും.',
        run: async (d) => {
          await d.point(bill(d.page).getByText('Payments applied'), undefined, 2400);
        },
      },
      { en: 'A guest’s bills are also listed on their page, under Bills, in Guests. Thank you for watching.', ml: 'ഒരു അതിഥിയുടെ ബില്ലുകൾ Guests-ലെ അവരുടെ പേജിൽ Bills-ലും കാണാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'cash-payment',
    module: MODULE,
    category: 'billing-and-payments',
    order: 2,
    title: 'How to Record a Cash Payment',
    titleMl: 'ക്യാഷ് പേയ്‌മെന്റ് രേഖപ്പെടുത്തുന്ന വിധം',
    description: 'Record cash received for a bill with a balance due, with Record payment on the bill.',
    descriptionMl: 'ബാക്കിയുള്ള ഒരു ബില്ലിന് ലഭിച്ച ക്യാഷ്, ബില്ലിലെ Record payment വഴി രേഖപ്പെടുത്തുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    prepare: partBill,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to record a cash payment on a bill.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു ബില്ലിൽ ക്യാഷ് പേയ്‌മെന്റ് എങ്ങനെ രേഖപ്പെടുത്താമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Payments at check-in and check-out are entered on those pages. For money received later, open Check-out, and click the bill number.',
        ml: 'ചെക്ക്-ഇൻ, ചെക്ക്-ഔട്ട് സമയത്തെ പേയ്‌മെന്റുകൾ ആ പേജുകളിൽ തന്നെ നൽകുന്നു. പിന്നീട് ലഭിക്കുന്ന പണത്തിന് Check-out തുറന്ന് ബിൽ നമ്പറിൽ ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await openBill(d);
          await d.keepThumbnail();
        },
      },
      { en: 'This bill still has a balance due. Click Record payment.', ml: 'ഈ ബില്ലിൽ ഇനിയും അടയ്ക്കാൻ ബാക്കിയുണ്ട്. Record payment ക്ലിക്ക് ചെയ്യുക.', run: (d) => recordPayment(d, 'Cash') },
      { en: 'The amount is the balance due; change it if the guest pays less. The method is Cash. Click Record payment.', ml: 'തുക അടയ്ക്കാനുള്ള ബാക്കിയാണ്; അതിഥി കുറച്ചാണ് അടയ്ക്കുന്നതെങ്കിൽ അത് മാറ്റുക. രീതി Cash. Record payment ക്ലിക്ക് ചെയ്യുക.', run: (d) => savePayment(d) },
      {
        en: 'The payment is added under Payments applied, with who recorded it, and the bill is now paid.',
        ml: 'ആര് രേഖപ്പെടുത്തി എന്നതു സഹിതം പേയ്‌മെന്റ് Payments applied-ൽ ചേർക്കുന്നു, ബിൽ ഇപ്പോൾ അടച്ചുതീർന്നു.',
        run: (d) => d.point(bill(d.page).getByText('Payments applied'), undefined, 2800),
      },
      { en: 'You can now record cash payments. Thank you for watching.', ml: 'ഇനി ക്യാഷ് പേയ്‌മെന്റുകൾ രേഖപ്പെടുത്താം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'other-payment-methods',
    module: MODULE,
    category: 'billing-and-payments',
    order: 3,
    title: 'How to Record UPI, Card, and Other Payments',
    titleMl: 'UPI, കാർഡ്, മറ്റ് പേയ്‌മെന്റുകൾ രേഖപ്പെടുത്തുന്ന വിധം',
    description: 'Record a UPI, card, or bank transfer payment with its reference; split a payment over several methods.',
    descriptionMl: 'UPI, കാർഡ്, ബാങ്ക് ട്രാൻസ്ഫർ പേയ്‌മെന്റ് റഫറൻസ് സഹിതം രേഖപ്പെടുത്തുക; ഒരു പേയ്‌മെന്റ് പല രീതികളായി വിഭജിക്കുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    prepare: partBill,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to record UPI, card, and bank payments.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. UPI, കാർഡ്, ബാങ്ക് പേയ്‌മെന്റുകൾ എങ്ങനെ രേഖപ്പെടുത്താമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open the bill from Check-out, and click Record payment.', ml: 'Check-out-ൽ നിന്ന് ബിൽ തുറന്ന് Record payment ക്ലിക്ക് ചെയ്യുക.', run: (d) => openBill(d) },
      {
        en: 'Choose the method: Card, Bank transfer, UPI, or Other. Here, the guest paid by UPI.',
        ml: 'രീതി തിരഞ്ഞെടുക്കുക: Card, Bank transfer, UPI, അല്ലെങ്കിൽ Other. ഇവിടെ അതിഥി UPI വഴി അടച്ചു.',
        run: async (d) => {
          await recordPayment(d, 'UPI', 'UPI 7731 0045 9921');
          await d.keepThumbnail();
        },
      },
      {
        en: 'Type the reference: the UPI transaction number, the card slip number, or the bank reference. It helps when you match your accounts.',
        ml: 'റഫറൻസ് ടൈപ്പ് ചെയ്യുക: UPI ട്രാൻസാക്ഷൻ നമ്പർ, കാർഡ് സ്ലിപ്പ് നമ്പർ, അല്ലെങ്കിൽ ബാങ്ക് റഫറൻസ്. കണക്കുകൾ ഒത്തുനോക്കുമ്പോൾ ഇത് സഹായിക്കും.',
        run: (d) => d.point(field(dialog(d.page, /^Record payment on bill/), 'Reference'), 'Reference', 2400),
      },
      { en: 'Click Record payment. CloudMyHotel records the payment as you enter it; it does not charge cards or check UPI.', ml: 'Record payment ക്ലിക്ക് ചെയ്യുക. നിങ്ങൾ നൽകുന്നതുപോലെ CloudMyHotel പേയ്‌മെന്റ് രേഖപ്പെടുത്തുന്നു; കാർഡ് ചാർജ് ചെയ്യുകയോ UPI പരിശോധിക്കുകയോ ചെയ്യുന്നില്ല.', run: (d) => savePayment(d) },
      {
        en: 'At check-in and check-out, Add another payment splits a payment over several methods, for example part cash and part card.',
        ml: 'ചെക്ക്-ഇൻ, ചെക്ക്-ഔട്ട് സമയത്ത് Add another payment ഒരു പേയ്‌മെന്റിനെ പല രീതികളായി വിഭജിക്കുന്നു, ഉദാഹരണത്തിന് കുറച്ച് ക്യാഷും കുറച്ച് കാർഡും.',
        run: (d) => d.point(bill(d.page).getByText('Payments applied'), undefined, 2400),
      },
      { en: 'You can now record payments by any method. Thank you for watching.', ml: 'ഇനി ഏത് രീതിയിലുള്ള പേയ്‌മെന്റും രേഖപ്പെടുത്താം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'outstanding-balance',
    module: MODULE,
    category: 'billing-and-payments',
    order: 4,
    title: 'How to Find and Settle an Outstanding Balance',
    titleMl: 'അടയ്ക്കാനുള്ള ബാക്കി കണ്ടെത്തി തീർക്കുന്ന വിധം',
    description: 'Find checked-out guests who still owe money, open the bill, and record the payment that settles it.',
    descriptionMl: 'ഇനിയും പണം നൽകാനുള്ള ചെക്ക്-ഔട്ട് ചെയ്ത അതിഥികളെ കണ്ടെത്തി, ബിൽ തുറന്ന്, അത് തീർക്കുന്ന പേയ്‌മെന്റ് രേഖപ്പെടുത്തുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    prepare: partBill,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to find and settle a bill that is not fully paid.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. മുഴുവനായി അടയ്ക്കാത്ത ഒരു ബിൽ എങ്ങനെ കണ്ടെത്തി തീർക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Check-out from the side menu. The Balance column shows what each checked-out guest still owes.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Check-out തുറക്കുക. ചെക്ക്-ഔട്ട് ചെയ്ത ഓരോ അതിഥിയും ഇനി എത്ര നൽകാനുണ്ടെന്ന് Balance കോളം കാണിക്കുന്നു.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Check-out', exact: true }));
          await d.page.getByRole('heading', { name: 'Check-out', level: 1 }).waitFor();
          await d.keepThumbnail();
          await d.point(main(d.page).getByRole('columnheader', { name: 'Balance' }), 'Balance', 2400);
        },
      },
      {
        en: 'For guests still in house, the Check-in list shows what is paid and the balance, so you can collect before they leave.',
        ml: 'ഇപ്പോഴും താമസിക്കുന്ന അതിഥികൾക്ക്, അടച്ചതും ബാക്കിയും Check-in ലിസ്റ്റിൽ കാണാം, അതിനാൽ അവർ പോകുന്നതിന് മുമ്പ് വാങ്ങാം.',
        run: (d) => d.wait(2000),
      },
      {
        en: 'Click the bill number. The bill shows Balance due.',
        ml: 'ബിൽ നമ്പറിൽ ക്ലിക്ക് ചെയ്യുക. ബില്ലിൽ Balance due കാണാം.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('link', { name: /^View bill/ }).first());
          await bill(d.page).waitFor();
          await d.point(bill(d.page).getByText('Balance due').first(), 'Balance due', 2200);
        },
      },
      { en: 'When the guest or the company pays, click Record payment. The balance is already filled in. Choose the method.', ml: 'അതിഥിയോ കമ്പനിയോ പണം നൽകുമ്പോൾ Record payment ക്ലിക്ക് ചെയ്യുക. ബാക്കി തുക നേരത്തെ തന്നെ പൂരിപ്പിച്ചിട്ടുണ്ട്. രീതി തിരഞ്ഞെടുക്കുക.', run: (d) => recordPayment(d, 'Bank transfer', 'NEFT 220913') },
      { en: 'Click Record payment. The balance is now zero, and the bill shows Paid.', ml: 'Record payment ക്ലിക്ക് ചെയ്യുക. ബാക്കി ഇപ്പോൾ പൂജ്യമാണ്, ബില്ലിൽ Paid എന്ന് കാണിക്കുന്നു.', run: (d) => savePayment(d) },
      { en: 'You can now settle outstanding balances. Thank you for watching.', ml: 'ഇനി അടയ്ക്കാനുള്ള ബാക്കികൾ തീർക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'payment-history',
    module: MODULE,
    category: 'billing-and-payments',
    order: 5,
    title: 'How to View a Bill’s Payment History',
    titleMl: 'ഒരു ബില്ലിന്റെ പേയ്‌മെന്റ് ചരിത്രം കാണുന്ന വിധം',
    description: 'See every payment on a bill and on the reservation, and reverse a payment recorded by mistake.',
    descriptionMl: 'ബില്ലിലെയും റിസർവേഷനിലെയും എല്ലാ പേയ്‌മെന്റുകളും കാണുക, തെറ്റായി രേഖപ്പെടുത്തിയ പേയ്‌മെന്റ് റദ്ദാക്കുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    prepare: async (api) => {
      await checkOutRoom(api, '101', { pay: '2000' });
    },
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to see all the payments of a bill.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു ബില്ലിന്റെ എല്ലാ പേയ്‌മെന്റുകളും എങ്ങനെ കാണാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open the bill from Check-out. Payments applied lists every payment: the method, the time, the reference, and who recorded it.',
        ml: 'Check-out-ൽ നിന്ന് ബിൽ തുറക്കുക. Payments applied-ൽ എല്ലാ പേയ്‌മെന്റുകളും കാണാം: രീതി, സമയം, റഫറൻസ്, ആര് രേഖപ്പെടുത്തി എന്നത്.',
        run: async (d) => {
          await openBill(d);
          await d.keepThumbnail();
          await d.point(bill(d.page).getByText('Payments applied'), undefined, 2800);
        },
      },
      {
        en: 'An Admin or Manager can reverse a payment entered by mistake, with the reverse button next to it, and a reason. The payment stays listed, marked reversed.',
        ml: 'തെറ്റായി നൽകിയ പേയ്‌മെന്റ് അതിനടുത്തുള്ള reverse ബട്ടൺ വഴി കാരണം സഹിതം അഡ്മിനോ മാനേജർക്കോ റദ്ദാക്കാം. പേയ്‌മെന്റ് reversed എന്ന അടയാളത്തോടെ ലിസ്റ്റിൽ തുടരും.',
        run: (d) => d.point(main(d.page).getByRole('button', { name: /^Reverse payment/ }).first(), 'Reverse', 3000),
      },
      {
        en: 'The reservation’s page has the full history too: under Payments, every advance and payment, and under History, every change.',
        ml: 'റിസർവേഷന്റെ പേജിലും മുഴുവൻ ചരിത്രമുണ്ട്: Payments-ൽ എല്ലാ അഡ്വാൻസും പേയ്‌മെന്റും, History-യിൽ എല്ലാ മാറ്റങ്ങളും.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Check-out', exact: true }));
          await d.page.getByRole('heading', { name: 'Check-out', level: 1 }).waitFor();
          await d.click(main(d.page).getByRole('table', { name: 'Checked-out guests' }).getByRole('link').first());
          await main(d.page).getByRole('region', { name: 'Payments' }).waitFor();
          await d.point(main(d.page).getByRole('region', { name: 'Payments' }), 'Payments', 2400);
        },
      },
      { en: 'You can now trace every payment. Thank you for watching.', ml: 'ഇനി ഓരോ പേയ്‌മെന്റും കണ്ടെത്താം. കണ്ടതിന് നന്ദി.', run: (d) => d.point(main(d.page).getByRole('region', { name: 'History' }), 'History', 1800) },
    ],
  },
  {
    id: 'fixed-discount',
    module: MODULE,
    category: 'discounts-and-additional-charges',
    order: 2,
    title: 'How to Apply a Fixed Amount Discount',
    titleMl: 'നിശ്ചിത തുക ഡിസ്‌കൗണ്ട് നൽകുന്ന വിധം',
    description: 'Give a group a fixed amount off at check-in, or reduce a finished bill with a credit note.',
    descriptionMl: 'ചെക്ക്-ഇൻ സമയത്ത് ഒരു ഗ്രൂപ്പിന് നിശ്ചിത തുക കുറച്ചുനൽകുക, അല്ലെങ്കിൽ തയ്യാറായ ബിൽ ക്രെഡിറ്റ് നോട്ട് വഴി കുറയ്ക്കുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    prepare: paidBill,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to take a fixed amount off a bill.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു ബില്ലിൽ നിന്ന് നിശ്ചിത തുക എങ്ങനെ കുറയ്ക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'For a group, the discount is given at check-in. Open Check-in, click New check-in, and choose Group. Tick the rooms, and add the group leader.',
        ml: 'ഗ്രൂപ്പിന് ഡിസ്‌കൗണ്ട് നൽകുന്നത് ചെക്ക്-ഇൻ സമയത്താണ്. Check-in തുറന്ന്, New check-in ക്ലിക്ക് ചെയ്ത്, Group തിരഞ്ഞെടുക്കുക. റൂമുകൾ ടിക്ക് ചെയ്ത് ഗ്രൂപ്പ് ലീഡറെ ചേർക്കുക.',
        run: (d) => groupCheckIn(d),
      },
      {
        en: 'Under Group discount, choose Fixed amount. Enter the amount off for the whole group, and the reason.',
        ml: 'Group discount-ൽ Fixed amount തിരഞ്ഞെടുക്കുക. മുഴുവൻ ഗ്രൂപ്പിനും കുറയ്ക്കുന്ന തുകയും കാരണവും നൽകുക.',
        run: async (d) => {
          const group = main(d.page).getByRole('group', { name: 'Group discount' });
          await d.choose(field(group, 'Group discount'), 'Fixed amount (INR)');
          await d.type(field(group, 'Discount'), '1000');
          await d.type(field(group, 'Reason for the discount'), 'Corporate group rate');
          await d.keepThumbnail();
        },
      },
      { en: 'The estimate shows the group discount taken off before tax. Finish the check-in as usual.', ml: 'ടാക്സിന് മുമ്പ് ഗ്രൂപ്പ് ഡിസ്‌കൗണ്ട് കുറച്ചതായി ഏകദേശ ബില്ലിൽ കാണാം. സാധാരണ പോലെ ചെക്ക്-ഇൻ പൂർത്തിയാക്കുക.', run: (d) => d.point(main(d.page).getByRole('complementary', { name: 'Estimate' }), 'Estimate', 2600) },
      {
        en: 'For a bill that is already made, an Admin or Manager can issue a credit note. Open the bill from Check-out, and click Credit note.',
        ml: 'നേരത്തെ തയ്യാറായ ബില്ലിന് അഡ്മിനോ മാനേജർക്കോ ക്രെഡിറ്റ് നോട്ട് നൽകാം. Check-out-ൽ നിന്ന് ബിൽ തുറന്ന് Credit note ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await openBill(d);
          await d.click(main(d.page).getByRole('button', { name: 'Credit note' }));
          await dialog(d.page, /^Credit note on bill/).waitFor();
        },
      },
      {
        en: 'Enter the amount, including tax, and the reason. Click Issue credit note. It is listed on the bill, and the guest can be refunded.',
        ml: 'ടാക്സ് ഉൾപ്പെടെയുള്ള തുകയും കാരണവും നൽകുക. Issue credit note ക്ലിക്ക് ചെയ്യുക. അത് ബില്ലിൽ കാണാം, അതിഥിക്ക് പണം തിരികെ നൽകാം.',
        run: async (d) => {
          const form = dialog(d.page, /^Credit note on bill/);
          await d.type(field(form, 'Amount including tax'), '500');
          await d.type(field(form, 'Reason'), 'Hot water problem, goodwill discount');
          await d.click(form.getByRole('button', { name: 'Issue credit note' }));
          await form.waitFor({ state: 'hidden', timeout: 20_000 });
          await d.point(bill(d.page).getByRole('heading', { name: 'Credit notes' }), undefined, 2200);
        },
      },
      { en: 'You can now give fixed amount discounts. Thank you for watching.', ml: 'ഇനി നിശ്ചിത തുക ഡിസ്‌കൗണ്ടുകൾ നൽകാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'percentage-discount',
    module: MODULE,
    category: 'discounts-and-additional-charges',
    order: 3,
    title: 'How to Apply a Percentage Discount',
    titleMl: 'ശതമാന ഡിസ്‌കൗണ്ട് നൽകുന്ന വിധം',
    description: 'Give a group a percentage off the room charges at a group check-in, with a reason.',
    descriptionMl: 'ഗ്രൂപ്പ് ചെക്ക്-ഇൻ സമയത്ത് കാരണം സഹിതം റൂം ചാർജിൽ ഒരു ശതമാനം കുറച്ചുനൽകുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to give a percentage discount.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ശതമാന ഡിസ്‌കൗണ്ട് എങ്ങനെ നൽകാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Check-in, click New check-in, and choose Group. Tick the rooms of the group, and add the group leader.',
        ml: 'Check-in തുറന്ന്, New check-in ക്ലിക്ക് ചെയ്ത്, Group തിരഞ്ഞെടുക്കുക. ഗ്രൂപ്പിന്റെ റൂമുകൾ ടിക്ക് ചെയ്ത് ഗ്രൂപ്പ് ലീഡറെ ചേർക്കുക.',
        run: (d) => groupCheckIn(d),
      },
      {
        en: 'Under Group discount, choose Percentage. Enter the percent, for example ten, and the reason. The reason is saved with the bill.',
        ml: 'Group discount-ൽ Percentage തിരഞ്ഞെടുക്കുക. ശതമാനം നൽകുക, ഉദാഹരണത്തിന് പത്ത്, കാരണവും. കാരണം ബില്ലിനൊപ്പം സേവ് ആകും.',
        run: async (d) => {
          const group = main(d.page).getByRole('group', { name: 'Group discount' });
          await d.choose(field(group, 'Group discount'), 'Percentage (%)');
          await d.type(field(group, 'Discount'), '10');
          await d.type(field(group, 'Reason for the discount'), 'Wedding party, ten rooms over the season');
          await d.keepThumbnail();
        },
      },
      { en: 'The estimate shows the discount on the room charges, before tax.', ml: 'ടാക്സിന് മുമ്പ് റൂം ചാർജിലെ ഡിസ്‌കൗണ്ട് ഏകദേശ ബില്ലിൽ കാണാം.', run: (d) => d.point(main(d.page).getByRole('complementary', { name: 'Estimate' }), 'Estimate', 2800) },
      {
        en: 'For a single guest, a lower price is given as the Given rate when booking or checking in, with a reason. Spin wheel reward codes also give a percentage off at check-out.',
        ml: 'ഒരു അതിഥിക്ക് മാത്രമാണെങ്കിൽ, ബുക്ക് ചെയ്യുമ്പോഴോ ചെക്ക്-ഇൻ ചെയ്യുമ്പോഴോ കാരണം സഹിതം Given rate ആയി കുറഞ്ഞ വില നൽകുക. Spin wheel റിവാർഡ് കോഡുകളും ചെക്ക്-ഔട്ട് സമയത്ത് ശതമാന ഡിസ്‌കൗണ്ട് നൽകുന്നു.',
        run: (d) => d.wait(2400),
      },
      { en: 'You can now give percentage discounts. Thank you for watching.', ml: 'ഇനി ശതമാന ഡിസ്‌കൗണ്ടുകൾ നൽകാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'gst-and-non-gst',
    module: MODULE,
    category: 'billing-and-payments',
    order: 6,
    title: 'How to Bill With or Without GST',
    titleMl: 'GST സഹിതമോ GST ഇല്ലാതെയോ ബിൽ ചെയ്യുന്ന വിധം',
    description: 'Choose With GST or Without GST at check-in or check-out; Without GST needs an Admin or Manager and a reason.',
    descriptionMl: 'ചെക്ക്-ഇൻ അല്ലെങ്കിൽ ചെക്ക്-ഔട്ട് സമയത്ത് With GST അല്ലെങ്കിൽ Without GST തിരഞ്ഞെടുക്കുക; Without GST-ന് അഡ്മിനോ മാനേജറും ഒരു കാരണവും വേണം.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to bill a room with or without GST.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു റൂം GST സഹിതമോ GST ഇല്ലാതെയോ എങ്ങനെ ബിൽ ചെയ്യാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Every bill is With GST by default, at your hotel’s tax rate. Open Check-in, and click Check out on a guest’s row.',
        ml: 'സാധാരണയായി എല്ലാ ബില്ലും നിങ്ങളുടെ ഹോട്ടലിന്റെ ടാക്സ് നിരക്കിൽ With GST ആണ്. Check-in തുറന്ന് ഒരു അതിഥിയുടെ വരിയിലെ Check out ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Check-in', exact: true }));
          await d.page.getByRole('heading', { name: 'Check-in', level: 1 }).waitFor();
          await d.click(main(d.page).getByRole('link', { name: 'Check out room 101' }));
          await main(d.page).getByRole('complementary', { name: 'Totals' }).waitFor();
        },
      },
      {
        en: 'Under the bill, the GST choice shows With GST. An Admin or Manager can choose Without GST, for example for a guest who is exempt.',
        ml: 'ബില്ലിന് താഴെ GST തിരഞ്ഞെടുപ്പ് With GST എന്ന് കാണിക്കുന്നു. അഡ്മിനോ മാനേജർക്കോ Without GST തിരഞ്ഞെടുക്കാം, ഉദാഹരണത്തിന് ഒഴിവുള്ള ഒരു അതിഥിക്ക്.',
        run: async (d) => {
          const gst = main(d.page).getByRole('radiogroup', { name: 'GST' });
          await d.point(gst, 'GST', 1600);
          await d.click(gst.getByRole('radio', { name: 'Without GST' }));
          await d.keepThumbnail();
        },
      },
      {
        en: 'A reason is required, and is printed on the bill. Type it.',
        ml: 'കാരണം നിർബന്ധമാണ്, അത് ബില്ലിൽ പ്രിന്റ് ചെയ്യും. അത് ടൈപ്പ് ചെയ്യുക.',
        run: (d) => d.type(field(main(d.page), 'Reason for billing without GST'), 'Diplomatic guest, exempt from GST'),
      },
      { en: 'The Totals now show Without GST, and no tax is added.', ml: 'Totals ഇപ്പോൾ Without GST എന്ന് കാണിക്കുന്നു, ടാക്സ് ചേർക്കുന്നില്ല.', run: (d) => d.point(main(d.page).getByRole('complementary', { name: 'Totals' }), 'Totals', 2600) },
      {
        en: 'The same choice is at check-in, under Stay details and billing. Anyone can switch back to With GST. The tax rate itself is set in Business Settings.',
        ml: 'ചെക്ക്-ഇൻ സമയത്തും Stay details and billing-ൽ ഇതേ തിരഞ്ഞെടുപ്പുണ്ട്. ആർക്കും വീണ്ടും With GST-ലേക്ക് മാറ്റാം. ടാക്സ് നിരക്ക് Business Settings-ലാണ് നൽകുന്നത്.',
        run: (d) => d.wait(2400),
      },
      { en: 'You can now bill with or without GST. Thank you for watching.', ml: 'ഇനി GST സഹിതമോ GST ഇല്ലാതെയോ ബിൽ ചെയ്യാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'refund',
    module: MODULE,
    category: 'billing-and-payments',
    order: 7,
    title: 'How to Record a Refund',
    titleMl: 'റീഫണ്ട് രേഖപ്പെടുത്തുന്ന വിധം',
    description: 'Refund the unused advance of a cancelled reservation, or a bill’s refund due, and record how it was paid back.',
    descriptionMl: 'റദ്ദാക്കിയ റിസർവേഷന്റെ ഉപയോഗിക്കാത്ത അഡ്വാൻസോ ഒരു ബില്ലിൽ തിരികെ നൽകാനുള്ളതോ റീഫണ്ട് ചെയ്ത്, എങ്ങനെ തിരികെ നൽകി എന്ന് രേഖപ്പെടുത്തുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    // Sneha's reservation GVM-R4 had a 2,000 advance and was then cancelled (off camera).
    prepare: async (api) => {
      const list = await callApi<{ items: { id: string; reservationNumber: string }[] }>(api, 'GET', '/reservations?search=GVM-R4');
      const reservation = list.items.find((item) => item.reservationNumber === 'GVM-R4')!;
      await callApi(api, 'POST', `/reservations/${reservation.id}/payments`, { amount: '2000.00', method: 'UPI', reference: 'UPI 4417 2209' });
      await callApi(api, 'POST', `/reservations/${reservation.id}/cancel`, { reason: 'Guest cancelled the trip' });
    },
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to record a refund.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു റീഫണ്ട് എങ്ങനെ രേഖപ്പെടുത്താമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'This reservation was cancelled after the guest paid an advance. Open Reservations, and click the reservation number.',
        ml: 'അതിഥി അഡ്വാൻസ് അടച്ച ശേഷം ഈ റിസർവേഷൻ റദ്ദാക്കി. Reservations തുറന്ന് റിസർവേഷൻ നമ്പറിൽ ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Reservations', exact: true }));
          await d.page.getByRole('heading', { name: 'Reservations', level: 1 }).waitFor();
          await d.click(main(d.page).getByRole('link', { name: 'GVM-R4', exact: true }));
          await d.page.getByRole('heading', { name: 'GVM-R4', level: 1 }).waitFor();
          await d.keepThumbnail();
        },
      },
      {
        en: 'The page shows the advance that can be refunded. Click Refund advance.',
        ml: 'തിരികെ നൽകാവുന്ന അഡ്വാൻസ് പേജിൽ കാണാം. Refund advance ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Refund advance' }));
          await d.page.getByRole('dialog').waitFor();
        },
      },
      {
        en: 'Enter the amount paid back, how it was refunded, a reference, and the reason.',
        ml: 'തിരികെ നൽകിയ തുക, എങ്ങനെ തിരികെ നൽകി, ഒരു റഫറൻസ്, കാരണം എന്നിവ നൽകുക.',
        run: async (d) => {
          const form = d.page.getByRole('dialog');
          await d.type(field(form, 'Amount'), '2000');
          await d.choose(field(form, 'Refunded by'), 'UPI');
          await d.type(field(form, 'Reference'), 'UPI refund 99012');
          await d.type(field(form, 'Reason'), 'Reservation cancelled');
        },
      },
      {
        en: 'Click Record refund. The refund is listed under Payments, and in the audit log. CloudMyHotel records it; you send the money yourself.',
        ml: 'Record refund ക്ലിക്ക് ചെയ്യുക. റീഫണ്ട് Payments-ലും ഓഡിറ്റ് ലോഗിലും കാണാം. CloudMyHotel അത് രേഖപ്പെടുത്തുന്നു; പണം അയയ്ക്കുന്നത് നിങ്ങൾ തന്നെയാണ്.',
        run: async (d) => {
          const form = d.page.getByRole('dialog');
          await d.click(form.getByRole('button', { name: 'Record refund' }));
          await form.waitFor({ state: 'hidden', timeout: 20_000 });
          await d.point(main(d.page).getByRole('region', { name: 'Payments' }), 'Payments', 2400);
        },
      },
      { en: 'When a bill has a refund due, for example after a credit note, the bill has a Refund button that works the same way. Thank you for watching.', ml: 'ഒരു ബില്ലിൽ തിരികെ നൽകാനുള്ള തുക ഉണ്ടെങ്കിൽ, ഉദാഹരണത്തിന് ക്രെഡിറ്റ് നോട്ടിന് ശേഷം, ബില്ലിൽ ഇതേ പോലെ പ്രവർത്തിക്കുന്ന ഒരു Refund ബട്ടണുണ്ട്. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'print-receipt',
    module: MODULE,
    category: 'billing-and-payments',
    order: 8,
    title: 'How to Print Invoices and Receipts',
    titleMl: 'ഇൻവോയ്സുകളും രസീതുകളും പ്രിന്റ് ചെയ്യുന്ന വിധം',
    description: 'Print a bill or a Guest Registration Card, or send the bill on WhatsApp, from any computer at the desk.',
    descriptionMl: 'ഡെസ്കിലെ ഏത് കമ്പ്യൂട്ടറിൽ നിന്നും ബില്ലോ ഗസ്റ്റ് രജിസ്ട്രേഷൻ കാർഡോ പ്രിന്റ് ചെയ്യുക, അല്ലെങ്കിൽ ബിൽ WhatsApp-ൽ അയയ്ക്കുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    prepare: paidBill,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to print bills and receipts.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ബില്ലുകളും രസീതുകളും എങ്ങനെ പ്രിന്റ് ചെയ്യാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Check-out from the side menu, and click the bill number. The bill is also the guest’s receipt: it lists every payment received.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Check-out തുറന്ന് ബിൽ നമ്പറിൽ ക്ലിക്ക് ചെയ്യുക. ബിൽ തന്നെയാണ് അതിഥിയുടെ രസീതും: ലഭിച്ച എല്ലാ പേയ്‌മെന്റുകളും അതിൽ കാണാം.',
        run: async (d) => {
          await openBill(d);
          await d.keepThumbnail();
          await d.point(bill(d.page), undefined, 2000);
        },
      },
      {
        en: 'Click Print. Only the bill is printed, without the menus, on A4 or your receipt printer, as chosen in the print window.',
        ml: 'Print ക്ലിക്ക് ചെയ്യുക. പ്രിന്റ് വിൻഡോയിൽ തിരഞ്ഞെടുത്തതുപോലെ A4-ലോ രസീത് പ്രിന്ററിലോ, മെനുകൾ ഇല്ലാതെ ബിൽ മാത്രം പ്രിന്റ് ചെയ്യും.',
        run: (d) => d.point(main(d.page).getByRole('button', { name: 'Print', exact: true }), 'Print', 2800),
      },
      {
        en: 'To send it instead, use Send on WhatsApp. The message lists the charges, payments, and balance.',
        ml: 'പകരം അയയ്ക്കാൻ Send on WhatsApp ഉപയോഗിക്കുക. സന്ദേശത്തിൽ ചാർജുകൾ, പേയ്‌മെന്റുകൾ, ബാക്കി എന്നിവ ഉണ്ടാകും.',
        run: (d) => d.point(main(d.page).getByRole('button', { name: /WhatsApp/ }).first(), 'WhatsApp', 2600),
      },
      {
        en: 'Admins and Managers also see Excel and PDF buttons on lists like Guests and Check-out, to download or print the whole list.',
        ml: 'മുഴുവൻ ലിസ്റ്റും ഡൗൺലോഡ് ചെയ്യാനോ പ്രിന്റ് ചെയ്യാനോ Guests, Check-out പോലുള്ള ലിസ്റ്റുകളിൽ അഡ്മിനും മാനേജർക്കും Excel, PDF ബട്ടണുകളും കാണാം.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Check-out', exact: true }));
          await d.page.getByRole('heading', { name: 'Check-out', level: 1 }).waitFor();
          await d.point(main(d.page).getByRole('button', { name: 'PDF' }), 'PDF', 2000);
        },
      },
      { en: 'You can now print bills and receipts. Thank you for watching.', ml: 'ഇനി ബില്ലുകളും രസീതുകളും പ്രിന്റ് ചെയ്യാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'payouts',
    module: MODULE,
    category: 'billing-and-payments',
    order: 9,
    title: 'How to Record Payouts (Money Paid Out)',
    titleMl: 'പേഔട്ടുകൾ (ചെലവായ പണം) രേഖപ്പെടുത്തുന്ന വിധം',
    description: 'Record money paid out of the hotel, such as purchases or wages: date, name, expense, paid to, GST, amount, mode.',
    descriptionMl: 'സാധനങ്ങൾ വാങ്ങൽ, കൂലി പോലെ ഹോട്ടലിൽ നിന്ന് ചെലവായ പണം രേഖപ്പെടുത്തുക: തീയതി, പേര്, ചെലവ് തരം, ആർക്ക് നൽകി, GST, തുക, രീതി.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to record money paid out of the hotel.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഹോട്ടലിൽ നിന്ന് ചെലവായ പണം എങ്ങനെ രേഖപ്പെടുത്താമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Expenses from the side menu. The list of expenses comes first; click New expense to open the form.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Expenses തുറക്കുക. ചെലവുകളുടെ ലിസ്റ്റ് ആദ്യം കാണാം; ഫോം തുറക്കാൻ New expense ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Expenses', exact: true }));
          await d.page.getByRole('heading', { name: 'Expenses', level: 1 }).waitFor();
          await d.click(main(d.page).getByRole('button', { name: 'New expense' }));
          await main(d.page).getByRole('form', { name: 'Expense details' }).waitFor();
          await d.keepThumbnail();
        },
      },
      {
        en: 'Check the date, and type the name of the person who received the money.',
        ml: 'തീയതി പരിശോധിച്ച് പണം വാങ്ങിയ ആളുടെ പേര് ടൈപ്പ് ചെയ്യുക.',
        run: (d) => d.type(field(main(d.page).getByRole('form', { name: 'Expense details' }), 'Recipient Name'), 'Ramesh'),
      },
      {
        en: 'Choose the expense type. To add a new one, click Add expense, type its name, and click Add.',
        ml: 'ചെലവിന്റെ തരം തിരഞ്ഞെടുക്കുക. പുതിയത് ചേർക്കാൻ Add expense ക്ലിക്ക് ചെയ്ത്, പേര് ടൈപ്പ് ചെയ്ത്, Add ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          const form = main(d.page).getByRole('form', { name: 'Expense details' });
          await d.click(form.getByRole('button', { name: 'Add expense' }));
          const add = dialog(d.page, 'Add expense');
          await d.type(field(add, 'Name'), 'Vegetables');
          await d.click(add.getByRole('button', { name: 'Add', exact: true }));
          await add.waitFor({ state: 'hidden' });
        },
      },
      {
        en: 'Do the same for Paid To, the shop or supplier.',
        ml: 'Paid To-ക്കും, അതായത് കടയ്ക്കോ സപ്ലയർക്കോ, ഇതുപോലെ ചെയ്യുക.',
        run: async (d) => {
          const form = main(d.page).getByRole('form', { name: 'Expense details' });
          await d.click(form.getByRole('button', { name: 'Add Paid To' }));
          const add = dialog(d.page, 'Add Paid To');
          await d.type(field(add, 'Name'), 'Munnar Fresh Market');
          await d.click(add.getByRole('button', { name: 'Add', exact: true }));
          await add.waitFor({ state: 'hidden' });
        },
      },
      {
        en: 'Choose whether the bill had GST, enter the amount, and the payment mode, for example Cash. A description is optional.',
        ml: 'ബില്ലിൽ GST ഉണ്ടായിരുന്നോ എന്ന് തിരഞ്ഞെടുത്ത്, തുകയും പേയ്‌മെന്റ് രീതിയും നൽകുക, ഉദാഹരണത്തിന് Cash. വിവരണം നൽകണമെന്നില്ല.',
        run: async (d) => {
          const form = main(d.page).getByRole('form', { name: 'Expense details' });
          await d.type(field(form, 'Amount'), '1850');
          await d.choose(field(form, 'Payment mode'), 'Cash');
          await d.type(field(form, 'Description'), 'Weekly vegetables for the kitchen');
        },
      },
      {
        en: 'Click Save. The payout is in the list below, where you can search, filter, edit, or download the list.',
        ml: 'Save ക്ലിക്ക് ചെയ്യുക. പേഔട്ട് താഴെയുള്ള ലിസ്റ്റിൽ കാണാം; അവിടെ തിരയാനും ഫിൽട്ടർ ചെയ്യാനും മാറ്റാനും ലിസ്റ്റ് ഡൗൺലോഡ് ചെയ്യാനും കഴിയും.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('form', { name: 'Expense details' }).getByRole('button', { name: 'Save', exact: true }));
          await main(d.page).getByRole('table', { name: 'Expenses' }).waitFor();
          await d.point(main(d.page).getByRole('table', { name: 'Expenses' }), undefined, 2400);
        },
      },
      { en: 'You can now record the money your hotel pays out. Thank you for watching.', ml: 'ഇനി നിങ്ങളുടെ ഹോട്ടൽ ചെലവാക്കുന്ന പണം രേഖപ്പെടുത്താം. കണ്ടതിന് നന്ദി.' },
    ],
  },
];
