// Module A. Getting Started (owner request 2026-12-05), scripted from the real screens (tutorials/explore.spec.ts):
// signing in, finding your way around, favourites, the account menu, changing the password, and the subscription page.
// The Malayalam lines say the same as the English ones; button and page names stay in English, as on screen.
import type { Locator, Page } from '@playwright/test';
import type { Director } from '../kit/director';
import type { TutorialScript } from '../kit/types';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const banner = (page: Page) => page.getByRole('banner');

// Opens the account menu if it is closed and returns it.
async function accountMenu(d: Director, name: string): Promise<Locator> {
  const menu = d.page.getByRole('menu', { name: 'Account' });
  if (!(await menu.isVisible())) await d.click(banner(d.page).getByRole('button', { name: new RegExp(name) }));
  await menu.waitFor();
  return menu;
}

export const gettingStarted: TutorialScript[] = [
  {
    id: 'sign-in',
    module: 'A. Getting Started',
    category: 'getting-started',
    order: 1,
    title: 'How to Sign In to CloudMyHotel',
    titleMl: 'CloudMyHotel-ൽ സൈൻ ഇൻ ചെയ്യുന്ന വിധം',
    description: 'Choose your role, enter your email address and password, and open your hotel’s dashboard.',
    descriptionMl: 'നിങ്ങളുടെ റോൾ തിരഞ്ഞെടുത്ത്, ഇമെയിലും പാസ്‌വേഡും നൽകി ഹോട്ടലിന്റെ ഡാഷ്‌ബോർഡ് തുറക്കുക.',
    role: 'ADMIN',
    signedIn: false,
    start: '/login',
    steps: [
      {
        en: 'Welcome to CloudMyHotel. In this video, you will learn how to sign in as a business user.',
        ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു ബിസിനസ് യൂസറായി എങ്ങനെ സൈൻ ഇൻ ചെയ്യാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.',
      },
      {
        en: 'Open the CloudMyHotel sign-in page in your web browser. A window asks you to choose your role.',
        ml: 'വെബ് ബ്രൗസറിൽ CloudMyHotel സൈൻ ഇൻ പേജ് തുറക്കുക. നിങ്ങളുടെ റോൾ തിരഞ്ഞെടുക്കാൻ ഒരു വിൻഡോ വരും.',
        run: (d) => d.point(d.page.getByRole('list', { name: 'Choose how you sign in' }), 'Choose your role'),
      },
      {
        en: 'Admins choose Admin, managers choose Manager, and front desk staff choose Receptionist. We will sign in as an Admin.',
        ml: 'അഡ്മിൻ ആണെങ്കിൽ Admin, മാനേജർ ആണെങ്കിൽ Manager, ഫ്രണ്ട് ഡെസ്ക് ജീവനക്കാർ Receptionist തിരഞ്ഞെടുക്കുക. നമ്മൾ ഇവിടെ Admin ആയി സൈൻ ഇൻ ചെയ്യുന്നു.',
        run: async (d) => {
          await d.wait(2500);
          await d.click(d.page.getByRole('link', { name: 'Continue as Admin' }));
          await d.page.getByRole('heading', { name: 'Admin Login' }).waitFor();
        },
      },
      {
        en: 'Type the email address your administrator gave you.',
        ml: 'അഡ്മിനിസ്ട്രേറ്റർ തന്ന ഇമെയിൽ വിലാസം ടൈപ്പ് ചെയ്യുക.',
        run: (d, demo) => d.type(d.page.getByLabel('Email address'), demo.users.ADMIN.email),
      },
      {
        en: 'Then type your password. The eye button shows what you typed, if you need to check it.',
        ml: 'തുടർന്ന് പാസ്‌വേഡ് ടൈപ്പ് ചെയ്യുക. ടൈപ്പ് ചെയ്തത് ശരിയാണോ എന്ന് നോക്കാൻ കണ്ണിന്റെ ബട്ടൺ ഉപയോഗിക്കാം.',
        run: async (d, demo) => {
          await d.type(d.page.getByLabel('Password', { exact: true }), demo.users.ADMIN.password, { secret: true });
          await d.point(d.page.getByRole('button', { name: 'Show password' }), undefined, 1500);
        },
      },
      {
        en: 'Tick Remember me only on your own computer, to stay signed in. On a shared front desk computer, leave it empty.',
        ml: 'സ്വന്തം കമ്പ്യൂട്ടറിൽ മാത്രം Remember me ടിക്ക് ചെയ്യുക. ഫ്രണ്ട് ഡെസ്കിലെ പൊതു കമ്പ്യൂട്ടറിൽ ഇത് ടിക്ക് ചെയ്യരുത്.',
        run: (d) => d.point(d.page.getByText('Remember me', { exact: true }), 'Only on your own computer'),
      },
      {
        en: 'Now choose Sign In.',
        ml: 'ഇനി Sign In ബട്ടണിൽ ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(d.page.getByRole('button', { name: 'Sign In' }));
          await d.page.waitForURL(/\/dashboard$/);
          await d.page.waitForLoadState('networkidle');
        },
      },
      {
        en: 'You are signed in. The dashboard opens, with your hotel name, the page name, and your name at the top.',
        ml: 'നിങ്ങൾ സൈൻ ഇൻ ചെയ്തു. ഡാഷ്‌ബോർഡ് തുറന്നു. മുകളിൽ ഹോട്ടലിന്റെ പേരും പേജിന്റെ പേരും നിങ്ങളുടെ പേരും കാണാം.',
        run: async (d, demo) => {
          await d.point(banner(d.page).getByText(demo.businessName), undefined, 1800);
          await d.keepThumbnail();
        },
      },
      {
        en: 'If you work at more than one location, CloudMyHotel first asks which location to open. If you forget your password, ask your administrator to reset it.',
        ml: 'ഒന്നിലധികം ലൊക്കേഷനുകളിൽ ജോലി ചെയ്യുന്നുണ്ടെങ്കിൽ, ഏത് ലൊക്കേഷൻ തുറക്കണമെന്ന് CloudMyHotel ആദ്യം ചോദിക്കും. പാസ്‌വേഡ് മറന്നാൽ അഡ്മിനിസ്ട്രേറ്ററോട് റീസെറ്റ് ചെയ്യാൻ പറയുക.',
      },
      {
        en: 'For your safety, CloudMyHotel signs you out automatically after some time without activity. That is all. You can now sign in to CloudMyHotel.',
        ml: 'സുരക്ഷയ്ക്കായി, കുറച്ചു സമയം ഉപയോഗിക്കാതിരുന്നാൽ CloudMyHotel തനിയെ സൈൻ ഔട്ട് ചെയ്യും. ഇത്രയേ ഉള്ളൂ. ഇനി നിങ്ങൾക്ക് CloudMyHotel-ൽ സൈൻ ഇൻ ചെയ്യാം.',
      },
    ],
  },
  {
    id: 'find-your-way-around',
    module: 'A. Getting Started',
    category: 'getting-started',
    order: 2,
    title: 'How to Find Your Way Around CloudMyHotel',
    titleMl: 'CloudMyHotel-ൽ പേജുകൾ കണ്ടെത്തുന്ന വിധം',
    description: 'Use the left menu, its sections, and the top bar: zoom, plan, location, reminders, and your account.',
    descriptionMl: 'ഇടതുവശത്തെ മെനു, അതിലെ വിഭാഗങ്ങൾ, മുകളിലെ ബാർ എന്നിവ ഉപയോഗിക്കുന്ന വിധം.',
    role: 'ADMIN',
    start: '/dashboard',
    steps: [
      {
        en: 'In this video, you will learn how to move around CloudMyHotel: the menu on the left and the bar at the top.',
        ml: 'ഈ വീഡിയോയിൽ CloudMyHotel-ൽ എങ്ങനെ പേജുകൾ മാറാമെന്ന് കാണാം: ഇടതുവശത്തെ മെനുവും മുകളിലെ ബാറും.',
      },
      {
        en: 'The menu on the left lists every page you can open. Pages are grouped into sections, such as Overview, Guest Management, Reservations, and Operations.',
        ml: 'ഇടതുവശത്തെ മെനുവിൽ നിങ്ങൾക്ക് തുറക്കാവുന്ന എല്ലാ പേജുകളും ഉണ്ട്. Overview, Guest Management, Reservations, Operations എന്നിങ്ങനെ വിഭാഗങ്ങളായി തിരിച്ചിരിക്കുന്നു.',
        run: async (d) => {
          await d.point(nav(d.page).getByRole('group', { name: 'Overview', exact: true }), undefined, 1400);
          await d.point(nav(d.page).getByRole('group', { name: 'Guest Management', exact: true }), undefined, 1400);
          await d.point(nav(d.page).getByRole('group', { name: 'Reservations', exact: true }), undefined, 1400);
        },
      },
      {
        en: 'You only see the pages your role is allowed to use, so a receptionist sees fewer pages than an admin.',
        ml: 'നിങ്ങളുടെ റോളിന് അനുവാദമുള്ള പേജുകൾ മാത്രമേ കാണൂ. അതുകൊണ്ട് റിസപ്ഷനിസ്റ്റിന് അഡ്മിനേക്കാൾ കുറച്ച് പേജുകളേ കാണൂ.',
      },
      {
        en: 'Choose a section name to close it, and choose it again to open it.',
        ml: 'ഒരു വിഭാഗത്തിന്റെ പേരിൽ ക്ലിക്ക് ചെയ്താൽ അത് അടയും, വീണ്ടും ക്ലിക്ക് ചെയ്താൽ തുറക്കും.',
        run: async (d) => {
          const section = nav(d.page).getByRole('button', { name: 'Reservations', exact: true });
          await d.click(section);
          await d.wait(900);
          await d.click(section);
        },
      },
      {
        en: 'Choose a page to open it. For example, Guests. The open page is highlighted in the menu, and its name is shown at the top.',
        ml: 'ഒരു പേജ് തുറക്കാൻ അതിൽ ക്ലിക്ക് ചെയ്യുക. ഉദാഹരണത്തിന് Guests. തുറന്ന പേജ് മെനുവിൽ ഹൈലൈറ്റ് ചെയ്തിരിക്കും, അതിന്റെ പേര് മുകളിൽ കാണാം.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Guests', exact: true }));
          await d.page.waitForURL(/\/guests$/);
          await d.page.waitForLoadState('networkidle');
          await d.point(banner(d.page).getByText('Guests', { exact: true }).first(), undefined, 1500);
        },
      },
      {
        en: 'This small round button hides the menu to give you more room. Choose it again to bring the menu back.',
        ml: 'ഈ ചെറിയ വട്ടത്തിലുള്ള ബട്ടൺ മെനു മറയ്ക്കും, പേജിന് കൂടുതൽ സ്ഥലം കിട്ടും. വീണ്ടും ക്ലിക്ക് ചെയ്താൽ മെനു തിരികെ വരും.',
        run: async (d) => {
          const toggle = d.page.getByRole('button', { name: 'Toggle sidebar' });
          await d.click(toggle);
          await d.wait(1200);
          await d.click(toggle);
        },
      },
      {
        en: 'At the top, the zoom buttons make everything larger or smaller. The middle button puts it back to one hundred percent.',
        ml: 'മുകളിലുള്ള സൂം ബട്ടണുകൾ ഉപയോഗിച്ച് എല്ലാം വലുതാക്കുകയോ ചെറുതാക്കുകയോ ചെയ്യാം. നടുവിലെ ബട്ടൺ നൂറ് ശതമാനത്തിലേക്ക് തിരികെ കൊണ്ടുവരും.',
        run: (d) => d.point(d.page.getByRole('group', { name: 'Zoom' }), 'Zoom'),
      },
      {
        en: 'The green label shows until when your CloudMyHotel plan is active. Next to it is the location you are working in.',
        ml: 'പച്ച ലേബലിൽ നിങ്ങളുടെ CloudMyHotel പ്ലാൻ എന്നുവരെ ആക്ടീവ് ആണെന്ന് കാണാം. അതിനടുത്ത് നിങ്ങൾ ജോലി ചെയ്യുന്ന ലൊക്കേഷനും.',
        run: async (d, demo) => {
          await d.point(d.page.getByRole('link', { name: /Plan active till/ }), undefined, 1800);
          await d.point(banner(d.page).getByText(demo.location.name), undefined, 1800);
        },
      },
      {
        en: 'The bell on the right edge shows today’s reminders, such as rooms to check out today and enquiry follow-ups that are due.',
        ml: 'വലതുവശത്തെ മണിയുടെ ബട്ടണിൽ ഇന്നത്തെ ഓർമ്മപ്പെടുത്തലുകൾ കാണാം. ഉദാഹരണത്തിന്, ഇന്ന് ചെക്ക്-ഔട്ട് ചെയ്യേണ്ട റൂമുകളും എൻക്വയറി ഫോളോ-അപ്പുകളും.',
        run: (d) => d.point(d.page.getByRole('region', { name: 'Notifications' }), 'Reminders'),
      },
      {
        en: 'Your name at the top right opens your account menu, with settings, your password, the theme, and Log out. It has its own video.',
        ml: 'മുകളിൽ വലതുവശത്തുള്ള നിങ്ങളുടെ പേരിൽ ക്ലിക്ക് ചെയ്താൽ അക്കൗണ്ട് മെനു തുറക്കും. അതിനെക്കുറിച്ച് വേറെ വീഡിയോ ഉണ്ട്.',
        run: async (d, demo) => {
          await d.point(banner(d.page).getByRole('button', { name: new RegExp(demo.users.ADMIN.name) }), undefined, 2000);
          await d.keepThumbnail();
        },
      },
      {
        en: 'Now you know your way around CloudMyHotel: open a section, choose a page, and use the top bar.',
        ml: 'ഇപ്പോൾ CloudMyHotel-ൽ പേജുകൾ എങ്ങനെ കണ്ടെത്താമെന്ന് മനസ്സിലായി: വിഭാഗം തുറക്കുക, പേജ് തിരഞ്ഞെടുക്കുക, മുകളിലെ ബാർ ഉപയോഗിക്കുക.',
      },
    ],
  },
  {
    id: 'favourite-pages',
    module: 'A. Getting Started',
    category: 'getting-started',
    order: 3,
    title: 'How to Keep Your Favourite Pages at the Top of the Menu',
    titleMl: 'ഇഷ്ടപ്പെട്ട പേജുകൾ മെനുവിന്റെ മുകളിൽ വയ്ക്കുന്ന വിധം',
    description: 'Star the pages you use most so they appear in a Favourites section right below the Dashboard.',
    descriptionMl: 'കൂടുതൽ ഉപയോഗിക്കുന്ന പേജുകൾക്ക് സ്റ്റാർ നൽകിയാൽ അവ ഡാഷ്‌ബോർഡിന് താഴെ Favourites വിഭാഗത്തിൽ വരും.',
    role: 'RECEPTIONIST',
    start: '/dashboard',
    steps: [
      {
        en: 'In this video, you will learn how to keep the pages you use most at the top of the menu.',
        ml: 'ഏറ്റവും കൂടുതൽ ഉപയോഗിക്കുന്ന പേജുകൾ മെനുവിന്റെ മുകളിൽ എങ്ങനെ വയ്ക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.',
      },
      {
        en: 'Move the pointer over a page in the menu, for example Guests. A star appears next to it.',
        ml: 'മെനുവിലെ ഒരു പേജിന് മുകളിൽ മൗസ് കൊണ്ടുവരുക, ഉദാഹരണത്തിന് Guests. അതിനടുത്ത് ഒരു സ്റ്റാർ കാണാം.',
        run: async (d) => {
          await d.moveTo(nav(d.page).getByRole('link', { name: 'Guests', exact: true }));
          await d.wait(500);
          await d.point(nav(d.page).getByRole('button', { name: 'Star Guests', exact: true }), 'Star', 1800);
        },
      },
      {
        en: 'Choose the star. Guests moves to a new Favourites section, right below the Dashboard.',
        ml: 'സ്റ്റാറിൽ ക്ലിക്ക് ചെയ്യുക. Guests ഡാഷ്‌ബോർഡിന് താഴെയുള്ള പുതിയ Favourites വിഭാഗത്തിലേക്ക് മാറും.',
        run: async (d) => {
          await d.moveTo(nav(d.page).getByRole('link', { name: 'Guests', exact: true }));
          await d.click(nav(d.page).getByRole('button', { name: 'Star Guests', exact: true }));
          await d.wait(600);
          await d.point(nav(d.page).getByRole('group', { name: 'Favourites', exact: true }), 'Favourites', 1800);
        },
      },
      {
        en: 'Add more pages the same way. Here we add Check-out.',
        ml: 'ഇതേ രീതിയിൽ കൂടുതൽ പേജുകൾ ചേർക്കാം. ഇവിടെ നമ്മൾ Check-out ചേർക്കുന്നു.',
        run: async (d) => {
          await d.moveTo(nav(d.page).getByRole('link', { name: 'Check-out', exact: true }));
          await d.click(nav(d.page).getByRole('button', { name: 'Star Check-out', exact: true }));
          await d.wait(600);
          await d.keepThumbnail();
        },
      },
      {
        en: 'Your favourites are saved to your own account, so they are there every time you sign in, on any computer.',
        ml: 'ഫേവറിറ്റുകൾ നിങ്ങളുടെ അക്കൗണ്ടിൽ സേവ് ആകും. ഏത് കമ്പ്യൂട്ടറിൽ സൈൻ ഇൻ ചെയ്താലും അവ അവിടെ ഉണ്ടാകും.',
        run: (d) => d.point(nav(d.page).getByRole('group', { name: 'Favourites', exact: true }), undefined, 2200),
      },
      {
        en: 'To remove a favourite, move the pointer over it and choose the filled star again. The page goes back to its own section.',
        ml: 'ഒരു ഫേവറിറ്റ് മാറ്റാൻ, അതിന് മുകളിൽ മൗസ് കൊണ്ടുവന്ന് നിറമുള്ള സ്റ്റാറിൽ വീണ്ടും ക്ലിക്ക് ചെയ്യുക. പേജ് അതിന്റെ പഴയ വിഭാഗത്തിലേക്ക് തിരികെ പോകും.',
        run: async (d) => {
          await d.moveTo(nav(d.page).getByRole('link', { name: 'Check-out', exact: true }));
          await d.click(nav(d.page).getByRole('button', { name: 'Unstar Check-out', exact: true }));
          await d.wait(600);
        },
      },
      {
        en: 'That is all. Star the pages you use every day, and they are always one click away.',
        ml: 'ഇത്രയേ ഉള്ളൂ. ദിവസവും ഉപയോഗിക്കുന്ന പേജുകൾക്ക് സ്റ്റാർ നൽകിയാൽ അവ എപ്പോഴും ഒരു ക്ലിക്ക് അകലെ ഉണ്ടാകും.',
      },
    ],
  },
  {
    id: 'account-menu-and-theme',
    module: 'A. Getting Started',
    category: 'getting-started',
    order: 4,
    title: 'How to Use Your Account Menu, Change the Theme, and Log Out',
    titleMl: 'അക്കൗണ്ട് മെനു, തീം മാറ്റൽ, ലോഗ് ഔട്ട്',
    description: 'Open your account menu, switch between light and dark mode and the Modern and Classic themes, and log out safely.',
    descriptionMl: 'അക്കൗണ്ട് മെനു തുറക്കുക, ലൈറ്റ്/ഡാർക്ക് മോഡും Modern/Classic തീമും മാറ്റുക, സുരക്ഷിതമായി ലോഗ് ഔട്ട് ചെയ്യുക.',
    role: 'MANAGER',
    start: '/dashboard',
    steps: [
      {
        en: 'In this video, you will learn how to use your account menu: change how CloudMyHotel looks, and log out.',
        ml: 'ഈ വീഡിയോയിൽ അക്കൗണ്ട് മെനു ഉപയോഗിക്കുന്ന വിധം കാണാം: CloudMyHotel-ന്റെ രൂപം മാറ്റാനും ലോഗ് ഔട്ട് ചെയ്യാനും.',
      },
      {
        en: 'Choose your name at the top right. The menu shows your email address, your role, and your hotel.',
        ml: 'മുകളിൽ വലതുവശത്തുള്ള നിങ്ങളുടെ പേരിൽ ക്ലിക്ക് ചെയ്യുക. മെനുവിൽ നിങ്ങളുടെ ഇമെയിൽ, റോൾ, ഹോട്ടൽ എന്നിവ കാണാം.',
        run: async (d, demo) => {
          const menu = await accountMenu(d, demo.users.MANAGER.name);
          await d.point(menu.getByText(demo.users.MANAGER.email), undefined, 1800);
        },
      },
      {
        en: 'Mode switches between a light and a dark screen. Dark mode is easier on the eyes at night.',
        ml: 'Mode ഉപയോഗിച്ച് ലൈറ്റ്, ഡാർക്ക് സ്ക്രീനുകൾക്കിടയിൽ മാറാം. രാത്രിയിൽ ഡാർക്ക് മോഡ് കണ്ണിന് കൂടുതൽ സുഖകരമാണ്.',
        run: async (d, demo) => {
          const menu = await accountMenu(d, demo.users.MANAGER.name);
          await d.click(menu.getByRole('menuitemradio', { name: 'Dark theme' }));
          await d.wait(1500);
          const again = await accountMenu(d, demo.users.MANAGER.name);
          await d.click(again.getByRole('menuitemradio', { name: 'Light theme' }));
        },
      },
      {
        en: 'Theme switches between Modern, with colourful cards, and Classic, a simpler blue layout. Choose the one you like. Your choice is remembered.',
        ml: 'Theme ഉപയോഗിച്ച് നിറമുള്ള കാർഡുകളുള്ള Modern, ലളിതമായ നീല നിറത്തിലുള്ള Classic എന്നിവയ്ക്കിടയിൽ മാറാം. ഇഷ്ടമുള്ളത് തിരഞ്ഞെടുക്കുക. നിങ്ങളുടെ തിരഞ്ഞെടുപ്പ് ഓർത്തുവയ്ക്കും.',
        run: async (d, demo) => {
          const menu = await accountMenu(d, demo.users.MANAGER.name);
          await d.click(menu.getByRole('menuitemradio', { name: 'Classic theme' }));
          await d.wait(1800);
          await d.keepThumbnail();
          const again = await accountMenu(d, demo.users.MANAGER.name);
          await d.click(again.getByRole('menuitemradio', { name: 'Modern theme' }));
        },
      },
      {
        en: 'Settings and Change password are also here. Each has its own video.',
        ml: 'Settings, Change password എന്നിവയും ഇവിടെയുണ്ട്. അവയ്ക്ക് വേറെ വീഡിയോകൾ ഉണ്ട്.',
        run: async (d, demo) => {
          const menu = await accountMenu(d, demo.users.MANAGER.name);
          await d.point(menu.getByRole('menuitem', { name: 'Settings' }), undefined, 1300);
          await d.point(menu.getByRole('menuitem', { name: 'Change password' }), undefined, 1300);
        },
      },
      {
        en: 'When you finish your shift, choose Log out, especially on a shared computer. The sign-in page opens again.',
        ml: 'ഷിഫ്റ്റ് കഴിയുമ്പോൾ, പ്രത്യേകിച്ച് പൊതു കമ്പ്യൂട്ടറിൽ, Log out ക്ലിക്ക് ചെയ്യുക. സൈൻ ഇൻ പേജ് വീണ്ടും തുറക്കും.',
        run: async (d, demo) => {
          const menu = await accountMenu(d, demo.users.MANAGER.name);
          await d.click(menu.getByRole('menuitem', { name: 'Log out' }));
          await d.page.waitForURL(/\/login/);
          await d.page.waitForLoadState('networkidle');
        },
      },
      {
        en: 'That is all. You can now change how CloudMyHotel looks and log out safely.',
        ml: 'ഇത്രയേ ഉള്ളൂ. ഇനി CloudMyHotel-ന്റെ രൂപം മാറ്റാനും സുരക്ഷിതമായി ലോഗ് ഔട്ട് ചെയ്യാനും അറിയാം.',
      },
    ],
  },
  {
    id: 'change-password',
    module: 'A. Getting Started',
    category: 'getting-started',
    order: 5,
    title: 'How to Change Your Password',
    titleMl: 'പാസ്‌വേഡ് മാറ്റുന്ന വിധം',
    description: 'Change your own password from the account menu; other devices are signed out for safety.',
    descriptionMl: 'അക്കൗണ്ട് മെനുവിൽ നിന്ന് സ്വന്തം പാസ്‌വേഡ് മാറ്റുക; സുരക്ഷയ്ക്കായി മറ്റ് ഡിവൈസുകൾ സൈൻ ഔട്ട് ആകും.',
    role: 'RECEPTIONIST',
    start: '/dashboard',
    steps: [
      {
        en: 'In this video, you will learn how to change your own password.',
        ml: 'സ്വന്തം പാസ്‌വേഡ് എങ്ങനെ മാറ്റാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.',
      },
      {
        en: 'Choose your name at the top right, then choose Change password.',
        ml: 'മുകളിൽ വലതുവശത്തുള്ള നിങ്ങളുടെ പേരിൽ ക്ലിക്ക് ചെയ്ത്, Change password തിരഞ്ഞെടുക്കുക.',
        run: async (d, demo) => {
          const menu = await accountMenu(d, demo.users.RECEPTIONIST.name);
          await d.click(menu.getByRole('menuitem', { name: 'Change password' }));
          await d.page.waitForURL(/\/change-password$/);
          await d.page.waitForLoadState('networkidle');
        },
      },
      {
        en: 'First, type the password you use now.',
        ml: 'ആദ്യം ഇപ്പോൾ ഉപയോഗിക്കുന്ന പാസ്‌വേഡ് ടൈപ്പ് ചെയ്യുക.',
        run: (d, demo) => d.type(d.page.getByLabel('Current Password'), demo.users.RECEPTIONIST.password, { secret: true }),
      },
      {
        en: 'Then type your new password. It needs at least twelve characters, must not be a common password, and must not contain your name or email address.',
        ml: 'തുടർന്ന് പുതിയ പാസ്‌വേഡ് ടൈപ്പ് ചെയ്യുക. കുറഞ്ഞത് പന്ത്രണ്ട് അക്ഷരങ്ങൾ വേണം. സാധാരണ പാസ്‌വേഡുകളോ നിങ്ങളുടെ പേരോ ഇമെയിലോ അതിൽ ഉണ്ടാകരുത്.',
        run: async (d) => {
          await d.type(d.page.getByLabel(/^New Password/), 'Tea-Garden-Sunrise-2026', { secret: true });
          await d.point(d.page.getByText('At least 12 characters', { exact: false }), undefined, 2200);
        },
      },
      {
        en: 'Type the new password once more to confirm it, and choose Save Changes.',
        ml: 'സ്ഥിരീകരിക്കാൻ പുതിയ പാസ്‌വേഡ് ഒരിക്കൽ കൂടി ടൈപ്പ് ചെയ്ത്, Save Changes ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.type(d.page.getByLabel('Confirm New Password'), 'Tea-Garden-Sunrise-2026', { secret: true });
          await d.click(d.page.getByRole('button', { name: 'Save Changes' }));
        },
      },
      {
        en: 'The password is changed, and the dashboard opens again. For your safety, CloudMyHotel signs you out on your other devices, and you stay signed in here.',
        ml: 'പാസ്‌വേഡ് മാറ്റി, ഡാഷ്‌ബോർഡ് വീണ്ടും തുറന്നു. സുരക്ഷയ്ക്കായി മറ്റ് ഡിവൈസുകളിൽ നിന്ന് CloudMyHotel സൈൻ ഔട്ട് ചെയ്യും, ഇവിടെ നിങ്ങൾ സൈൻ ഇൻ ആയി തുടരും.',
        run: async (d) => {
          // After saving, CloudMyHotel returns to the dashboard and shows the confirmation (a toast, shown as it is).
          await d.page.waitForURL(/\/dashboard$/);
          await d.page.getByText('Password changed. Other devices were signed out.').first().waitFor();
          await d.keepThumbnail();
        },
      },
      {
        en: 'Never share your password. If you forget it, ask your administrator to reset it. That is all.',
        ml: 'പാസ്‌വേഡ് ആരുമായും പങ്കുവയ്ക്കരുത്. മറന്നുപോയാൽ അഡ്മിനിസ്ട്രേറ്ററോട് റീസെറ്റ് ചെയ്യാൻ പറയുക. ഇത്രയേ ഉള്ളൂ.',
      },
    ],
  },
  {
    id: 'subscription-details',
    module: 'A. Getting Started',
    category: 'subscription-and-account-access',
    order: 1,
    title: 'How to Check Your CloudMyHotel Subscription',
    titleMl: 'CloudMyHotel സബ്‌സ്‌ക്രിപ്‌ഷൻ പരിശോധിക്കുന്ന വിധം',
    description: 'See until when your plan is active, what has been paid, and the subscription and payment history.',
    descriptionMl: 'പ്ലാൻ എന്നുവരെ ആക്ടീവ് ആണ്, എത്ര പണം അടച്ചു, സബ്‌സ്‌ക്രിപ്‌ഷൻ, പേയ്‌മെന്റ് ചരിത്രം എന്നിവ കാണുക.',
    role: 'ADMIN',
    start: '/dashboard',
    steps: [
      {
        en: 'In this video, you will learn how to check your CloudMyHotel subscription.',
        ml: 'CloudMyHotel സബ്‌സ്‌ക്രിപ്‌ഷൻ എങ്ങനെ പരിശോധിക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.',
      },
      {
        en: 'Choose the green Plan active label at the top, or Subscription in the Reports section of the menu.',
        ml: 'മുകളിലുള്ള പച്ച Plan active ലേബലിൽ, അല്ലെങ്കിൽ മെനുവിലെ Reports വിഭാഗത്തിലുള്ള Subscription-ൽ ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.point(nav(d.page).getByRole('link', { name: 'Subscription', exact: true }), undefined, 1500);
          await d.click(d.page.getByRole('link', { name: /Plan active till/ }));
          await d.page.waitForURL(/\/my-subscription$/);
          await d.page.waitForLoadState('networkidle');
        },
      },
      {
        en: 'At the top you see the status of your plan, the date it ends, and how much has been paid in total.',
        ml: 'മുകളിൽ പ്ലാനിന്റെ സ്റ്റാറ്റസ്, അവസാനിക്കുന്ന തീയതി, ആകെ അടച്ച തുക എന്നിവ കാണാം.',
        run: async (d) => {
          await d.point(d.page.getByText('Current Plan Ends'), undefined, 2000);
          await d.point(d.page.getByText('Total Paid'), undefined, 1500);
          await d.keepThumbnail();
        },
      },
      {
        en: 'Renew before the end date, so your team can keep working without interruption. When the plan ends, CloudMyHotel stops letting your team in until it is renewed.',
        ml: 'തടസ്സമില്ലാതെ ജോലി തുടരാൻ അവസാന തീയതിക്ക് മുമ്പ് പുതുക്കുക. പ്ലാൻ അവസാനിച്ചാൽ, പുതുക്കുന്നതുവരെ ടീമിന് CloudMyHotel ഉപയോഗിക്കാൻ കഴിയില്ല.',
        run: (d) => d.point(d.page.getByText('Renew before this date to avoid interruption'), undefined, 2500),
      },
      {
        en: 'Subscription History lists every plan period, and Payment History lists every payment with its date, amount, and method.',
        ml: 'Subscription History-ൽ എല്ലാ പ്ലാൻ കാലയളവുകളും, Payment History-ൽ തീയതി, തുക, രീതി എന്നിവയോടെ എല്ലാ പേയ്‌മെന്റുകളും കാണാം.',
        run: async (d) => {
          await d.point(d.page.getByRole('table', { name: 'Subscription history' }), 'Subscription History', 2000);
          await d.point(d.page.getByRole('table', { name: 'Payment history' }), 'Payment History', 2000);
        },
      },
      {
        en: 'To renew or change your plan, contact CloudMyHotel support. That is all.',
        ml: 'പ്ലാൻ പുതുക്കാനോ മാറ്റാനോ CloudMyHotel സപ്പോർട്ടുമായി ബന്ധപ്പെടുക. ഇത്രയേ ഉള്ളൂ.',
      },
    ],
  },
];
