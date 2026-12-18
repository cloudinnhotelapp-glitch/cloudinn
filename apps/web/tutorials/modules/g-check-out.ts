// Module G. Check-out Process (owner request 2026-12-08: "create balance steps videos"), scripted from the real screens
// (busy demo hotel): the Check-in list of guests in house (who is due today or overdue), a room's checkout page (stay,
// itemised bill, Food & Services, additional charges, extra hours, reward code, payment, totals, review), the final bill
// (print, WhatsApp, record a later payment), and the room going to Housekeeping. Arjun Pillai (room 101) leaves today.
// CloudMyHotel has no free-form discount at check-out (see planned.ts); lower rates are the "Given rate" and credit notes.
// English narration only (no Malayalam voice yet).
import type { Locator, Page } from '@playwright/test';
import type { Director } from '../kit/director';
import type { TutorialScript } from '../kit/types';

const MODULE = 'G. Check-out Process';
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const main = (page: Page) => page.getByRole('main');
const dialog = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name });
const field = (scope: Locator, label: string) => scope.getByLabel(new RegExp(`^${label}`));
const step = (page: Page, name: RegExp) => main(page).getByRole('region', { name });
const totals = (page: Page) => main(page).getByRole('complementary', { name: 'Totals' });

// Opens Check-in (the guests in house), then the checkout page of room 101.
async function openCheckout(d: Director, room = '101'): Promise<void> {
  await d.click(nav(d.page).getByRole('link', { name: 'Check-in', exact: true }));
  await d.page.getByRole('heading', { name: 'Check-in', level: 1 }).waitFor();
  await d.click(main(d.page).getByRole('link', { name: `Check out room ${room}` }));
  await totals(d.page).waitFor();
}

// The balance due in the Totals panel, as a plain number ("12320.00").
async function balanceDue(page: Page): Promise<string> {
  const text = await totals(page).getByRole('term').filter({ hasText: 'Balance due' }).locator('xpath=following-sibling::dd[1]').textContent();
  return (text ?? '').replace(/[^0-9.]/g, '');
}

// Payment received: one payment of the given amount (the whole balance when omitted) by the given method.
async function pay(d: Director, method: string, amount?: string): Promise<void> {
  const payment = step(d.page, /Payment/);
  await d.click(payment.getByRole('radio', { name: 'Payment received', exact: true }));
  await d.type(field(payment, 'Amount').first(), amount ?? (await balanceDue(d.page)));
  await d.choose(field(payment, 'Method').first(), method);
}

