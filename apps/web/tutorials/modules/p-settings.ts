// Module P. Business Settings (owner request 2026-12-08: "create balance steps videos"), scripted from the real Settings
// page (busy demo hotel), opened from the account menu: Location Details (name, phone, address, tax rate, GSTIN, Google
// review link, standard check-in and check-out times). CloudMyHotel has no hotel policies screen (see planned.ts).
// English narration only (no Malayalam voice yet).
import type { Locator, Page } from '@playwright/test';
import type { Director } from '../kit/director';
import type { TutorialScript } from '../kit/types';

const MODULE = 'P. Business Settings';
const CATEGORY = 'business-settings';
const main = (page: Page) => page.getByRole('main');
const field = (scope: Locator, label: string) => scope.getByLabel(new RegExp(`^${label}`));
const details = (page: Page) => main(page).getByRole('form', { name: 'Location details' });

// Opens Settings from the account menu, at the top right.
async function openSettings(d: Director, name: string): Promise<void> {
  await d.click(d.page.getByRole('banner').getByRole('button', { name: new RegExp(name) }));
  await d.click(d.page.getByRole('menu', { name: 'Account' }).getByRole('menuitem', { name: 'Settings' }));
  await d.page.getByRole('heading', { name: 'Settings', level: 1 }).waitFor();
  await details(d.page).waitFor();
}

// Save Location Details, and wait for it to finish.
async function save(d: Director): Promise<void> {
  await d.click(details(d.page).getByRole('button', { name: 'Save Location Details' }));
  await d.wait(1600);
}

