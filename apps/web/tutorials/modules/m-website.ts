// Module M. Hotel Website Builder (owner request 2026-12-08: "create balance steps videos"), scripted from the real Create
// Website page (busy demo hotel): its twelve sections (hotel information, branding, theme and section order, homepage,
// about, rooms, amenities, gallery, contact, location, social media, SEO), Save Draft, the full-screen preview, Publish,
// the published site, and editing it later. Photos are drawn samples (kit/sample-files.ts).
// English narration only (no Malayalam voice yet).
import type { Locator, Page } from '@playwright/test';
import { callApi } from '../kit/api';
import type { Director } from '../kit/director';
import { samplePhoto } from '../kit/sample-files';
import type { TutorialScript } from '../kit/types';

const MODULE = 'M. Hotel Website Builder';
const CATEGORY = 'hotel-website-builder';
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const main = (page: Page) => page.getByRole('main');
const field = (scope: Locator, label: string) => scope.getByLabel(new RegExp(`^${label}`));
const section = (page: Page, name: string) => main(page).getByRole('region', { name, exact: true });

// Opens Create Website from the side menu.
async function openBuilder(d: Director): Promise<void> {
  await d.click(nav(d.page).getByRole('link', { name: 'Create Website', exact: true }));
  await section(d.page, 'Hotel Information').waitFor();
}

// Save Draft at the top of the page.
async function saveDraft(d: Director): Promise<void> {
  await d.click(main(d.page).getByRole('button', { name: 'Save Draft' }));
  await d.wait(1500);
}

// Publish Website at the top of the page; waits for the "Website Published" box.
async function publish(d: Director): Promise<void> {
  await d.click(main(d.page).getByRole('button', { name: 'Publish Website' }));
  await d.page.getByTestId('website-published').waitFor({ timeout: 30_000 });
}

// The site published off camera, for the videos that start from a live website.
// The draft is saved as filled in from the hotel's details, then published (publishing needs a saved draft).
const published = async (api: Parameters<NonNullable<TutorialScript['prepare']>>[0]) => {
  const view = await callApi<{ slug: string; content: unknown }>(api, 'GET', '/website');
  await callApi(api, 'PUT', '/website', { slug: view.slug, content: view.content });
  await callApi(api, 'POST', '/website/publish');
};

