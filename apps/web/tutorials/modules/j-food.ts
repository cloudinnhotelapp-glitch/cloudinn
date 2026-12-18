// Module J. Food and Restaurant Billing (owner request 2026-12-08: "create balance steps videos"), scripted from the real
// screens (busy demo hotel): the Food & Services section of a room (a restaurant bill from outside, a food order, a
// service), how the charges show on the running bill and the final bill, and how they are paid with the room at
// check-out. CloudMyHotel has no separate restaurant bill (see planned.ts). English narration only (no Malayalam voice yet).
import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { callApi } from '../kit/api';
import type { Director } from '../kit/director';
import type { TutorialScript } from '../kit/types';

const MODULE = 'J. Food and Restaurant Billing';
const CATEGORY = 'food-and-restaurant-billing';
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const main = (page: Page) => page.getByRole('main');
const dialog = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name });
const field = (scope: Locator, label: string) => scope.getByLabel(new RegExp(`^${label}`));
const panel = (page: Page) => main(page).getByRole('region', { name: 'Food & Services' });
const totals = (page: Page) => main(page).getByRole('complementary', { name: 'Totals' });

// Opens the checkout page of room 102 (Meera Krishnan, staying two more nights): it holds the room's Food & Services.
async function openRoom(d: Director): Promise<void> {
  await d.click(nav(d.page).getByRole('link', { name: 'Check-in', exact: true }));
  await d.page.getByRole('heading', { name: 'Check-in', level: 1 }).waitFor();
  await d.click(main(d.page).getByRole('link', { name: 'Check out room 102' }));
  await panel(d.page).waitFor();
}

// Dinner and laundry already on room 102 (added off camera).
async function roomCharges(api: APIRequestContext): Promise<void> {
  const stays = await callApi<{ stayId: string; roomNumber: string }[]>(api, 'GET', '/check-out/stays');
  const stay = stays.find((item) => item.roomNumber === '102')!;
  await callApi(api, 'POST', `/check-out/stays/${stay.stayId}/services`, { type: 'FOOD_ORDER', description: 'Dinner: appam and stew', quantity: 2, amount: '180.00', notes: null });
  await callApi(api, 'POST', `/check-out/stays/${stay.stayId}/services`, { type: 'SERVICE', description: 'Laundry', quantity: 1, amount: '150.00', notes: null });
}