export const settings: TutorialScript[] = [
  {
    id: 'location-details',
    module: MODULE,
    category: CATEGORY,
    order: 1,
    title: 'How to Update Hotel (Location) Information',
    titleMl: 'ഹോട്ടൽ (ലൊക്കേഷൻ) വിവരങ്ങൾ പുതുക്കുന്ന വിധം',
    description: 'Change your location’s name, phone, and address in Settings → Location Details.',
    descriptionMl: 'Settings-ലെ Location Details-ൽ നിങ്ങളുടെ ലൊക്കേഷന്റെ പേര്, ഫോൺ, വിലാസം എന്നിവ മാറ്റുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to update your hotel’s details.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. നിങ്ങളുടെ ഹോട്ടലിന്റെ വിവരങ്ങൾ എങ്ങനെ പുതുക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open your account menu at the top right, and choose Settings. Scroll to Location Details.',
        ml: 'മുകളിൽ വലതുവശത്തുള്ള അക്കൗണ്ട് മെനു തുറന്ന് Settings തിരഞ്ഞെടുക്കുക. Location Details വരെ സ്ക്രോൾ ചെയ്യുക.',
        run: async (d, demo) => {
          await openSettings(d, demo.users.ADMIN.name);
          await d.point(main(d.page).getByRole('region', { name: 'Location Details' }), undefined, 1600);
          await d.keepThumbnail();
        },
      },
      {
        en: 'The location code, time zone, and currency are set by CloudMyHotel support. Ask them if these need to change.',
        ml: 'ലൊക്കേഷൻ കോഡ്, ടൈം സോൺ, കറൻസി എന്നിവ CloudMyHotel സപ്പോർട്ടാണ് നൽകുന്നത്. ഇവ മാറ്റണമെങ്കിൽ അവരോട് ചോദിക്കുക.',
        run: (d) => d.point(details(d.page).getByText('Location code').first(), undefined, 2400),
      },
      {
        en: 'Change the location name, the phone number, or the address. These are printed on bills and registration cards.',
        ml: 'ലൊക്കേഷന്റെ പേര്, ഫോൺ നമ്പർ, അല്ലെങ്കിൽ വിലാസം മാറ്റുക. ഇവ ബില്ലുകളിലും രജിസ്ട്രേഷൻ കാർഡുകളിലും പ്രിന്റ് ചെയ്യും.',
        run: async (d) => {
          await d.type(field(details(d.page), 'Address'), 'Old Munnar Road, Pallivasal, Munnar, Kerala 685612');
        },
      },
      { en: 'Click Save Location Details.', ml: 'Save Location Details ക്ലിക്ക് ചെയ്യുക.', run: (d) => save(d) },
      { en: 'Each location of your hotel has its own details. Thank you for watching.', ml: 'നിങ്ങളുടെ ഹോട്ടലിന്റെ ഓരോ ലൊക്കേഷനും സ്വന്തം വിവരങ്ങളുണ്ട്. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'tax-settings',
    module: MODULE,
    category: CATEGORY,
    order: 2,
    title: 'How to Set the Tax Rate and GSTIN',
    titleMl: 'ടാക്സ് നിരക്കും GSTIN-ഉം നൽകുന്ന വിധം',
    description: 'Set the GST rate added to bills and estimates, and the GSTIN printed on bills.',
    descriptionMl: 'ബില്ലുകളിലും എസ്റ്റിമേറ്റുകളിലും ചേർക്കുന്ന GST നിരക്കും ബില്ലുകളിൽ പ്രിന്റ് ചെയ്യുന്ന GSTIN-ഉം നൽകുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to set your tax rate and GST number.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. നിങ്ങളുടെ ടാക്സ് നിരക്കും GST നമ്പറും എങ്ങനെ നൽകാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Settings from your account menu, and find Location Details.',
        ml: 'അക്കൗണ്ട് മെനുവിൽ നിന്ന് Settings തുറന്ന് Location Details കണ്ടെത്തുക.',
        run: async (d, demo) => {
          await openSettings(d, demo.users.ADMIN.name);
          await d.keepThumbnail();
        },
      },
      {
        en: 'Tax Rate is the percent added to taxable charges on bills and booking estimates. Here, twelve percent.',
        ml: 'ബില്ലുകളിലും ബുക്കിംഗ് എസ്റ്റിമേറ്റുകളിലും ടാക്സ് ബാധകമായ ചാർജുകളിൽ ചേർക്കുന്ന ശതമാനമാണ് Tax Rate. ഇവിടെ പന്ത്രണ്ട് ശതമാനം.',
        run: async (d) => {
          await d.type(field(details(d.page), 'Tax Rate'), '12.00');
          await d.point(field(details(d.page), 'Tax Rate'), undefined, 1200);
        },
      },
      {
        en: 'A new rate applies to bills worked out from now on. Bills already finalized keep their tax.',
        ml: 'പുതിയ നിരക്ക് ഇനി മുതൽ കണക്കാക്കുന്ന ബില്ലുകൾക്ക് ബാധകമാണ്. നേരത്തെ തയ്യാറായ ബില്ലുകളിലെ ടാക്സ് മാറില്ല.',
        run: (d) => d.wait(2600),
      },
      {
        en: 'Type your GST number in Tax Number. It is printed on your bills. Leave it empty if you have none.',
        ml: 'Tax Number-ൽ നിങ്ങളുടെ GST നമ്പർ ടൈപ്പ് ചെയ്യുക. അത് ബില്ലുകളിൽ പ്രിന്റ് ചെയ്യും. ഇല്ലെങ്കിൽ ഒഴിച്ചിടുക.',
        run: (d) => d.type(field(details(d.page), 'Tax Number'), '32ABCDE1234F1Z5'),
      },
      { en: 'Click Save Location Details. Thank you for watching.', ml: 'Save Location Details ക്ലിക്ക് ചെയ്യുക. കണ്ടതിന് നന്ദി.', run: (d) => save(d) },
    ],
  },
  {
    id: 'check-in-out-times',
    module: MODULE,
    category: CATEGORY,
    order: 3,
    title: 'How to Set Standard Check-in and Check-out Times',
    titleMl: 'സാധാരണ ചെക്ക്-ഇൻ, ചെക്ക്-ഔട്ട് സമയങ്ങൾ നൽകുന്ന വിധം',
    description: 'Set the standard check-in and check-out times used for new bookings and late check-out hours.',
    descriptionMl: 'പുതിയ ബുക്കിംഗുകൾക്കും വൈകിയുള്ള ചെക്ക്-ഔട്ട് മണിക്കൂറുകൾക്കും ഉപയോഗിക്കുന്ന സാധാരണ ചെക്ക്-ഇൻ, ചെക്ക്-ഔട്ട് സമയങ്ങൾ നൽകുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to set your standard check-in and check-out times.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. നിങ്ങളുടെ സാധാരണ ചെക്ക്-ഇൻ, ചെക്ക്-ഔട്ട് സമയങ്ങൾ എങ്ങനെ നൽകാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Settings from your account menu, and find Location Details.',
        ml: 'അക്കൗണ്ട് മെനുവിൽ നിന്ന് Settings തുറന്ന് Location Details കണ്ടെത്തുക.',
        run: async (d, demo) => {
          await openSettings(d, demo.users.ADMIN.name);
          await d.keepThumbnail();
        },
      },
      {
        en: 'Standard Check-in Time is when rooms are ready for arriving guests, for example two in the afternoon.',
        ml: 'എത്തുന്ന അതിഥികൾക്കായി റൂമുകൾ തയ്യാറാകുന്ന സമയമാണ് Standard Check-in Time, ഉദാഹരണത്തിന് ഉച്ചയ്ക്ക് രണ്ട് മണി.',
        run: async (d) => {
          await d.click(field(details(d.page), 'Standard Check-in Time'));
          await field(details(d.page), 'Standard Check-in Time').fill('13:00');
          await d.wait(800);
        },
      },
      {
        en: 'Standard Check-out Time is when guests should leave. Later than this, extra hours can be charged at check-out.',
        ml: 'അതിഥികൾ പോകേണ്ട സമയമാണ് Standard Check-out Time. ഇതിന് ശേഷമാണെങ്കിൽ ചെക്ക്-ഔട്ട് സമയത്ത് അധിക മണിക്കൂറുകൾക്ക് ചാർജ് ചെയ്യാം.',
        run: async (d) => {
          await d.click(field(details(d.page), 'Standard Check-out Time'));
          await field(details(d.page), 'Standard Check-out Time').fill('11:00');
          await d.wait(800);
        },
      },
      {
        en: 'Click Save Location Details. New reservations and check-ins use these times, and staff can change them for each booking.',
        ml: 'Save Location Details ക്ലിക്ക് ചെയ്യുക. പുതിയ റിസർവേഷനുകളും ചെക്ക്-ഇന്നുകളും ഈ സമയങ്ങൾ ഉപയോഗിക്കും, ഓരോ ബുക്കിംഗിനും ജീവനക്കാർക്ക് ഇവ മാറ്റാം.',
        run: (d) => save(d),
      },
      { en: 'Thank you for watching.', ml: 'കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'google-review-link',
    module: MODULE,
    category: CATEGORY,
    order: 4,
    title: 'How to Add Your Google Review Link',
    titleMl: 'നിങ്ങളുടെ Google റിവ്യൂ ലിങ്ക് ചേർക്കുന്ന വിധം',
    description: 'Add your Google review link so it is offered in the bill’s WhatsApp message after check-out.',
    descriptionMl: 'ചെക്ക്-ഔട്ടിന് ശേഷമുള്ള ബില്ലിന്റെ WhatsApp സന്ദേശത്തിൽ വരാനായി നിങ്ങളുടെ Google റിവ്യൂ ലിങ്ക് ചേർക്കുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to ask guests for Google reviews.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. അതിഥികളോട് Google റിവ്യൂ എങ്ങനെ ചോദിക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Settings from your account menu, and find Location Details.',
        ml: 'അക്കൗണ്ട് മെനുവിൽ നിന്ന് Settings തുറന്ന് Location Details കണ്ടെത്തുക.',
        run: async (d, demo) => {
          await openSettings(d, demo.users.ADMIN.name);
          await d.keepThumbnail();
        },
      },
      {
        en: 'Paste your hotel’s Google review link in Google Review Link. You find it in your Google Business Profile. It must start with https.',
        ml: 'നിങ്ങളുടെ ഹോട്ടലിന്റെ Google റിവ്യൂ ലിങ്ക് Google Review Link-ൽ പേസ്റ്റ് ചെയ്യുക. അത് നിങ്ങളുടെ Google Business Profile-ൽ കാണാം. അത് https-ൽ തുടങ്ങണം.',
        run: (d) => d.type(field(details(d.page), 'Google Review Link'), 'https://g.page/r/green-valley-demo/review'),
      },
      { en: 'Click Save Location Details.', ml: 'Save Location Details ക്ലിക്ക് ചെയ്യുക.', run: (d) => save(d) },
      {
        en: 'After check-out, the bill’s WhatsApp message includes the link, when the guest has agreed, so happy guests can review you in one tap.',
        ml: 'ചെക്ക്-ഔട്ടിന് ശേഷം, അതിഥി സമ്മതിച്ചിട്ടുണ്ടെങ്കിൽ, ബില്ലിന്റെ WhatsApp സന്ദേശത്തിൽ ലിങ്ക് ഉണ്ടാകും; അതിനാൽ സന്തോഷമുള്ള അതിഥികൾക്ക് ഒറ്റ ടാപ്പിൽ റിവ്യൂ നൽകാം.',
        run: (d) => d.wait(2800),
      },
      { en: 'Thank you for watching.', ml: 'കണ്ടതിന് നന്ദി.' },
    ],
  },
];