export const website: TutorialScript[] = [
  {
    id: 'open-website-builder',
    module: MODULE,
    category: CATEGORY,
    order: 1,
    title: 'How to Open Create Website',
    titleMl: 'Create Website തുറക്കുന്ന വിധം',
    description: 'Open the website builder, see its sections, and save your work as a draft.',
    descriptionMl: 'വെബ്സൈറ്റ് ബിൽഡർ തുറന്ന് അതിലെ ഭാഗങ്ങൾ കാണുക, നിങ്ങളുടെ ജോലി ഡ്രാഫ്റ്റായി സേവ് ചെയ്യുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to open the builder for your hotel’s own website.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. നിങ്ങളുടെ ഹോട്ടലിന്റെ സ്വന്തം വെബ്സൈറ്റിനുള്ള ബിൽഡർ എങ്ങനെ തുറക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Create Website from the side menu, under Marketing.',
        ml: 'സൈഡ് മെനുവിലെ Marketing-ൽ നിന്ന് Create Website തുറക്കുക.',
        run: async (d) => {
          await openBuilder(d);
          await d.keepThumbnail();
        },
      },
      {
        en: 'Your hotel’s name, rooms, address, and contact details from CloudMyHotel are filled in for you. You only add what is missing.',
        ml: 'CloudMyHotel-ലുള്ള നിങ്ങളുടെ ഹോട്ടലിന്റെ പേര്, റൂമുകൾ, വിലാസം, ബന്ധപ്പെടാനുള്ള വിവരങ്ങൾ എന്നിവ നേരത്തെ പൂരിപ്പിച്ചിട്ടുണ്ട്. ഇല്ലാത്തത് മാത്രം ചേർത്താൽ മതി.',
        run: (d) => d.point(section(d.page, 'Hotel Information'), undefined, 2800),
      },
      {
        en: 'The page has twelve sections, from Hotel Information to SEO. Scroll down to fill them in, one by one.',
        ml: 'Hotel Information മുതൽ SEO വരെ പേജിൽ പന്ത്രണ്ട് ഭാഗങ്ങളുണ്ട്. ഓരോന്നായി പൂരിപ്പിക്കാൻ താഴേക്ക് സ്ക്രോൾ ചെയ്യുക.',
        run: async (d) => {
          await d.page.mouse.wheel(0, 1400);
          await d.wait(1600);
          await d.page.mouse.wheel(0, 1400);
          await d.wait(1600);
          await d.page.mouse.wheel(0, -2800);
          await d.wait(800);
        },
      },
      {
        en: 'Save Draft keeps your work without showing it to visitors. Preview shows the website as visitors will see it. Publish Website puts it online.',
        ml: 'Save Draft സന്ദർശകരെ കാണിക്കാതെ നിങ്ങളുടെ ജോലി സൂക്ഷിക്കുന്നു. സന്ദർശകർ കാണുന്നതുപോലെ Preview വെബ്സൈറ്റ് കാണിക്കുന്നു. Publish Website അത് ഓൺലൈനിൽ ഇടുന്നു.',
        run: async (d) => {
          await d.point(main(d.page).getByRole('button', { name: 'Save Draft' }), 'Save Draft', 1500);
          await d.point(main(d.page).getByRole('button', { name: 'Preview' }).first(), 'Preview', 1200);
          await d.point(main(d.page).getByRole('button', { name: 'Publish Website' }), 'Publish Website', 1200);
        },
      },
      { en: 'Click Save Draft whenever you stop. Thank you for watching.', ml: 'നിർത്തുമ്പോഴെല്ലാം Save Draft ക്ലിക്ക് ചെയ്യുക. കണ്ടതിന് നന്ദി.', run: (d) => saveDraft(d) },
    ],
  },
  {
    id: 'website-design',
    module: MODULE,
    category: CATEGORY,
    order: 2,
    title: 'How to Choose a Website Design',
    titleMl: 'വെബ്സൈറ്റ് ഡിസൈൻ തിരഞ്ഞെടുക്കുന്ന വിധം',
    description: 'Choose your website colours and the order of its sections, and which sections the homepage shows.',
    descriptionMl: 'വെബ്സൈറ്റിന്റെ നിറങ്ങൾ, ഭാഗങ്ങളുടെ ക്രമം, ഹോംപേജിൽ കാണിക്കുന്ന ഭാഗങ്ങൾ എന്നിവ തിരഞ്ഞെടുക്കുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to choose your website’s look.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. നിങ്ങളുടെ വെബ്സൈറ്റിന്റെ രൂപം എങ്ങനെ തിരഞ്ഞെടുക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Create Website from the side menu, and scroll to Theme and Section Order.', ml: 'സൈഡ് മെനുവിൽ നിന്ന് Create Website തുറന്ന് Theme and Section Order വരെ സ്ക്രോൾ ചെയ്യുക.', run: async (d) => {
          await openBuilder(d);
          await d.point(section(d.page, 'Theme & Section Order'), undefined, 1500);
          await d.keepThumbnail();
        } },
      {
        en: 'Website colours sets the theme colour, the icon colours, and the title and text colours. Click a colour to pick a new one. Here, a deep green theme.',
        ml: 'Website colours തീം നിറം, ഐക്കൺ നിറങ്ങൾ, തലക്കെട്ടിന്റെയും എഴുത്തിന്റെയും നിറങ്ങൾ എന്നിവ നിശ്ചയിക്കുന്നു. പുതിയ നിറം എടുക്കാൻ ഒരു നിറത്തിൽ ക്ലിക്ക് ചെയ്യുക. ഇവിടെ കടും പച്ച തീം.',
        run: async (d) => {
          for (const name of ['Theme colour', 'Icon background colour']) {
            const picker = section(d.page, 'Theme & Section Order').getByLabel(name, { exact: true });
            await d.moveTo(picker);
            await picker.fill('#1f5f4a');
            await d.wait(900);
          }
        },
      },
      {
        en: 'Section order sets the order of the sections on your website. Use the arrows to move one up or down. Here, the Gallery moves up.',
        ml: 'Section order നിങ്ങളുടെ വെബ്സൈറ്റിലെ ഭാഗങ്ങളുടെ ക്രമം നിശ്ചയിക്കുന്നു. ഒന്നിനെ മുകളിലേക്കോ താഴേക്കോ നീക്കാൻ ആരോകൾ ഉപയോഗിക്കുക. ഇവിടെ Gallery മുകളിലേക്ക് നീങ്ങുന്നു.',
        run: async (d) => {
          await d.click(section(d.page, 'Theme & Section Order').getByRole('button', { name: 'Move Gallery up' }));
          await d.click(section(d.page, 'Theme & Section Order').getByRole('button', { name: 'Move Gallery up' }));
        },
      },
      {
        en: 'Under Homepage, untick a section to hide it, and change the main button’s text.',
        ml: 'Homepage-ൽ ഒരു ഭാഗം മറയ്ക്കാൻ അത് അൺടിക്ക് ചെയ്യുക, പ്രധാന ബട്ടണിലെ എഴുത്ത് മാറ്റുക.',
        run: async (d) => {
          await d.point(section(d.page, 'Homepage'), undefined, 1600);
          await d.type(field(section(d.page, 'Homepage'), 'Main button text'), 'Book Your Stay');
        },
      },
      {
        en: 'The reset buttons go back to the standard colours and order. Click Save Draft, and use Preview to see the result.',
        ml: 'റീസെറ്റ് ബട്ടണുകൾ സാധാരണ നിറങ്ങളിലേക്കും ക്രമത്തിലേക്കും തിരികെ കൊണ്ടുപോകുന്നു. Save Draft ക്ലിക്ക് ചെയ്ത് ഫലം കാണാൻ Preview ഉപയോഗിക്കുക.',
        run: (d) => saveDraft(d),
      },
      { en: 'You can now give your website your own look. Thank you for watching.', ml: 'ഇനി നിങ്ങളുടെ വെബ്സൈറ്റിന് സ്വന്തം രൂപം നൽകാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'website-details',
    module: MODULE,
    category: CATEGORY,
    order: 3,
    title: 'How to Add Hotel Details to the Website',
    titleMl: 'വെബ്സൈറ്റിൽ ഹോട്ടൽ വിവരങ്ങൾ ചേർക്കുന്ന വിധം',
    description: 'Fill in the hotel name, tagline, description, About Us, contact details, location, social links, and SEO.',
    descriptionMl: 'ഹോട്ടലിന്റെ പേര്, ടാഗ്‌ലൈൻ, വിവരണം, About Us, ബന്ധപ്പെടാനുള്ള വിവരങ്ങൾ, ലൊക്കേഷൻ, സോഷ്യൽ ലിങ്കുകൾ, SEO എന്നിവ പൂരിപ്പിക്കുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to add your hotel’s details to the website.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. നിങ്ങളുടെ ഹോട്ടലിന്റെ വിവരങ്ങൾ വെബ്സൈറ്റിൽ എങ്ങനെ ചേർക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Create Website from the side menu.', ml: 'സൈഡ് മെനുവിൽ നിന്ന് Create Website തുറക്കുക.', run: (d) => openBuilder(d) },
      {
        en: 'Under Hotel Information, check the name, and add a short tagline and a description.',
        ml: 'Hotel Information-ൽ പേര് പരിശോധിച്ച് ഒരു ചെറിയ ടാഗ്‌ലൈനും വിവരണവും ചേർക്കുക.',
        run: async (d) => {
          const info = section(d.page, 'Hotel Information');
          await d.type(field(info, 'Hotel tagline'), 'A quiet stay among the tea hills of Munnar');
          await d.type(field(info, 'Hotel description'), 'Family-run rooms and suites with valley views, ten minutes from Munnar town.');
          await d.keepThumbnail();
        },
      },
      {
        en: 'Under About, tell guests what makes your hotel special.',
        ml: 'About-ൽ നിങ്ങളുടെ ഹോട്ടലിന്റെ പ്രത്യേകത എന്താണെന്ന് അതിഥികളോട് പറയുക.',
        run: async (d) => {
          const about = section(d.page, 'About');
          await d.type(field(about, 'About title'), 'Welcome to Green Valley');
          await d.type(field(about, 'Description'), 'Wake up to mist over the tea gardens, with home-cooked Kerala breakfast.');
        },
      },
      {
        en: 'Under Contact, add the phone and WhatsApp numbers and the email. The main button opens WhatsApp when a WhatsApp number is set.',
        ml: 'Contact-ൽ ഫോൺ, WhatsApp നമ്പറുകളും ഇമെയിലും ചേർക്കുക. WhatsApp നമ്പർ നൽകിയാൽ പ്രധാന ബട്ടൺ WhatsApp തുറക്കും.',
        run: async (d) => {
          const contact = section(d.page, 'Contact');
          await d.type(contact.getByRole('textbox', { name: /^WhatsApp/ }), '94470 12345');
          await d.type(field(contact, 'Email'), 'stay@greenvalley.example');
        },
      },
      {
        en: 'Location has the address and a Google Maps link. Social Media takes the full links to your pages, and SEO sets how you appear in Google.',
        ml: 'Location-ൽ വിലാസവും Google Maps ലിങ്കുമുണ്ട്. Social Media-ൽ നിങ്ങളുടെ പേജുകളുടെ മുഴുവൻ ലിങ്കുകൾ നൽകുക, Google-ൽ നിങ്ങൾ എങ്ങനെ കാണപ്പെടുന്നു എന്ന് SEO നിശ്ചയിക്കുന്നു.',
        run: async (d) => {
          await d.point(section(d.page, 'Location'), undefined, 1400);
          await d.point(section(d.page, 'Social Media'), undefined, 1200);
          await d.point(section(d.page, 'SEO'), undefined, 1200);
        },
      },
      { en: 'Click Save Draft. Thank you for watching.', ml: 'Save Draft ക്ലിക്ക് ചെയ്യുക. കണ്ടതിന് നന്ദി.', run: (d) => saveDraft(d) },
    ],
  },
  {
    id: 'website-images',
    module: MODULE,
    category: CATEGORY,
    order: 4,
    title: 'How to Upload Hotel Images',
    titleMl: 'ഹോട്ടൽ ചിത്രങ്ങൾ അപ്‌ലോഡ് ചെയ്യുന്ന വിധം',
    description: 'Upload your logo, homepage banners, and gallery photos (JPG or PNG, up to 5 MB each).',
    descriptionMl: 'നിങ്ങളുടെ ലോഗോ, ഹോംപേജ് ബാനറുകൾ, ഗാലറി ഫോട്ടോകൾ എന്നിവ അപ്‌ലോഡ് ചെയ്യുക (JPG അല്ലെങ്കിൽ PNG, ഓരോന്നും 5 MB വരെ).',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to add your logo and photos to the website.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. നിങ്ങളുടെ ലോഗോയും ഫോട്ടോകളും വെബ്സൈറ്റിൽ എങ്ങനെ ചേർക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Create Website from the side menu. Logos and banners are under Branding.', ml: 'സൈഡ് മെനുവിൽ നിന്ന് Create Website തുറക്കുക. ലോഗോയും ബാനറുകളും Branding-ലാണ്.', run: async (d) => {
          await openBuilder(d);
          await d.point(section(d.page, 'Branding'), undefined, 1500);
        } },
      {
        en: 'Click Upload Logo, and choose your logo file. A square image of 400 by 400 pixels works best.',
        ml: 'Upload Logo ക്ലിക്ക് ചെയ്ത് നിങ്ങളുടെ ലോഗോ ഫയൽ തിരഞ്ഞെടുക്കുക. 400 ബൈ 400 പിക്സലുള്ള ചതുര ചിത്രമാണ് ഏറ്റവും നല്ലത്.',
        run: async (d) => {
          const branding = section(d.page, 'Branding');
          await d.moveTo(branding.getByRole('button', { name: 'Upload Logo', exact: true }).first());
          await branding.getByLabel('Upload logo (square, 400px X 400px)').setInputFiles(await samplePhoto(d.page, 'Green Valley', 'logo.jpg', 140));
          await d.wait(2500);
          await d.keepThumbnail();
        },
      },
      {
        en: 'Banners are the large pictures at the top of your homepage, shown in turn. Click Upload Banner, and choose one or more photos.',
        ml: 'ഹോംപേജിന്റെ മുകളിൽ മാറിമാറി കാണിക്കുന്ന വലിയ ചിത്രങ്ങളാണ് ബാനറുകൾ. Upload Banner ക്ലിക്ക് ചെയ്ത് ഒന്നോ അതിലധികമോ ഫോട്ടോകൾ തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          const branding = section(d.page, 'Branding');
          await d.moveTo(branding.getByRole('button', { name: 'Upload Banner', exact: true }).first());
          await branding.getByLabel('Upload banners (800px X 400px)').setInputFiles(await samplePhoto(d.page, 'Sunrise over the valley', 'banner.jpg', 30));
          await d.wait(2500);
        },
      },
      {
        en: 'Under Gallery, click Upload Images to add photos of your rooms, restaurant, and views.',
        ml: 'Gallery-ൽ നിങ്ങളുടെ റൂമുകൾ, റെസ്റ്റോറന്റ്, കാഴ്ചകൾ എന്നിവയുടെ ഫോട്ടോകൾ ചേർക്കാൻ Upload Images ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          const gallery = section(d.page, 'Gallery');
          await d.moveTo(gallery.getByRole('button', { name: 'Upload Images', exact: true }).first());
          await gallery
            .getByLabel('Upload gallery images (1200px X 800px)')
            .setInputFiles([await samplePhoto(d.page, 'Garden view', 'garden.jpg', 120), await samplePhoto(d.page, 'Restaurant', 'restaurant.jpg', 20)]);
          await d.wait(3000);
          await d.point(gallery, undefined, 1600);
        },
      },
      { en: 'The photos are saved right away. Click Save Draft, and publish when ready. Thank you for watching.', ml: 'ഫോട്ടോകൾ ഉടൻ സേവ് ആകും. Save Draft ക്ലിക്ക് ചെയ്യുക, തയ്യാറാകുമ്പോൾ പബ്ലിഷ് ചെയ്യുക. കണ്ടതിന് നന്ദി.', run: (d) => saveDraft(d) },
    ],
  },
  {
    id: 'website-rooms',
    module: MODULE,
    category: CATEGORY,
    order: 5,
    title: 'How to Add Room Information',
    titleMl: 'റൂം വിവരങ്ങൾ ചേർക്കുന്ന വിധം',
    description: 'Choose which room types your website shows, and add their photos and details.',
    descriptionMl: 'നിങ്ങളുടെ വെബ്സൈറ്റ് ഏതൊക്കെ റൂം തരങ്ങൾ കാണിക്കണമെന്ന് തിരഞ്ഞെടുത്ത് അവയുടെ ഫോട്ടോകളും വിവരങ്ങളും ചേർക്കുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to show your rooms on the website.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. നിങ്ങളുടെ റൂമുകൾ വെബ്സൈറ്റിൽ എങ്ങനെ കാണിക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Create Website, and scroll to Rooms. Your room types from CloudMyHotel are listed, with their capacity and standard rate. Tick the ones to show.',
        ml: 'Create Website തുറന്ന് Rooms വരെ സ്ക്രോൾ ചെയ്യുക. CloudMyHotel-ലെ നിങ്ങളുടെ റൂം തരങ്ങൾ ശേഷിയും സാധാരണ നിരക്കും സഹിതം ഇവിടെയുണ്ട്. കാണിക്കേണ്ടവ ടിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await openBuilder(d);
          await d.point(section(d.page, 'Rooms'), undefined, 2600);
          await d.keepThumbnail();
        },
      },
      {
        en: 'Click Photos to add pictures of a room type.',
        ml: 'ഒരു റൂം തരത്തിന്റെ ചിത്രങ്ങൾ ചേർക്കാൻ Photos ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          const rooms = section(d.page, 'Rooms');
          await d.moveTo(rooms.getByRole('button', { name: 'Add photos of Deluxe Room' }));
          await rooms.getByLabel('Photos of Deluxe Room').and(d.page.locator('input[type=file]')).setInputFiles(await samplePhoto(d.page, 'Deluxe Room', 'deluxe.jpg', 200));
          await d.wait(2500);
        },
      },
      {
        en: 'Click Edit details to change how the room is described on the website.',
        ml: 'വെബ്സൈറ്റിൽ റൂമിനെ എങ്ങനെ വിവരിക്കുന്നു എന്ന് മാറ്റാൻ Edit details ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(section(d.page, 'Rooms').getByRole('button', { name: 'Edit details of Deluxe Room' }));
          await d.wait(2400);
        },
      },
      { en: 'Prices and capacity come from your room types in CloudMyHotel, so they stay correct. Click Save Draft.', ml: 'വിലയും ശേഷിയും CloudMyHotel-ലെ നിങ്ങളുടെ റൂം തരങ്ങളിൽ നിന്ന് വരുന്നു, അതിനാൽ അവ എപ്പോഴും ശരിയായിരിക്കും. Save Draft ക്ലിക്ക് ചെയ്യുക.', run: (d) => saveDraft(d) },
      { en: 'You can now show your rooms on your website. Thank you for watching.', ml: 'ഇനി നിങ്ങളുടെ റൂമുകൾ വെബ്സൈറ്റിൽ കാണിക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'website-facilities',
    module: MODULE,
    category: CATEGORY,
    order: 6,
    title: 'How to Add Hotel Facilities',
    titleMl: 'ഹോട്ടൽ സൗകര്യങ്ങൾ ചേർക്കുന്ന വിധം',
    description: 'Tick the amenities your hotel offers, or add your own, for the website’s Amenities section.',
    descriptionMl: 'വെബ്സൈറ്റിലെ Amenities ഭാഗത്തിനായി നിങ്ങളുടെ ഹോട്ടൽ നൽകുന്ന സൗകര്യങ്ങൾ ടിക്ക് ചെയ്യുക, അല്ലെങ്കിൽ സ്വന്തമായി ചേർക്കുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to list your hotel’s facilities on the website.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. നിങ്ങളുടെ ഹോട്ടലിലെ സൗകര്യങ്ങൾ വെബ്സൈറ്റിൽ എങ്ങനെ ചേർക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Create Website, and scroll to Amenities. The highlighted ones are shown on your website.',
        ml: 'Create Website തുറന്ന് Amenities വരെ സ്ക്രോൾ ചെയ്യുക. ഹൈലൈറ്റ് ചെയ്തവ നിങ്ങളുടെ വെബ്സൈറ്റിൽ കാണിക്കും.',
        run: async (d) => {
          await openBuilder(d);
          await d.point(section(d.page, 'Amenities'), undefined, 2400);
          await d.keepThumbnail();
        },
      },
      {
        en: 'Click an amenity to switch it on or off. Here we add Restaurant, Free parking, and Laundry.',
        ml: 'ഒരു സൗകര്യം ഓണാക്കാനോ ഓഫാക്കാനോ അതിൽ ക്ലിക്ക് ചെയ്യുക. ഇവിടെ Restaurant, Free parking, Laundry എന്നിവ ചേർക്കുന്നു.',
        run: async (d) => {
          const amenities = section(d.page, 'Amenities');
          for (const name of ['Restaurant', 'Free parking', 'Laundry']) await d.click(amenities.getByRole('button', { name, exact: true }));
        },
      },
      {
        en: 'For something not in the list, type it in Add your own, and click Add.',
        ml: 'ലിസ്റ്റിൽ ഇല്ലാത്തതിന് Add your own-ൽ ടൈപ്പ് ചെയ്ത് Add ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          const amenities = section(d.page, 'Amenities');
          await d.type(field(amenities, 'Add your own'), 'Tea garden walks');
          await d.click(amenities.getByRole('button', { name: 'Add', exact: true }));
        },
      },
      { en: 'Click Save Draft. Thank you for watching.', ml: 'Save Draft ക്ലിക്ക് ചെയ്യുക. കണ്ടതിന് നന്ദി.', run: (d) => saveDraft(d) },
    ],
  },
  {
    id: 'website-preview',
    module: MODULE,
    category: CATEGORY,
    order: 7,
    title: 'How to Preview the Website',
    titleMl: 'വെബ്സൈറ്റ് പ്രിവ്യൂ ചെയ്യുന്ന വിധം',
    description: 'See the website exactly as visitors will, before you publish it.',
    descriptionMl: 'പബ്ലിഷ് ചെയ്യുന്നതിന് മുമ്പ് സന്ദർശകർ കാണുന്നതുപോലെ തന്നെ വെബ്സൈറ്റ് കാണുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to preview your website before publishing it.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. പബ്ലിഷ് ചെയ്യുന്നതിന് മുമ്പ് വെബ്സൈറ്റ് എങ്ങനെ പ്രിവ്യൂ ചെയ്യാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Create Website from the side menu, and click Preview at the top.', ml: 'സൈഡ് മെനുവിൽ നിന്ന് Create Website തുറന്ന് മുകളിലെ Preview ക്ലിക്ക് ചെയ്യുക.', run: async (d) => {
          await openBuilder(d);
          await d.click(main(d.page).getByRole('button', { name: 'Preview' }).first());
          await d.page.getByRole('dialog', { name: 'Website preview' }).waitFor();
          await d.wait(1500);
          await d.keepThumbnail();
        } },
      {
        en: 'The preview shows your website full screen, with your changes, even those not published yet.',
        ml: 'ഇനിയും പബ്ലിഷ് ചെയ്യാത്തവ ഉൾപ്പെടെ നിങ്ങളുടെ മാറ്റങ്ങൾ സഹിതം പ്രിവ്യൂ വെബ്സൈറ്റ് ഫുൾ സ്ക്രീനിൽ കാണിക്കുന്നു.',
        run: async (d) => {
          await d.page.mouse.move(640, 400);
          await d.page.mouse.wheel(0, 700);
          await d.wait(1800);
          await d.page.mouse.wheel(0, 700);
          await d.wait(1800);
        },
      },
      {
        en: 'Click Close preview to go back to the builder and change anything you like.',
        ml: 'ബിൽഡറിലേക്ക് തിരികെ പോയി വേണ്ടത് മാറ്റാൻ Close preview ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(d.page.getByRole('dialog', { name: 'Website preview' }).getByRole('button', { name: 'Close preview' }));
        },
      },
      { en: 'On a wide screen, a small live preview is also shown beside the form. Thank you for watching.', ml: 'വലിയ സ്ക്രീനിൽ ഫോമിന് അടുത്തായി ഒരു ചെറിയ ലൈവ് പ്രിവ്യൂവും കാണാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'website-publish',
    module: MODULE,
    category: CATEGORY,
    order: 8,
    title: 'How to Publish the Hotel Website',
    titleMl: 'ഹോട്ടൽ വെബ്സൈറ്റ് പബ്ലിഷ് ചെയ്യുന്ന വിധം',
    description: 'Publish the website so visitors can see it at its address, and unpublish it if needed.',
    descriptionMl: 'സന്ദർശകർക്ക് അതിന്റെ വിലാസത്തിൽ കാണാനായി വെബ്സൈറ്റ് പബ്ലിഷ് ചെയ്യുക, ആവശ്യമെങ്കിൽ അൺപബ്ലിഷ് ചെയ്യുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to put your website online.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. നിങ്ങളുടെ വെബ്സൈറ്റ് എങ്ങനെ ഓൺലൈനിൽ ഇടാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Create Website. Under Branding, the website address is made from your hotel name. You can change it before publishing.',
        ml: 'Create Website തുറക്കുക. Branding-ൽ നിങ്ങളുടെ ഹോട്ടലിന്റെ പേരിൽ നിന്നാണ് വെബ്സൈറ്റ് വിലാസം ഉണ്ടാക്കുന്നത്. പബ്ലിഷ് ചെയ്യുന്നതിന് മുമ്പ് അത് മാറ്റാം.',
        run: async (d) => {
          await openBuilder(d);
          await d.point(field(section(d.page, 'Branding'), 'Website address'), 'Website address', 2600);
        },
      },
      {
        en: 'When everything is ready, click Publish Website.',
        ml: 'എല്ലാം തയ്യാറാകുമ്പോൾ Publish Website ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await publish(d);
          await d.keepThumbnail();
        },
      },
      {
        en: 'Website Published shows your website’s address. Share it with guests, and on your social media.',
        ml: 'Website Published നിങ്ങളുടെ വെബ്സൈറ്റിന്റെ വിലാസം കാണിക്കുന്നു. അത് അതിഥികളുമായും നിങ്ങളുടെ സോഷ്യൽ മീഡിയയിലും പങ്കുവെക്കുക.',
        run: (d) => d.point(d.page.getByTestId('website-published'), undefined, 3000),
      },
      {
        en: 'Unpublish takes the website offline again. Your draft is kept.',
        ml: 'Unpublish വെബ്സൈറ്റിനെ വീണ്ടും ഓഫ്‌ലൈനാക്കുന്നു. നിങ്ങളുടെ ഡ്രാഫ്റ്റ് സൂക്ഷിക്കും.',
        run: (d) => d.point(d.page.getByTestId('website-published').getByRole('button', { name: 'Unpublish' }), 'Unpublish', 2200),
      },
      { en: 'You can now publish your hotel website. Thank you for watching.', ml: 'ഇനി നിങ്ങളുടെ ഹോട്ടൽ വെബ്സൈറ്റ് പബ്ലിഷ് ചെയ്യാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'website-open',
    module: MODULE,
    category: CATEGORY,
    order: 9,
    title: 'How to Open the Published Website',
    titleMl: 'പബ്ലിഷ് ചെയ്ത വെബ്സൈറ്റ് തുറക്കുന്ന വിധം',
    description: 'Open your live website with View Website, and see what visitors see.',
    descriptionMl: 'View Website വഴി നിങ്ങളുടെ ലൈവ് വെബ്സൈറ്റ് തുറന്ന് സന്ദർശകർ കാണുന്നത് കാണുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    prepare: published,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to open your published website.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. പബ്ലിഷ് ചെയ്ത നിങ്ങളുടെ വെബ്സൈറ്റ് എങ്ങനെ തുറക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Create Website. At the top, Website Published shows the address. Click View Website.',
        ml: 'Create Website തുറക്കുക. മുകളിൽ Website Published വിലാസം കാണിക്കുന്നു. View Website ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await openBuilder(d);
          const box = d.page.getByTestId('website-published');
          const link = box.getByRole('link', { name: 'View Website' });
          await d.moveTo(link);
          await d.wait(600);
          await d.page.goto((await link.getAttribute('href'))!);
          await d.page.waitForLoadState('networkidle');
          await d.keepThumbnail();
        },
      },
      {
        en: 'This is your website, as visitors see it, on a computer or a phone. It opens in a new tab.',
        ml: 'കമ്പ്യൂട്ടറിലോ ഫോണിലോ സന്ദർശകർ കാണുന്നതുപോലെയുള്ള നിങ്ങളുടെ വെബ്സൈറ്റാണിത്. ഇത് പുതിയ ടാബിൽ തുറക്കുന്നു.',
        run: async (d) => {
          await d.page.mouse.move(640, 400);
          await d.page.mouse.wheel(0, 700);
          await d.wait(2000);
          await d.page.mouse.wheel(0, 700);
          await d.wait(2000);
        },
      },
      { en: 'The main button lets guests contact you to book, on WhatsApp or by phone.', ml: 'പ്രധാന ബട്ടൺ വഴി ബുക്ക് ചെയ്യാൻ അതിഥികൾക്ക് WhatsApp-ലോ ഫോണിലോ നിങ്ങളെ ബന്ധപ്പെടാം.', run: (d) => d.wait(2200) },
      { en: 'Share the address with your guests. Thank you for watching.', ml: 'വിലാസം നിങ്ങളുടെ അതിഥികളുമായി പങ്കുവെക്കുക. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'website-edit',
    module: MODULE,
    category: CATEGORY,
    order: 10,
    title: 'How to Edit a Published Website',
    titleMl: 'പബ്ലിഷ് ചെയ്ത വെബ്സൈറ്റ് മാറ്റുന്ന വിധം',
    description: 'Change a published website, save the draft, check it in Preview, and publish again to show the changes.',
    descriptionMl: 'പബ്ലിഷ് ചെയ്ത വെബ്സൈറ്റ് മാറ്റുക, ഡ്രാഫ്റ്റ് സേവ് ചെയ്യുക, Preview-ൽ പരിശോധിക്കുക, മാറ്റങ്ങൾ കാണിക്കാൻ വീണ്ടും പബ്ലിഷ് ചെയ്യുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    prepare: published,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to change your website after it is published.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. പബ്ലിഷ് ചെയ്ത ശേഷം നിങ്ങളുടെ വെബ്സൈറ്റ് എങ്ങനെ മാറ്റാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Create Website. Click Edit Website, or simply change any section.',
        ml: 'Create Website തുറക്കുക. Edit Website ക്ലിക്ക് ചെയ്യുക, അല്ലെങ്കിൽ ഏതെങ്കിലും ഭാഗം നേരിട്ട് മാറ്റുക.',
        run: async (d) => {
          await openBuilder(d);
          await d.click(d.page.getByTestId('website-published').getByRole('button', { name: 'Edit Website' }));
          await d.keepThumbnail();
        },
      },
      {
        en: 'Here, we change the tagline.',
        ml: 'ഇവിടെ നമ്മൾ ടാഗ്‌ലൈൻ മാറ്റുന്നു.',
        run: (d) => d.type(field(section(d.page, 'Hotel Information'), 'Hotel tagline'), 'Monsoon offer: stay three nights, pay for two'),
      },
      {
        en: 'A note says you have changes that visitors do not see yet. Click Save Draft to keep them.',
        ml: 'സന്ദർശകർ ഇനിയും കാണാത്ത മാറ്റങ്ങൾ ഉണ്ടെന്ന് ഒരു കുറിപ്പ് പറയുന്നു. അവ സൂക്ഷിക്കാൻ Save Draft ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await saveDraft(d);
          await d.point(d.page.getByTestId('website-published'), undefined, 2200);
        },
      },
      {
        en: 'Click Publish Website again. Visitors now see the new tagline.',
        ml: 'വീണ്ടും Publish Website ക്ലിക്ക് ചെയ്യുക. സന്ദർശകർ ഇപ്പോൾ പുതിയ ടാഗ്‌ലൈൻ കാണും.',
        run: (d) => publish(d),
      },
      { en: 'You can now keep your website up to date. Thank you for watching.', ml: 'ഇനി നിങ്ങളുടെ വെബ്സൈറ്റ് എപ്പോഴും പുതുക്കി സൂക്ഷിക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
];
