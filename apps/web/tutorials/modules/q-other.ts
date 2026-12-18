// Module Q. Other CloudMyHotel features (owner request 2026-12-08: "create balance steps videos"), scripted from the real
// screens (busy demo hotel): the Help Center (tutorials and knowledge base) and the Assets register.
// WhatsApp advertisements need WhatsApp set up for the business by the platform (see planned.ts).
// English narration only (no Malayalam voice yet).
import type { Locator, Page } from '@playwright/test';
import type { Director } from '../kit/director';
import type { TutorialScript } from '../kit/types';

const MODULE = 'Q. Other CloudMyHotel features';
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const main = (page: Page) => page.getByRole('main');
const dialog = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name });
const field = (scope: Locator, label: string) => scope.getByLabel(new RegExp(`^${label}`));

// Opens a page from the side menu and waits for its heading.
async function openMenu(d: Director, link: string, heading = link): Promise<void> {
  await d.click(nav(d.page).getByRole('link', { name: link, exact: true }));
  await d.page.getByRole('heading', { name: heading, level: 1 }).waitFor();
}

export const other: TutorialScript[] = [
  {
    id: 'help-center',
    module: MODULE,
    category: 'getting-started',
    order: 20,
    title: 'How to Use the Help Center',
    titleMl: 'Help Center ഉപയോഗിക്കുന്ന വിധം',
    description: 'Find video tutorials by language, category, and search, play them with subtitles, and read the knowledge base.',
    descriptionMl: 'ഭാഷ, വിഭാഗം, സെർച്ച് എന്നിവ ഉപയോഗിച്ച് വീഡിയോ ട്യൂട്ടോറിയലുകൾ കണ്ടെത്തുക, സബ്ടൈറ്റിലുകളോടെ കാണുക, നോളജ് ബേസ് വായിക്കുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to get help inside CloudMyHotel.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. CloudMyHotel-നുള്ളിൽ തന്നെ സഹായം എങ്ങനെ നേടാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Help Center from the side menu. Tutorials has step-by-step videos like this one.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Help Center തുറക്കുക. Tutorials-ൽ ഇതുപോലുള്ള ഘട്ടം ഘട്ടമായുള്ള വീഡിയോകളുണ്ട്.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Help Center', exact: true }));
          await d.page.getByRole('heading', { name: 'Help Center', level: 1 }).waitFor();
          const tutorials = main(d.page).getByRole('navigation', { name: 'Help Center' }).getByRole('link', { name: 'Tutorials' });
          if (!/tutorials/.test(d.page.url())) await d.click(tutorials);
          await main(d.page).getByRole('searchbox', { name: 'Search tutorials' }).waitFor();
          await d.keepThumbnail();
        },
      },
      {
        en: 'Choose your language, English or Malayalam. Then pick a category, or search for what you want to do.',
        ml: 'നിങ്ങളുടെ ഭാഷ തിരഞ്ഞെടുക്കുക, ഇംഗ്ലീഷ് അല്ലെങ്കിൽ മലയാളം. തുടർന്ന് ഒരു വിഭാഗം എടുക്കുക, അല്ലെങ്കിൽ ചെയ്യേണ്ടത് തിരയുക.',
        run: async (d) => {
          await d.point(main(d.page).getByRole('radiogroup', { name: 'Help Center language' }), undefined, 1600);
          await d.point(main(d.page).getByRole('combobox', { name: 'Category' }), 'Category', 1400);
          await d.type(main(d.page).getByRole('searchbox', { name: 'Search tutorials' }), 'check');
          await d.wait(1200);
        },
      },
      {
        en: 'Click a tutorial to play it. You can pause, jump back or forward ten seconds, and turn on subtitles.',
        ml: 'കാണാൻ ഒരു ട്യൂട്ടോറിയലിൽ ക്ലിക്ക് ചെയ്യുക. നിർത്താനും പത്ത് സെക്കൻഡ് പിന്നോട്ടോ മുന്നോട്ടോ പോകാനും സബ്ടൈറ്റിലുകൾ ഓണാക്കാനും കഴിയും.',
        run: async (d) => {
          const first = main(d.page).getByRole('list', { name: 'Tutorials' }).getByRole('link').first();
          if (await first.count()) {
            await d.click(first);
            await d.wait(2400);
          } else await d.wait(2400);
        },
      },
      {
        en: 'Knowledge Base has short written articles. Open it from the top of the Help Center.',
        ml: 'Knowledge Base-ൽ ചെറിയ എഴുത്ത് ലേഖനങ്ങളുണ്ട്. Help Center-ന്റെ മുകളിൽ നിന്ന് അത് തുറക്കുക.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Help Center', exact: true }));
          await d.click(main(d.page).getByRole('navigation', { name: 'Help Center' }).getByRole('link', { name: 'Knowledge Base' }));
          await d.wait(2000);
        },
      },
      { en: 'Whenever you are stuck, the Help Center is one click away. Thank you for watching.', ml: 'എപ്പോൾ സംശയം വന്നാലും Help Center ഒരു ക്ലിക്ക് അകലെയുണ്ട്. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'assets',
    module: MODULE,
    category: 'billing-and-payments',
    order: 20,
    title: 'How to Keep a Register of Hotel Assets',
    titleMl: 'ഹോട്ടൽ ആസ്തികളുടെ രജിസ്റ്റർ സൂക്ഷിക്കുന്ന വിധം',
    description: 'Record equipment like ACs and TVs with the shop, purchase, warranty, and documents, and watch warranties.',
    descriptionMl: 'AC, TV പോലുള്ള ഉപകരണങ്ങൾ കട, വാങ്ങൽ, വാറന്റി, രേഖകൾ എന്നിവ സഹിതം രേഖപ്പെടുത്തുക, വാറന്റികൾ ശ്രദ്ധിക്കുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to keep a register of your hotel’s equipment.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. നിങ്ങളുടെ ഹോട്ടലിലെ ഉപകരണങ്ങളുടെ രജിസ്റ്റർ എങ്ങനെ സൂക്ഷിക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Assets from the side menu. The counts show all assets, warranties ending soon or expired, and items under repair.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Assets തുറക്കുക. എല്ലാ ആസ്തികളും, ഉടൻ തീരുന്നതോ തീർന്നതോ ആയ വാറന്റികളും, റിപ്പയറിലുള്ള സാധനങ്ങളും എണ്ണങ്ങളിൽ കാണാം.',
        run: async (d) => {
          await openMenu(d, 'Assets');
          await d.keepThumbnail();
          await d.point(main(d.page).getByRole('list', { name: 'Asset counts' }), undefined, 2600);
        },
      },
      {
        en: 'Click Add asset. Choose the kind of item, and type its name and the quantity.',
        ml: 'Add asset ക്ലിക്ക് ചെയ്യുക. സാധനത്തിന്റെ തരം തിരഞ്ഞെടുത്ത് പേരും എണ്ണവും ടൈപ്പ് ചെയ്യുക.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Add asset' }));
          const form = dialog(d.page, 'Add asset');
          await form.waitFor();
          await d.choose(field(form, 'Kind of item'), 'Air conditioner (AC)');
          await d.type(field(form, 'Item name'), 'Split AC 1.5 ton');
          await d.type(field(form, 'Quantity'), '1');
        },
      },
      {
        en: 'Under Purchase and shop, enter the shop’s name, phone, and address, the invoice number, and the purchase date and price.',
        ml: 'Purchase and shop-ൽ കടയുടെ പേര്, ഫോൺ, വിലാസം, ഇൻവോയ്സ് നമ്പർ, വാങ്ങിയ തീയതിയും വിലയും നൽകുക.',
        run: async (d) => {
          const form = dialog(d.page, 'Add asset');
          await d.type(field(form, 'Shop / vendor name'), 'Munnar Electronics');
          await d.type(form.getByRole('textbox', { name: /^Shop \/ vendor phone/ }), '94460 22118');
          await d.type(field(form, 'Shop / vendor address'), 'Main Bazaar, Munnar');
          await d.type(field(form, 'Invoice / bill number'), 'ME-5521');
        },
      },
      {
        en: 'Add the brand, model, serial number, the room or place, and the warranty end date. You can also scan or upload the bill and warranty card.',
        ml: 'ബ്രാൻഡ്, മോഡൽ, സീരിയൽ നമ്പർ, റൂം അല്ലെങ്കിൽ സ്ഥലം, വാറന്റി തീരുന്ന തീയതി എന്നിവ ചേർക്കുക. ബില്ലും വാറന്റി കാർഡും സ്കാൻ ചെയ്യുകയോ അപ്‌ലോഡ് ചെയ്യുകയോ ചെയ്യാം.',
        run: async (d) => {
          const form = dialog(d.page, 'Add asset');
          await d.type(field(form, 'Brand'), 'CoolAir');
          await d.type(field(form, 'Serial number'), 'CA15-889120');
          await d.wait(800);
        },
      },
      {
        en: 'Click Add asset. CloudMyHotel warns you thirty days before a warranty ends, so repairs can be claimed in time.',
        ml: 'Add asset ക്ലിക്ക് ചെയ്യുക. വാറന്റി തീരുന്നതിന് മുപ്പത് ദിവസം മുമ്പ് CloudMyHotel നിങ്ങളെ അറിയിക്കും, അതിനാൽ റിപ്പയറുകൾ സമയത്ത് ക്ലെയിം ചെയ്യാം.',
        run: async (d) => {
          const form = dialog(d.page, 'Add asset');
          await d.click(form.getByRole('button', { name: 'Add asset' }));
          await form.waitFor({ state: 'hidden', timeout: 20_000 }).catch(() => undefined);
          await d.wait(1500);
        },
      },
      { en: 'You can now keep track of your hotel’s equipment. Thank you for watching.', ml: 'ഇനി നിങ്ങളുടെ ഹോട്ടലിലെ ഉപകരണങ്ങൾ ശ്രദ്ധിക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
];