export const food: TutorialScript[] = [
  {
    id: 'add-food-charge',
    module: MODULE,
    category: CATEGORY,
    order: 2,
    title: 'How to Add a Food or Restaurant Charge to a Room',
    titleMl: 'റൂമിലേക്ക് ഭക്ഷണ ചാർജോ റെസ്റ്റോറന്റ് ചാർജോ ചേർക്കുന്ന വിധം',
    description: 'Put a restaurant bill, a food order, or a service on a guest’s room while they stay, from Food & Services.',
    descriptionMl: 'അതിഥി താമസിക്കുമ്പോൾ Food & Services-ൽ നിന്ന് റെസ്റ്റോറന്റ് ബില്ലോ ഫുഡ് ഓർഡറോ സർവീസോ അവരുടെ റൂമിലേക്ക് ചേർക്കുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to put food and restaurant charges on a guest’s room.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഭക്ഷണ, റെസ്റ്റോറന്റ് ചാർജുകൾ അതിഥിയുടെ റൂമിലേക്ക് എങ്ങനെ ചേർക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Check-in, and click Check out on the guest’s row. This does not check the guest out; the page also holds the room’s Food and Services.',
        ml: 'Check-in തുറന്ന് അതിഥിയുടെ വരിയിലെ Check out ക്ലിക്ക് ചെയ്യുക. ഇത് അതിഥിയെ ചെക്ക്-ഔട്ട് ചെയ്യുന്നില്ല; റൂമിന്റെ Food and Services-ഉം ഈ പേജിലാണ്.',
        run: async (d) => {
          await openRoom(d);
          await d.point(panel(d.page), 'Food & Services', 2000);
          await d.keepThumbnail();
        },
      },
      {
        en: 'When the guest eats at a restaurant that bills the room, click Add Restaurant Bill.',
        ml: 'റൂമിലേക്ക് ബിൽ ചെയ്യുന്ന ഒരു റെസ്റ്റോറന്റിൽ അതിഥി ഭക്ഷണം കഴിക്കുമ്പോൾ Add Restaurant Bill ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(panel(d.page).getByRole('button', { name: 'Add Restaurant Bill' }));
          await dialog(d.page, 'Add Restaurant Bill').waitFor();
        },
      },
      {
        en: 'Enter the restaurant’s name, its bill number and date, what was ordered, the amount, and the tax on the restaurant’s bill.',
        ml: 'റെസ്റ്റോറന്റിന്റെ പേര്, ബിൽ നമ്പറും തീയതിയും, ഓർഡർ ചെയ്തത്, തുക, റെസ്റ്റോറന്റ് ബില്ലിലെ ടാക്സ് എന്നിവ നൽകുക.',
        run: async (d) => {
          const form = dialog(d.page, 'Add Restaurant Bill');
          await d.type(field(form, 'Restaurant Name'), 'Spice Garden');
          await d.type(field(form, 'Bill Number'), 'SG-2231');
          await d.type(field(form, 'Description'), 'Lunch for two');
          await d.type(field(form, 'Amount'), '640');
          await d.type(field(form, 'Tax'), '32');
        },
      },
      {
        en: 'Click Add to Room. The charge is listed on the room as unpaid.',
        ml: 'Add to Room ക്ലിക്ക് ചെയ്യുക. ചാർജ് റൂമിൽ അടയ്ക്കാത്തതായി കാണിക്കും.',
        run: async (d) => {
          const form = dialog(d.page, 'Add Restaurant Bill');
          await d.click(form.getByRole('button', { name: 'Add to Room' }));
          await form.waitFor({ state: 'hidden', timeout: 20_000 });
          await d.point(main(d.page).getByRole('table', { name: 'Food and service charges' }), undefined, 2200);
        },
      },
      {
        en: 'For food from your own kitchen, use Add Food Order, with the quantity and the price of each. For laundry or a taxi, use Add Service.',
        ml: 'നിങ്ങളുടെ സ്വന്തം അടുക്കളയിലെ ഭക്ഷണത്തിന് എണ്ണവും ഓരോന്നിന്റെയും വിലയും സഹിതം Add Food Order ഉപയോഗിക്കുക. ലോൺഡ്രിക്കോ ടാക്സിക്കോ Add Service ഉപയോഗിക്കുക.',
        run: async (d) => {
          await d.point(panel(d.page).getByRole('button', { name: 'Add Food Order' }), 'Add Food Order', 1500);
          await d.point(panel(d.page).getByRole('button', { name: 'Add Service' }), 'Add Service', 1500);
        },
      },
      { en: 'Every front-desk role can add charges; Admins and Managers can edit them, or void them with a reason. Thank you for watching.', ml: 'ഫ്രണ്ട് ഡെസ്കിലെ എല്ലാവർക്കും ചാർജുകൾ ചേർക്കാം; അഡ്മിനും മാനേജർക്കും അവ മാറ്റാനോ കാരണം സഹിതം റദ്ദാക്കാനോ കഴിയും. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'food-on-bill',
    module: MODULE,
    category: CATEGORY,
    order: 3,
    title: 'How to See Food Charges on the Guest Bill',
    titleMl: 'അതിഥിയുടെ ബില്ലിൽ ഭക്ഷണ ചാർജുകൾ കാണുന്ന വിധം',
    description: 'See a room’s food and service charges, who added them, their status, and how they add to the bill.',
    descriptionMl: 'ഒരു റൂമിന്റെ ഭക്ഷണ, സർവീസ് ചാർജുകൾ, അവ ആര് ചേർത്തു, അവയുടെ സ്റ്റാറ്റസ്, ബില്ലിൽ എങ്ങനെ കൂടുന്നു എന്നിവ കാണുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    prepare: roomCharges,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn where a guest’s food charges show on their bill.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. അതിഥിയുടെ ഭക്ഷണ ചാർജുകൾ ബില്ലിൽ എവിടെ കാണാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Check-in, and click Check out on the guest’s row.', ml: 'Check-in തുറന്ന് അതിഥിയുടെ വരിയിലെ Check out ക്ലിക്ക് ചെയ്യുക.', run: (d) => openRoom(d) },
      {
        en: 'Under Food and Services, each charge has its date, type, description, amount, who added it, and its status. Unpaid means it will go on the final bill.',
        ml: 'Food and Services-ൽ ഓരോ ചാർജിനും തീയതി, തരം, വിവരണം, തുക, ചേർത്ത ആൾ, സ്റ്റാറ്റസ് എന്നിവയുണ്ട്. Unpaid എന്നാൽ അത് അവസാന ബില്ലിൽ വരും.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(main(d.page).getByRole('table', { name: 'Food and service charges' }), undefined, 3600);
        },
      },
      {
        en: 'Open a charge’s actions button to see it in full.',
        ml: 'ഒരു ചാർജ് മുഴുവനായി കാണാൻ അതിന്റെ ആക്ഷൻസ് ബട്ടൺ തുറക്കുക.',
        run: async (d) => {
          await d.click(panel(d.page).getByRole('button', { name: /^Actions for/ }).first());
          await d.wait(1600);
          await d.page.keyboard.press('Escape');
        },
      },
      { en: 'The bill on this page includes the charges, and the Totals add them, with tax.', ml: 'ഈ പേജിലെ ബില്ലിൽ ചാർജുകൾ ഉൾപ്പെടുന്നു, Totals അവ ടാക്സ് സഹിതം കൂട്ടുന്നു.', run: (d) => d.point(totals(d.page), 'Totals', 2800) },
      { en: 'On the final bill after check-out, each charge is its own line, and its status changes to Paid. Thank you for watching.', ml: 'ചെക്ക്-ഔട്ടിന് ശേഷമുള്ള അവസാന ബില്ലിൽ ഓരോ ചാർജും ഓരോ വരിയാണ്, സ്റ്റാറ്റസ് Paid ആയി മാറുന്നു. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'settle-food',
    module: MODULE,
    category: CATEGORY,
    order: 4,
    title: 'How to Settle Food Charges',
    titleMl: 'ഭക്ഷണ ചാർജുകൾ അടച്ചുതീർക്കുന്ന വിധം',
    description: 'Food and service charges are paid together with the room at check-out, on one final bill.',
    descriptionMl: 'ഭക്ഷണ, സർവീസ് ചാർജുകൾ ചെക്ക്-ഔട്ട് സമയത്ത് റൂമിനൊപ്പം ഒരു അവസാന ബില്ലിൽ അടയ്ക്കുന്നു.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    prepare: roomCharges,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how food charges are paid.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഭക്ഷണ ചാർജുകൾ എങ്ങനെ അടയ്ക്കുന്നു എന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'In CloudMyHotel, food and service charges are put on the guest’s room, and paid with the room at check-out. Open Check-in, and click Check out.',
        ml: 'CloudMyHotel-ൽ ഭക്ഷണ, സർവീസ് ചാർജുകൾ അതിഥിയുടെ റൂമിലേക്ക് ചേർത്ത്, ചെക്ക്-ഔട്ട് സമയത്ത് റൂമിനൊപ്പം അടയ്ക്കുന്നു. Check-in തുറന്ന് Check out ക്ലിക്ക് ചെയ്യുക.',
        run: (d) => openRoom(d),
      },
      { en: 'The dinner and the laundry are on the room, unpaid.', ml: 'അത്താഴവും ലോൺഡ്രിയും റൂമിൽ അടയ്ക്കാതെ കിടക്കുന്നു.', run: (d) => d.point(main(d.page).getByRole('table', { name: 'Food and service charges' }), undefined, 2400) },
      {
        en: 'The balance due includes them. Under Payment, choose Payment received, and enter the full balance.',
        ml: 'അടയ്ക്കാനുള്ള ബാക്കിയിൽ അവ ഉൾപ്പെടുന്നു. Payment-ൽ Payment received തിരഞ്ഞെടുത്ത് മുഴുവൻ ബാക്കിയും നൽകുക.',
        run: async (d) => {
          const text = await totals(d.page).getByRole('term').filter({ hasText: 'Balance due' }).locator('xpath=following-sibling::dd[1]').textContent();
          const payment = main(d.page).getByRole('region', { name: /Payment/ });
          await d.click(payment.getByRole('radio', { name: 'Payment received', exact: true }));
          await d.type(field(payment, 'Amount').first(), (text ?? '').replace(/[^0-9.]/g, ''));
          await d.choose(field(payment, 'Method').first(), 'UPI');
          await d.keepThumbnail();
        },
      },
      {
        en: 'Click Check-out, and Confirm checkout.',
        ml: 'Check-out, തുടർന്ന് Confirm checkout ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(totals(d.page).getByRole('button', { name: 'Check-out', exact: true }));
          const review = dialog(d.page, 'Confirm checkout of room 102');
          await review.waitFor();
          await d.wait(1000);
          await d.click(review.getByRole('button', { name: 'Confirm checkout' }));
          await d.page.waitForURL(/\/bills\//, { timeout: 30_000 });
          await main(d.page).getByRole('article').first().waitFor();
        },
      },
      {
        en: 'The final bill lists the food and the laundry with the room nights, all paid. A charge cannot be paid twice.',
        ml: 'അവസാന ബില്ലിൽ ഭക്ഷണവും ലോൺഡ്രിയും റൂമിലെ രാത്രികൾക്കൊപ്പം, എല്ലാം അടച്ചതായി കാണാം. ഒരു ചാർജ് രണ്ടുതവണ അടയ്ക്കാനാകില്ല.',
        run: (d) => d.point(main(d.page).getByRole('table', { name: 'Bill lines' }), 'Bill lines', 3000),
      },
      { en: 'You can now settle food charges with the room bill. Thank you for watching.', ml: 'ഇനി ഭക്ഷണ ചാർജുകൾ റൂം ബില്ലിനൊപ്പം അടച്ചുതീർക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
];