// Check-out, then Confirm checkout; ends on the bill.
async function confirmCheckout(d: Director, room = '101'): Promise<void> {
  await d.click(totals(d.page).getByRole('button', { name: 'Check-out', exact: true }));
  const review = dialog(d.page, `Confirm checkout of room ${room}`);
  await review.waitFor();
  await d.wait(1200);
  await d.click(review.getByRole('button', { name: 'Confirm checkout' }));
  await d.page.waitForURL(/\/bills\//, { timeout: 30_000 });
  await main(d.page).getByRole('article').first().waitFor();
  // The bill offers to send itself on WhatsApp straight after checkout; close that offer to carry on.
  const send = d.page.getByRole('dialog', { name: /on WhatsApp$/ });
  if (await send.waitFor({ timeout: 4000 }).then(() => true, () => false)) {
    await d.wait(1200);
    await d.click(send.getByRole('button', { name: 'Close dialog' }));
    await send.waitFor({ state: 'hidden' });
  }
}

export const checkOut: TutorialScript[] = [
  {
    id: 'checkout-list',
    module: MODULE,
    category: 'check-out-process',
    order: 1,
    title: 'How to See Guests Ready for Check-out',
    titleMl: 'ചെക്ക്-ഔട്ടിന് തയ്യാറായ അതിഥികളെ കാണുന്ന വിധം',
    description: 'Find today’s and overdue check-outs from the notification bell and the Check-in list of guests in house.',
    descriptionMl: 'നോട്ടിഫിക്കേഷൻ ബെല്ലിൽ നിന്നും താമസിക്കുന്ന അതിഥികളുടെ Check-in ലിസ്റ്റിൽ നിന്നും ഇന്നത്തെയും സമയം കഴിഞ്ഞതുമായ ചെക്ക്-ഔട്ടുകൾ കണ്ടെത്തുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to see which guests are leaving today.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഇന്ന് ഏതൊക്കെ അതിഥികൾ പോകുന്നു എന്ന് എങ്ങനെ കാണാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'At the bottom of the screen, the notifications show how many rooms check out today.',
        ml: 'ഇന്ന് എത്ര റൂമുകൾ ചെക്ക്-ഔട്ട് ചെയ്യുന്നു എന്ന് സ്ക്രീനിന്റെ താഴെയുള്ള നോട്ടിഫിക്കേഷനുകൾ കാണിക്കുന്നു.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(d.page.getByRole('button', { name: /^Check-outs today/ }), 'Check-outs today', 2600);
        },
      },
      {
        en: 'Open Check-in from the side menu. It lists every guest who is checked in now, with their stay dates and balance.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Check-in തുറക്കുക. ഇപ്പോൾ ചെക്ക്-ഇൻ ആയ എല്ലാ അതിഥികളെയും താമസ തീയതികളും ബാക്കി തുകയും സഹിതം ഇവിടെ കാണാം.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Check-in', exact: true }));
          await d.page.getByRole('heading', { name: 'Check-in', level: 1 }).waitFor();
          await d.wait(1200);
        },
      },
      {
        en: 'Sort by Check-in, soonest, to see the longest stays first. The Stay column shows each guest’s check-out date.',
        ml: 'ഏറ്റവും നീണ്ട താമസങ്ങൾ ആദ്യം കാണാൻ Check-in, soonest എന്ന് ക്രമീകരിക്കുക. ഓരോ അതിഥിയുടെയും ചെക്ക്-ഔട്ട് തീയതി Stay കോളത്തിൽ കാണാം.',
        run: async (d) => {
          await d.choose(main(d.page).getByRole('combobox', { name: 'Sort by' }), 'Check-in (soonest)');
          await d.point(main(d.page).getByRole('columnheader', { name: 'Stay' }), 'Stay', 2000);
        },
      },
      {
        en: 'A guest whose check-out date has passed is overdue, and should be checked out or extended.',
        ml: 'ചെക്ക്-ഔട്ട് തീയതി കഴിഞ്ഞ അതിഥിയുടെ സമയം കഴിഞ്ഞിരിക്കുന്നു; അവരെ ചെക്ക്-ഔട്ട് ചെയ്യുകയോ താമസം നീട്ടുകയോ വേണം.',
        run: (d) => d.point(main(d.page).getByRole('row').filter({ hasText: 'David Thomas' }), undefined, 2800),
      },
      {
        en: 'The Check out button on each row opens that room’s checkout page.',
        ml: 'ഓരോ വരിയിലെയും Check out ബട്ടൺ ആ റൂമിന്റെ ചെക്ക്-ഔട്ട് പേജ് തുറക്കുന്നു.',
        run: (d) => d.point(main(d.page).getByRole('link', { name: 'Check out room 101' }), 'Check out', 2400),
      },
      { en: 'You can now see who is due to leave. Thank you for watching.', ml: 'ഇനി ആരൊക്കെയാണ് പോകാനുള്ളതെന്ന് കാണാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'start-checkout',
    module: MODULE,
    category: 'check-out-process',
    order: 2,
    title: 'How to Check Out a Guest',
    titleMl: 'അതിഥിയെ ചെക്ക്-ഔട്ട് ചെയ്യുന്ന വിധം',
    description: 'Check out a room: confirm the stay, check the bill, take the payment, review, and confirm. The bill opens.',
    descriptionMl: 'ഒരു റൂം ചെക്ക്-ഔട്ട് ചെയ്യുക: താമസം ഉറപ്പാക്കുക, ബിൽ പരിശോധിക്കുക, പേയ്‌മെന്റ് വാങ്ങുക, നോക്കി ഉറപ്പാക്കുക. ബിൽ തുറക്കും.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to check out a guest.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു അതിഥിയെ എങ്ങനെ ചെക്ക്-ഔട്ട് ചെയ്യാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Check-in from the side menu, and click Check out on the guest’s row.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Check-in തുറന്ന് അതിഥിയുടെ വരിയിലെ Check out ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await openCheckout(d);
          await d.keepThumbnail();
        },
      },
      { en: 'Step one shows the stay: the guest, the room, when they checked in, and the actual check-out time, which is now.', ml: 'ഒന്നാമത്തെ ഘട്ടത്തിൽ താമസം കാണാം: അതിഥി, റൂം, ചെക്ക്-ഇൻ ചെയ്ത സമയം, യഥാർത്ഥ ചെക്ക്-ഔട്ട് സമയം, അതായത് ഇപ്പോൾ.', run: (d) => d.point(step(d.page, /^(1 )?Stay/), undefined, 2800) },
      { en: 'Step two is the bill: every night of the room, extra beds, and the tax, worked out by CloudMyHotel.', ml: 'രണ്ടാമത്തെ ഘട്ടം ബില്ലാണ്: റൂമിന്റെ ഓരോ രാത്രിയും, എക്സ്ട്രാ ബെഡുകളും, ടാക്സും, CloudMyHotel കണക്കാക്കിയത്.', run: (d) => d.point(main(d.page).getByRole('table', { name: 'Bill lines' }), 'Bill', 2800) },
      { en: 'Step three is the payment. Choose Payment received, enter the amount, and the method, for example Cash.', ml: 'മൂന്നാമത്തെ ഘട്ടം പേയ്‌മെന്റാണ്. Payment received തിരഞ്ഞെടുത്ത് തുകയും രീതിയും നൽകുക, ഉദാഹരണത്തിന് Cash.', run: (d) => pay(d, 'Cash') },
      { en: 'The Totals show the total, what was paid before, what is paid now, and the balance due, here zero.', ml: 'Totals-ൽ ആകെ തുക, മുമ്പ് അടച്ചത്, ഇപ്പോൾ അടയ്ക്കുന്നത്, അടയ്ക്കാൻ ബാക്കി എന്നിവ കാണാം, ഇവിടെ പൂജ്യം.', run: (d) => d.point(totals(d.page), 'Totals', 2800) },
      { en: 'Click Check-out, check the summary, and click Confirm checkout.', ml: 'Check-out ക്ലിക്ക് ചെയ്ത്, സംഗ്രഹം പരിശോധിച്ച്, Confirm checkout ക്ലിക്ക് ചെയ്യുക.', run: (d) => confirmCheckout(d) },
      {
        en: 'The guest is checked out. The final bill opens, ready to print or send, and the room goes to Housekeeping for cleaning.',
        ml: 'അതിഥി ചെക്ക്-ഔട്ട് ആയി. പ്രിന്റ് ചെയ്യാനോ അയയ്ക്കാനോ തയ്യാറായി അവസാന ബിൽ തുറക്കുന്നു, റൂം വൃത്തിയാക്കാനായി Housekeeping-ലേക്ക് പോകുന്നു.',
        run: (d) => d.point(main(d.page).getByRole('article').first(), undefined, 3000),
      },
      { en: 'You can now check out guests. Thank you for watching.', ml: 'ഇനി അതിഥികളെ ചെക്ക്-ഔട്ട് ചെയ്യാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'checkout-final-bill',
    module: MODULE,
    category: 'check-out-process',
    order: 3,
    title: 'How to Review the Final Bill at Check-out',
    titleMl: 'ചെക്ക്-ഔട്ട് സമയത്ത് അവസാന ബിൽ പരിശോധിക്കുന്ന വിധം',
    description: 'Read the itemised bill, payments already received, and totals on the checkout page before you confirm.',
    descriptionMl: 'ഉറപ്പാക്കുന്നതിന് മുമ്പ് ചെക്ക്-ഔട്ട് പേജിലെ വിശദമായ ബിൽ, ലഭിച്ച പേയ്‌മെന്റുകൾ, ആകെ തുകകൾ എന്നിവ നോക്കുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to check the bill before the guest leaves.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. അതിഥി പോകുന്നതിന് മുമ്പ് ബിൽ എങ്ങനെ പരിശോധിക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Check-in, and click Check out on the guest’s row.', ml: 'Check-in തുറന്ന് അതിഥിയുടെ വരിയിലെ Check out ക്ലിക്ക് ചെയ്യുക.', run: (d) => openCheckout(d) },
      {
        en: 'Under Bill, each line has a description, the quantity, the unit price, and the amount. Here, two nights in the Deluxe Room.',
        ml: 'Bill-ൽ ഓരോ വരിയിലും വിവരണം, എണ്ണം, ഒന്നിന്റെ വില, തുക എന്നിവയുണ്ട്. ഇവിടെ Deluxe Room-ൽ രണ്ട് രാത്രി.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(main(d.page).getByRole('table', { name: 'Bill lines' }), 'Bill lines', 3200);
        },
      },
      { en: 'Food and services added during the stay are listed under Food and Services, and go on the bill too.', ml: 'താമസത്തിനിടെ ചേർത്ത ഭക്ഷണവും സേവനങ്ങളും Food and Services-ൽ കാണാം, അവയും ബില്ലിൽ ചേരും.', run: (d) => d.point(main(d.page).getByRole('region', { name: 'Food & Services' }), undefined, 2400) },
      {
        en: 'Advances paid on the reservation are taken off automatically, and never counted twice.',
        ml: 'റിസർവേഷനിൽ അടച്ച അഡ്വാൻസുകൾ സ്വയം കുറയ്ക്കും, ഒരിക്കലും രണ്ടുതവണ കണക്കാക്കില്ല.',
        run: (d) => d.point(totals(d.page).getByText('Reservation payments applied'), undefined, 2200),
      },
      {
        en: 'The Totals add it all up: the subtotal, the tax, the total, and the balance due. These are a preview; CloudMyHotel works out every amount again when you confirm.',
        ml: 'Totals എല്ലാം കൂട്ടുന്നു: സബ്ടോട്ടൽ, ടാക്സ്, ആകെ തുക, അടയ്ക്കാൻ ബാക്കി. ഇത് ഒരു മുൻകാഴ്ചയാണ്; നിങ്ങൾ ഉറപ്പാക്കുമ്പോൾ CloudMyHotel എല്ലാ തുകയും വീണ്ടും കണക്കാക്കും.',
        run: (d) => d.point(totals(d.page), 'Totals', 3400),
      },
      {
        en: 'After you confirm, the final bill shows the same lines, the payments applied, and the balance, with a bill number.',
        ml: 'ഉറപ്പാക്കിയ ശേഷം അവസാന ബില്ലിൽ ഇതേ വരികളും, ചേർത്ത പേയ്‌മെന്റുകളും, ബാക്കിയും, ഒരു ബിൽ നമ്പറോടെ കാണാം.',
        run: async (d) => {
          await pay(d, 'Cash');
          await confirmCheckout(d);
          await d.point(main(d.page).getByRole('table', { name: 'Bill lines' }), undefined, 2400);
        },
      },
      { en: 'You can now check every bill before the guest leaves. Thank you for watching.', ml: 'ഇനി അതിഥി പോകുന്നതിന് മുമ്പ് എല്ലാ ബില്ലും പരിശോധിക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'checkout-extra-charges',
    module: MODULE,
    category: 'discounts-and-additional-charges',
    order: 1,
    title: 'How to Add Extra Charges at Check-out',
    titleMl: 'ചെക്ക്-ഔട്ട് സമയത്ത് അധിക ചാർജുകൾ ചേർക്കുന്ന വിധം',
    description: 'Add additional charges, like laundry or damages, and extra hours for a late check-out, on the checkout page.',
    descriptionMl: 'ചെക്ക്-ഔട്ട് പേജിൽ ലോൺഡ്രി, കേടുപാടുകൾ പോലുള്ള അധിക ചാർജുകളും വൈകിയുള്ള ചെക്ക്-ഔട്ടിനുള്ള അധിക മണിക്കൂറുകളും ചേർക്കുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to add extra charges when a guest checks out.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. അതിഥി ചെക്ക്-ഔട്ട് ചെയ്യുമ്പോൾ അധിക ചാർജുകൾ എങ്ങനെ ചേർക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Check-in, and click Check out on the guest’s row.', ml: 'Check-in തുറന്ന് അതിഥിയുടെ വരിയിലെ Check out ക്ലിക്ക് ചെയ്യുക.', run: (d) => openCheckout(d) },
      {
        en: 'Under the bill, click Add a charge. Describe the charge, for example laundry, and enter the amount.',
        ml: 'ബില്ലിന് താഴെ Add a charge ക്ലിക്ക് ചെയ്യുക. ചാർജ് എന്താണെന്ന് എഴുതുക, ഉദാഹരണത്തിന് ലോൺഡ്രി, തുകയും നൽകുക.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Add a charge' }));
          await d.type(field(main(d.page), 'Additional charge').first(), 'Laundry');
          await d.type(main(d.page).getByLabel(/^Amount \(/).first(), '250');
          await d.keepThumbnail();
        },
      },
      {
        en: 'If the guest stayed past the check-out time, click Add extra hours. Enter the hours and the rate per hour. A discount on those hours is optional.',
        ml: 'അതിഥി ചെക്ക്-ഔട്ട് സമയം കഴിഞ്ഞും താമസിച്ചെങ്കിൽ Add extra hours ക്ലിക്ക് ചെയ്യുക. മണിക്കൂറുകളും മണിക്കൂറിനുള്ള നിരക്കും നൽകുക. ആ മണിക്കൂറുകൾക്ക് ഡിസ്‌കൗണ്ട് നൽകണമെന്നില്ല.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Add extra hours' }));
          const extra = main(d.page).getByRole('region', { name: 'Extra hours' });
          await d.type(field(extra, 'Extra hours'), '2');
          await d.type(field(extra, 'Rate per hour'), '300');
        },
      },
      { en: 'The charges are added to the totals, with tax.', ml: 'ചാർജുകൾ ടാക്സ് സഹിതം ആകെ തുകയിൽ ചേർക്കുന്നു.', run: (d) => d.point(totals(d.page), 'Totals', 2600) },
      {
        en: 'Take the payment, and confirm the checkout. The charges appear as lines on the final bill.',
        ml: 'പേയ്‌മെന്റ് വാങ്ങി ചെക്ക്-ഔട്ട് ഉറപ്പാക്കുക. ചാർജുകൾ അവസാന ബില്ലിൽ വരികളായി കാണാം.',
        run: async (d) => {
          await pay(d, 'Cash');
          await confirmCheckout(d);
          await d.point(main(d.page).getByRole('table', { name: 'Bill lines' }), undefined, 2400);
        },
      },
      { en: 'You can now add extra charges at check-out. Thank you for watching.', ml: 'ഇനി ചെക്ക്-ഔട്ട് സമയത്ത് അധിക ചാർജുകൾ ചേർക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'checkout-food-charges',
    module: MODULE,
    category: 'food-and-restaurant-billing',
    order: 1,
    title: 'How to Add Food Charges to a Room Bill',
    titleMl: 'റൂം ബില്ലിൽ ഭക്ഷണ ചാർജ് ചേർക്കുന്ന വിധം',
    description: 'Add a food order or a restaurant bill to the guest’s room under Food & Services; it goes on the final bill.',
    descriptionMl: 'Food & Services-ൽ അതിഥിയുടെ റൂമിലേക്ക് ഫുഡ് ഓർഡറോ റെസ്റ്റോറന്റ് ബില്ലോ ചേർക്കുക; അത് അവസാന ബില്ലിൽ വരും.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to add food charges to a guest’s room.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. അതിഥിയുടെ റൂമിലേക്ക് ഭക്ഷണ ചാർജ് എങ്ങനെ ചേർക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Check-in, and click Check out on the guest’s row. Food can be added any time during the stay, not only when leaving.', ml: 'Check-in തുറന്ന് അതിഥിയുടെ വരിയിലെ Check out ക്ലിക്ക് ചെയ്യുക. പോകുമ്പോൾ മാത്രമല്ല, താമസത്തിനിടെ എപ്പോൾ വേണമെങ്കിലും ഭക്ഷണം ചേർക്കാം.', run: (d) => openCheckout(d) },
      {
        en: 'Under Food and Services, there are three buttons: a restaurant bill, a food order, and a service. Click Add Food Order.',
        ml: 'Food and Services-ൽ മൂന്ന് ബട്ടണുകളുണ്ട്: റെസ്റ്റോറന്റ് ബിൽ, ഫുഡ് ഓർഡർ, സർവീസ്. Add Food Order ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          const panel = main(d.page).getByRole('region', { name: 'Food & Services' });
          await d.point(panel, undefined, 1500);
          await d.click(panel.getByRole('button', { name: 'Add Food Order' }));
          await dialog(d.page, 'Add Food Order').waitFor();
          await d.keepThumbnail();
        },
      },
      {
        en: 'Describe the order, the quantity, and the amount for each. The total is worked out for you.',
        ml: 'ഓർഡർ എന്താണെന്നും, എണ്ണവും, ഓരോന്നിന്റെയും തുകയും നൽകുക. ആകെ തുക സ്വയം കണക്കാക്കും.',
        run: async (d) => {
          const form = dialog(d.page, 'Add Food Order');
          await d.type(field(form, 'Description'), 'Kerala meals');
          await d.type(field(form, 'Quantity'), '2');
          await d.type(field(form, 'Amount each'), '220');
        },
      },
      {
        en: 'Click Add to Room. The charge is listed on the room as unpaid.',
        ml: 'Add to Room ക്ലിക്ക് ചെയ്യുക. ചാർജ് റൂമിൽ അടയ്ക്കാത്തതായി കാണിക്കും.',
        run: async (d) => {
          const form = dialog(d.page, 'Add Food Order');
          await d.click(form.getByRole('button', { name: 'Add to Room' }));
          await form.waitFor({ state: 'hidden', timeout: 20_000 });
          await d.point(main(d.page).getByRole('table', { name: 'Food and service charges' }), undefined, 2400);
        },
      },
      {
        en: 'For a bill from a restaurant outside, use Add Restaurant Bill, with the restaurant’s name, bill number, and amount.',
        ml: 'പുറത്തുള്ള ഒരു റെസ്റ്റോറന്റിലെ ബില്ലിന് Add Restaurant Bill ഉപയോഗിക്കുക, റെസ്റ്റോറന്റിന്റെ പേര്, ബിൽ നമ്പർ, തുക സഹിതം.',
        run: (d) => d.point(main(d.page).getByRole('region', { name: 'Food & Services' }).getByRole('button', { name: 'Add Restaurant Bill' }), undefined, 2400),
      },
      { en: 'At check-out, the food charges are on the final bill with the room, and paid together. Thank you for watching.', ml: 'ചെക്ക്-ഔട്ട് സമയത്ത് ഭക്ഷണ ചാർജുകൾ റൂമിനൊപ്പം അവസാന ബില്ലിൽ വരും, ഒരുമിച്ച് അടയ്ക്കാം. കണ്ടതിന് നന്ദി.', run: (d) => d.point(totals(d.page), 'Totals', 2000) },
    ],
  },
  {
    id: 'checkout-payment',
    module: MODULE,
    category: 'check-out-process',
    order: 4,
    title: 'How to Take Payment at Check-out',
    titleMl: 'ചെക്ക്-ഔട്ട് സമയത്ത് പേയ്‌മെന്റ് വാങ്ങുന്ന വിധം',
    description: 'Record the guest’s payment at check-out, in one method or split over several, such as cash and UPI.',
    descriptionMl: 'ചെക്ക്-ഔട്ട് സമയത്ത് അതിഥിയുടെ പേയ്‌മെന്റ് രേഖപ്പെടുത്തുക, ഒരു രീതിയിലോ ക്യാഷ്, UPI പോലെ പലതായി വിഭജിച്ചോ.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to take the payment when a guest checks out.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. അതിഥി ചെക്ക്-ഔട്ട് ചെയ്യുമ്പോൾ പേയ്‌മെന്റ് എങ്ങനെ വാങ്ങാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Check-in, and click Check out on the guest’s row.', ml: 'Check-in തുറന്ന് അതിഥിയുടെ വരിയിലെ Check out ക്ലിക്ക് ചെയ്യുക.', run: (d) => openCheckout(d) },
      {
        en: 'The Totals show the balance due. Under Payment, choose Payment received.',
        ml: 'അടയ്ക്കാനുള്ള ബാക്കി Totals-ൽ കാണാം. Payment-ൽ Payment received തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          await d.point(totals(d.page).getByText('Balance due'), 'Balance due', 1800);
          await d.click(step(d.page, /Payment/).getByRole('radio', { name: 'Payment received', exact: true }));
          await d.keepThumbnail();
        },
      },
      {
        en: 'The guest pays two thousand in cash. Enter the amount, and choose Cash.',
        ml: 'അതിഥി രണ്ടായിരം രൂപ ക്യാഷായി നൽകുന്നു. തുക നൽകി Cash തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          const payment = step(d.page, /Payment/);
          await d.type(field(payment, 'Amount').first(), '2000');
          await d.choose(field(payment, 'Method').first(), 'Cash');
        },
      },
      {
        en: 'The rest is paid by UPI. Click Add another payment, enter the rest of the balance, choose UPI, and add the reference.',
        ml: 'ബാക്കി UPI വഴി അടയ്ക്കുന്നു. Add another payment ക്ലിക്ക് ചെയ്ത്, ബാക്കി തുക നൽകി, UPI തിരഞ്ഞെടുത്ത്, റഫറൻസ് ചേർക്കുക.',
        run: async (d) => {
          const payment = step(d.page, /Payment/);
          const rest = await balanceDue(d.page);
          await d.click(payment.getByRole('button', { name: 'Add another payment' }));
          await d.type(field(payment, 'Amount').nth(1), rest);
          await d.choose(field(payment, 'Method').nth(1), 'UPI');
          await d.type(field(payment, 'Reference').nth(1), 'UPI 8812 4410');
        },
      },
      { en: 'The balance due is now zero. CloudMyHotel records card, UPI, and bank payments as you enter them; it does not charge them.', ml: 'അടയ്ക്കാനുള്ള ബാക്കി ഇപ്പോൾ പൂജ്യമാണ്. കാർഡ്, UPI, ബാങ്ക് പേയ്‌മെന്റുകൾ നിങ്ങൾ നൽകുന്നതുപോലെ CloudMyHotel രേഖപ്പെടുത്തുന്നു; അവ ചാർജ് ചെയ്യുന്നില്ല.', run: (d) => d.point(totals(d.page), 'Totals', 2600) },
      { en: 'Click Check-out, and Confirm checkout. Both payments are on the final bill.', ml: 'Check-out, തുടർന്ന് Confirm checkout ക്ലിക്ക് ചെയ്യുക. രണ്ട് പേയ്‌മെന്റുകളും അവസാന ബില്ലിൽ കാണാം.', run: (d) => confirmCheckout(d) },
      { en: 'You can now take payments at check-out. Thank you for watching.', ml: 'ഇനി ചെക്ക്-ഔട്ട് സമയത്ത് പേയ്‌മെന്റുകൾ വാങ്ങാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'checkout-partial-payment',
    module: MODULE,
    category: 'check-out-process',
    order: 5,
    title: 'How to Take a Part Payment',
    titleMl: 'ഭാഗിക പേയ്‌മെന്റ് വാങ്ങുന്ന വിധം',
    description: 'Check out with part of the bill paid; an Admin or Manager leaves the balance with a reason and records the rest later.',
    descriptionMl: 'ബില്ലിന്റെ ഒരു ഭാഗം അടച്ച് ചെക്ക്-ഔട്ട് ചെയ്യുക; അഡ്മിനോ മാനേജറോ കാരണം സഹിതം ബാക്കി വെച്ച്, ശേഷിച്ചത് പിന്നീട് രേഖപ്പെടുത്തുന്നു.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to check out a guest who pays only part of the bill now.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ബില്ലിന്റെ ഒരു ഭാഗം മാത്രം ഇപ്പോൾ അടയ്ക്കുന്ന അതിഥിയെ എങ്ങനെ ചെക്ക്-ഔട്ട് ചെയ്യാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Check-in, and click Check out on the guest’s row.', ml: 'Check-in തുറന്ന് അതിഥിയുടെ വരിയിലെ Check out ക്ലിക്ക് ചെയ്യുക.', run: (d) => openCheckout(d) },
      {
        en: 'Under Payment, choose Payment received, and enter the part the guest pays now, for example three thousand by card.',
        ml: 'Payment-ൽ Payment received തിരഞ്ഞെടുത്ത് അതിഥി ഇപ്പോൾ അടയ്ക്കുന്ന ഭാഗം നൽകുക, ഉദാഹരണത്തിന് കാർഡ് വഴി മൂവായിരം.',
        run: async (d) => {
          await pay(d, 'Card', '3000');
          await d.keepThumbnail();
        },
      },
      {
        en: 'A balance is left. Only an Admin or a Manager can leave a balance unpaid, and a reason is required.',
        ml: 'ഒരു ബാക്കി നിൽക്കുന്നു. അഡ്മിനോ മാനേജർക്കോ മാത്രമേ ബാക്കി അടയ്ക്കാതെ വിടാനാകൂ, കാരണം നിർബന്ധമാണ്.',
        run: async (d) => {
          await d.point(main(d.page).getByText(/left unpaid$/), undefined, 1800);
          await d.type(field(main(d.page), 'Reason for leaving the balance unpaid'), 'Company will pay the rest by bank transfer');
        },
      },
      {
        en: 'Click Check-out, and Confirm checkout. The bill shows the balance due.',
        ml: 'Check-out, തുടർന്ന് Confirm checkout ക്ലിക്ക് ചെയ്യുക. അടയ്ക്കാനുള്ള ബാക്കി ബില്ലിൽ കാണാം.',
        run: async (d) => {
          await confirmCheckout(d);
          await d.wait(800);
        },
      },
      {
        en: 'When the rest is paid, open the bill, and click Record payment. Enter the amount and the method.',
        ml: 'ബാക്കി അടയ്ക്കുമ്പോൾ ബിൽ തുറന്ന് Record payment ക്ലിക്ക് ചെയ്യുക. തുകയും രീതിയും നൽകുക.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Record payment' }));
          const form = dialog(d.page, /^Record payment on bill/);
          await form.waitFor();
          await d.choose(field(form, 'Method'), 'Bank transfer');
          await d.wait(1200);
          await d.page.keyboard.press('Escape');
        },
      },
      { en: 'The balance stays on the bill until it is paid, so nothing is forgotten. Thank you for watching.', ml: 'അടയ്ക്കുന്നതുവരെ ബാക്കി ബില്ലിൽ തന്നെ നിൽക്കും, അതിനാൽ ഒന്നും മറന്നുപോകില്ല. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'checkout-invoice',
    module: MODULE,
    category: 'check-out-process',
    order: 6,
    title: 'How to Print or Send the Final Invoice',
    titleMl: 'അവസാന ഇൻവോയ്സ് പ്രിന്റ് ചെയ്യുന്നതോ അയയ്ക്കുന്നതോ ആയ വിധം',
    description: 'Print the final bill after check-out, or send it to the guest on WhatsApp.',
    descriptionMl: 'ചെക്ക്-ഔട്ടിന് ശേഷം അവസാന ബിൽ പ്രിന്റ് ചെയ്യുക, അല്ലെങ്കിൽ WhatsApp-ൽ അതിഥിക്ക് അയയ്ക്കുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to print or send the final bill.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. അവസാന ബിൽ എങ്ങനെ പ്രിന്റ് ചെയ്യാം, അല്ലെങ്കിൽ അയയ്ക്കാം എന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'When you confirm a checkout, the final bill opens by itself. Here we check out a guest who pays in full.',
        ml: 'ചെക്ക്-ഔട്ട് ഉറപ്പാക്കുമ്പോൾ അവസാന ബിൽ സ്വയം തുറക്കും. ഇവിടെ മുഴുവൻ തുകയും അടയ്ക്കുന്ന ഒരു അതിഥിയെ ചെക്ക്-ഔട്ട് ചെയ്യുന്നു.',
        run: async (d) => {
          await openCheckout(d);
          await pay(d, 'Cash');
          await confirmCheckout(d);
          await d.keepThumbnail();
        },
      },
      {
        en: 'The bill has your hotel’s details, the bill number, the guest, every charge, the tax, the payments, and the balance.',
        ml: 'ബില്ലിൽ നിങ്ങളുടെ ഹോട്ടലിന്റെ വിവരങ്ങൾ, ബിൽ നമ്പർ, അതിഥി, എല്ലാ ചാർജുകളും, ടാക്സ്, പേയ്‌മെന്റുകൾ, ബാക്കി എന്നിവയുണ്ട്.',
        run: (d) => d.point(main(d.page).getByRole('article').first(), undefined, 3200),
      },
      { en: 'Print prints just the bill, with a line for the guest’s signature.', ml: 'Print അതിഥിയുടെ ഒപ്പിനുള്ള വരി സഹിതം ബിൽ മാത്രം പ്രിന്റ് ചെയ്യുന്നു.', run: (d) => d.point(main(d.page).getByRole('button', { name: 'Print', exact: true }), 'Print', 2400) },
      {
        en: 'Send on WhatsApp prepares a message with the bill. Check the number, and click Open WhatsApp to send it from WhatsApp.',
        ml: 'Send on WhatsApp ബിൽ സഹിതം ഒരു സന്ദേശം തയ്യാറാക്കുന്നു. നമ്പർ പരിശോധിച്ച് WhatsApp-ൽ നിന്ന് അയയ്ക്കാൻ Open WhatsApp ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: /WhatsApp/ }).first());
          const send = dialog(d.page, /on WhatsApp$/);
          await send.waitFor();
          await d.wait(1800);
          await d.point(send.getByRole('button', { name: 'Open WhatsApp' }), 'Open WhatsApp', 1600);
          await d.page.keyboard.press('Escape');
        },
      },
      {
        en: 'To find a bill later, open Check-out from the side menu. It lists the guests who have checked out, with their bills.',
        ml: 'പിന്നീട് ഒരു ബിൽ കണ്ടെത്താൻ സൈഡ് മെനുവിൽ നിന്ന് Check-out തുറക്കുക. ചെക്ക്-ഔട്ട് ചെയ്ത അതിഥികളെ അവരുടെ ബില്ലുകൾ സഹിതം ഇവിടെ കാണാം.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Check-out', exact: true }));
          await d.page.getByRole('heading', { name: 'Check-out', level: 1 }).waitFor();
          await d.wait(1800);
        },
      },
      { en: 'You can now print or send final bills. Thank you for watching.', ml: 'ഇനി അവസാന ബില്ലുകൾ പ്രിന്റ് ചെയ്യുകയോ അയയ്ക്കുകയോ ചെയ്യാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'checkout-housekeeping',
    module: MODULE,
    category: 'check-out-process',
    order: 7,
    title: 'What Happens to the Room After Check-out (Housekeeping)',
    titleMl: 'ചെക്ക്-ഔട്ടിന് ശേഷം റൂമിന് എന്ത് സംഭവിക്കുന്നു (ഹൗസ്കീപ്പിംഗ്)',
    description: 'After check-out the room is marked for cleaning in Housekeeping; once cleaned, it is available again.',
    descriptionMl: 'ചെക്ക്-ഔട്ടിന് ശേഷം Housekeeping-ൽ റൂം വൃത്തിയാക്കാനായി അടയാളപ്പെടുത്തുന്നു; വൃത്തിയാക്കിയാൽ വീണ്ടും ലഭ്യമാകും.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will see what happens to a room after the guest checks out.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. അതിഥി ചെക്ക്-ഔട്ട് ചെയ്ത ശേഷം റൂമിന് എന്ത് സംഭവിക്കുന്നു എന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'We check out the guest of room 101.',
        ml: 'റൂം 101-ലെ അതിഥിയെ നമ്മൾ ചെക്ക്-ഔട്ട് ചെയ്യുന്നു.',
        run: async (d) => {
          await openCheckout(d);
          await pay(d, 'Cash');
          await confirmCheckout(d);
        },
      },
      {
        en: 'Open Housekeeping from the side menu. Room 101 is now waiting to be cleaned, with a cleaning task made by the checkout.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Housekeeping തുറക്കുക. ചെക്ക്-ഔട്ട് ഉണ്ടാക്കിയ ക്ലീനിംഗ് ടാസ്കോടെ റൂം 101 ഇപ്പോൾ വൃത്തിയാക്കാൻ കാത്തിരിക്കുന്നു.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Housekeeping', exact: true }));
          await d.page.getByRole('heading', { name: 'Housekeeping', level: 1 }).waitFor();
          await d.keepThumbnail();
          await d.point(main(d.page).getByText('101', { exact: true }).first(), '101', 2600);
        },
      },
      {
        en: 'Assign the task to a housekeeper, and mark the room clean when the work is done. The Housekeeping video shows these steps.',
        ml: 'ടാസ്ക് ഒരു ഹൗസ്കീപ്പറെ ഏൽപ്പിക്കുക, ജോലി കഴിഞ്ഞാൽ റൂം വൃത്തിയായതായി അടയാളപ്പെടുത്തുക. ഈ ഘട്ടങ്ങൾ Housekeeping വീഡിയോയിൽ കാണാം.',
        run: (d) => d.wait(2600),
      },
      {
        en: 'Until it is clean, the room shows as needs cleaning on the Dashboard. It can still be chosen for a new guest, so the desk is never blocked.',
        ml: 'വൃത്തിയാക്കുന്നതുവരെ ഡാഷ്‌ബോർഡിൽ റൂം needs cleaning എന്ന് കാണിക്കും. എന്നിട്ടും പുതിയ അതിഥിക്കായി അത് തിരഞ്ഞെടുക്കാം, അതിനാൽ ഫ്രണ്ട് ഡെസ്കിന്റെ ജോലി ഒരിക്കലും തടസ്സപ്പെടില്ല.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Dashboard', exact: true }));
          await d.wait(2400);
        },
      },
      { en: 'You now know what happens to a room after check-out. Thank you for watching.', ml: 'ചെക്ക്-ഔട്ടിന് ശേഷം റൂമിന് എന്ത് സംഭവിക്കുന്നു എന്ന് ഇപ്പോൾ നിങ്ങൾക്കറിയാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
];
