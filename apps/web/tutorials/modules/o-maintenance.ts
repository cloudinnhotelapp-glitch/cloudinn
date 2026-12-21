// Module O. Maintenance Management (owner request 2026-12-08: "create balance steps videos"), scripted from the real
// Maintenance page (busy demo hotel): registering an issue for a room (kind, complaint, priority, under maintenance), the
// counts, the open and resolved lists, starting work, and resolving it. English narration only (no Malayalam voice yet).
import type { Locator, Page } from '@playwright/test';
import { callApi } from '../kit/api';
import type { Director } from '../kit/director';
import type { TutorialScript } from '../kit/types';

const MODULE = 'O. Maintenance Management';
const CATEGORY = 'maintenance-management';
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const main = (page: Page) => page.getByRole('main');
const field = (scope: Locator, label: string) => scope.getByLabel(new RegExp(`^${label}`));
const registerForm = (page: Page) => main(page).getByRole('form', { name: 'Register issue' });

// Opens Maintenance from the side menu.
async function openMaintenance(d: Director): Promise<void> {
  await d.click(nav(d.page).getByRole('link', { name: 'Maintenance', exact: true }));
  await d.page.getByRole('heading', { name: 'Maintenance', level: 1 }).waitFor();
}

// Opens the Register issue form: the list comes first, and the Register issue button at the top opens the form in a side
// panel (owner request 2026-12-19).
async function openRegister(d: Director): Promise<void> {
  await d.click(main(d.page).getByRole('button', { name: 'Register issue' }));
  await registerForm(d.page).waitFor();
}

// Chooses a room in the Register issue form by its number.
async function chooseRoom(d: Director, room: string): Promise<void> {
  const select = field(registerForm(d.page), 'Room number');
  await d.moveTo(select);
  const option = (await select.locator('option').filter({ hasText: new RegExp(`^\\s*${room} `) }).first().textContent())!.trim();
  await d.choose(select, option);
}

// An air-conditioning issue in room 104, registered off camera.
const acIssue = async (api: Parameters<NonNullable<TutorialScript['prepare']>>[0], demo: Parameters<NonNullable<TutorialScript['prepare']>>[1]) => {
  const roomId = demo.rooms.find((room) => room.roomNumber === '104')!.id;
  await callApi(api, 'POST', '/maintenance/issues', { roomId, category: 'AIR_CONDITIONING', description: 'AC not cooling', priority: 'HIGH', blocksRoom: true });
};

export const maintenance: TutorialScript[] = [
  {
    id: 'add-maintenance',
    module: MODULE,
    category: CATEGORY,
    order: 1,
    title: 'How to Register a Maintenance Complaint',
    titleMl: 'മെയിന്റനൻസ് പരാതി രജിസ്റ്റർ ചെയ്യുന്ന വിധം',
    description: 'Register a repair or complaint for a room, with its kind, description, and priority.',
    descriptionMl: 'ഒരു റൂമിനായി റിപ്പയറോ പരാതിയോ അതിന്റെ തരം, വിവരണം, മുൻഗണന എന്നിവ സഹിതം രജിസ്റ്റർ ചെയ്യുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to register a maintenance complaint.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു മെയിന്റനൻസ് പരാതി എങ്ങനെ രജിസ്റ്റർ ചെയ്യാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Maintenance from the side menu. The counts show open issues, work in progress, rooms under maintenance, and resolved issues.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Maintenance തുറക്കുക. തുറന്ന പ്രശ്നങ്ങൾ, നടന്നുകൊണ്ടിരിക്കുന്ന ജോലി, സർവീസിന് പുറത്തുള്ള റൂമുകൾ, പരിഹരിച്ച പ്രശ്നങ്ങൾ എന്നിവയുടെ എണ്ണം കാണാം.',
        run: async (d) => {
          await openMaintenance(d);
          await d.keepThumbnail();
          await d.point(main(d.page).getByRole('list', { name: 'Maintenance counts' }), undefined, 2600);
        },
      },
      {
        en: 'Click Register issue at the top. Choose the room, and the kind of issue, for example Plumbing.',
        ml: 'മുകളിലെ Register issue ക്ലിക്ക് ചെയ്യുക. റൂമും പ്രശ്നത്തിന്റെ തരവും തിരഞ്ഞെടുക്കുക, ഉദാഹരണത്തിന് Plumbing.',
        run: async (d) => {
          await openRegister(d);
          await chooseRoom(d, '102');
          await d.choose(field(registerForm(d.page), 'Kind of issue'), 'Plumbing');
        },
      },
      { en: 'Describe the complaint, and choose the priority.', ml: 'പരാതി വിവരിച്ച് മുൻഗണന തിരഞ്ഞെടുക്കുക.', run: async (d) => {
          await d.type(field(registerForm(d.page), 'Complaint / issue'), 'Bathroom tap leaking');
          await d.choose(field(registerForm(d.page), 'Priority'), 'High');
        } },
      {
        en: 'Click Register issue. It is listed under Open issues, for the maintenance team.',
        ml: 'Register issue ക്ലിക്ക് ചെയ്യുക. മെയിന്റനൻസ് ടീമിനായി അത് Open issues-ൽ കാണാം.',
        run: async (d) => {
          await d.click(registerForm(d.page).getByRole('button', { name: 'Register issue' }));
          await main(d.page).getByRole('table', { name: 'Open issues' }).waitFor();
          await d.point(main(d.page).getByRole('table', { name: 'Open issues' }), undefined, 2400);
        },
      },
      { en: 'You can now register maintenance complaints. Thank you for watching.', ml: 'ഇനി മെയിന്റനൻസ് പരാതികൾ രജിസ്റ്റർ ചെയ്യാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'maintenance-room',
    module: MODULE,
    category: CATEGORY,
    order: 2,
    title: 'How to Choose the Room and Describe the Problem',
    titleMl: 'റൂം തിരഞ്ഞെടുത്ത് പ്രശ്നം വിവരിക്കുന്ന വിധം',
    description: 'Pick the right room, describe the problem clearly, and put the room under maintenance when it cannot be used.',
    descriptionMl: 'ശരിയായ റൂം തിരഞ്ഞെടുത്ത്, പ്രശ്നം വ്യക്തമായി വിവരിച്ച്, ഉപയോഗിക്കാനാകാത്തപ്പോൾ റൂം സർവീസിന് പുറത്താക്കുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to describe a room’s problem well.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു റൂമിന്റെ പ്രശ്നം എങ്ങനെ നന്നായി വിവരിക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Maintenance, and click Register issue. The Room number list shows each room with its type, and whether a guest is in it or it is under maintenance.',
        ml: 'Maintenance തുറന്ന് Register issue ക്ലിക്ക് ചെയ്യുക. Room number ലിസ്റ്റിൽ ഓരോ റൂമും അതിന്റെ തരവും, അതിൽ അതിഥിയുണ്ടോ സർവീസിന് പുറത്താണോ എന്നതും കാണാം.',
        run: async (d) => {
          await openMaintenance(d);
          await openRegister(d);
          await d.point(field(registerForm(d.page), 'Room number'), 'Room number', 2400);
          await chooseRoom(d, '104');
          await d.keepThumbnail();
        },
      },
      {
        en: 'Choose the kind of issue: plumbing, electrical, air conditioning, furniture, an appliance, or other.',
        ml: 'പ്രശ്നത്തിന്റെ തരം തിരഞ്ഞെടുക്കുക: പ്ലംബിംഗ്, ഇലക്ട്രിക്കൽ, AC, ഫർണിച്ചർ, ഉപകരണം, അല്ലെങ്കിൽ മറ്റുള്ളവ.',
        run: (d) => d.choose(field(registerForm(d.page), 'Kind of issue'), 'Air conditioning'),
      },
      { en: 'Describe what is wrong in a few words, so the technician knows what to bring.', ml: 'എന്താണ് പ്രശ്നമെന്ന് കുറച്ച് വാക്കുകളിൽ വിവരിക്കുക, അപ്പോൾ ടെക്നീഷ്യന് എന്ത് കൊണ്ടുവരണമെന്ന് അറിയാം.', run: (d) => d.type(field(registerForm(d.page), 'Complaint / issue'), 'AC not cooling, makes a loud noise') },
      {
        en: 'If the room cannot be used, tick Put the room under maintenance. It cannot be booked or checked in until the issue is resolved.',
        ml: 'റൂം ഉപയോഗിക്കാനാകില്ലെങ്കിൽ Put the room under maintenance ടിക്ക് ചെയ്യുക. പ്രശ്നം പരിഹരിക്കുന്നതുവരെ അത് ബുക്ക് ചെയ്യാനോ ചെക്ക്-ഇൻ ചെയ്യാനോ കഴിയില്ല.',
        run: (d) => d.click(registerForm(d.page).getByRole('checkbox', { name: /^Put the room under maintenance/ })),
      },
      {
        en: 'Click Register issue. The room now counts as under maintenance.',
        ml: 'Register issue ക്ലിക്ക് ചെയ്യുക. റൂം ഇപ്പോൾ സർവീസിന് പുറത്തായി കണക്കാക്കുന്നു.',
        run: async (d) => {
          await d.click(registerForm(d.page).getByRole('button', { name: 'Register issue' }));
          await main(d.page).getByRole('table', { name: 'Open issues' }).waitFor();
          await d.point(main(d.page).getByRole('list', { name: 'Maintenance counts' }), undefined, 2400);
        },
      },
      { en: 'You can now report room problems clearly. Thank you for watching.', ml: 'ഇനി റൂമിലെ പ്രശ്നങ്ങൾ വ്യക്തമായി അറിയിക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'maintenance-status',
    module: MODULE,
    category: CATEGORY,
    order: 3,
    title: 'How to Update a Complaint’s Status',
    titleMl: 'ഒരു പരാതിയുടെ സ്റ്റാറ്റസ് മാറ്റുന്ന വിധം',
    description: 'Mark that work has started on an issue, then resolve it with a note of what was done.',
    descriptionMl: 'ഒരു പ്രശ്നത്തിൽ ജോലി തുടങ്ങിയതായി അടയാളപ്പെടുത്തുക, തുടർന്ന് ചെയ്ത കാര്യത്തിന്റെ കുറിപ്പോടെ അത് പരിഹരിച്ചതായി രേഖപ്പെടുത്തുക.',
    role: 'RECEPTIONIST',
    scene: 'busy',
    start: '/dashboard',
    prepare: acIssue,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to update a maintenance issue.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു മെയിന്റനൻസ് പ്രശ്നം എങ്ങനെ പുതുക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Maintenance. Open issues lists each issue with its room, kind, priority, and status.',
        ml: 'Maintenance തുറക്കുക. Open issues-ൽ ഓരോ പ്രശ്നവും റൂം, തരം, മുൻഗണന, സ്റ്റാറ്റസ് എന്നിവ സഹിതം കാണാം.',
        run: async (d) => {
          await openMaintenance(d);
          await d.keepThumbnail();
          await d.point(main(d.page).getByRole('table', { name: 'Open issues' }), undefined, 2600);
        },
      },
      {
        en: 'When the technician starts, click Start work. The status changes to In progress.',
        ml: 'ടെക്നീഷ്യൻ ജോലി തുടങ്ങുമ്പോൾ Start work ക്ലിക്ക് ചെയ്യുക. സ്റ്റാറ്റസ് In progress ആയി മാറുന്നു.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Start work on room 104' }));
          await d.wait(1500);
        },
      },
      {
        en: 'When it is fixed, click Resolve. Note what was done, for example gas refilled.',
        ml: 'ശരിയാക്കിയാൽ Resolve ക്ലിക്ക് ചെയ്യുക. എന്താണ് ചെയ്തതെന്ന് എഴുതുക, ഉദാഹരണത്തിന് ഗ്യാസ് നിറച്ചു.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Resolve issue in room 104' }));
          const dialogBox = d.page.getByRole('dialog', { name: 'Resolve issue in room 104?' });
          await dialogBox.waitFor();
          await d.type(field(dialogBox, 'What was done'), 'Gas refilled, filter cleaned');
        },
      },
      {
        en: 'Click Mark resolved. The issue moves to Resolved, and the room is available again.',
        ml: 'Mark resolved ക്ലിക്ക് ചെയ്യുക. പ്രശ്നം Resolved-ലേക്ക് മാറുന്നു, റൂം വീണ്ടും ലഭ്യമാകുന്നു.',
        run: async (d) => {
          const dialogBox = d.page.getByRole('dialog', { name: 'Resolve issue in room 104?' });
          await d.click(dialogBox.getByRole('button', { name: 'Mark resolved' }));
          await dialogBox.waitFor({ state: 'hidden', timeout: 20_000 });
          await d.point(main(d.page).getByRole('list', { name: 'Maintenance counts' }), undefined, 2200);
        },
      },
      { en: 'You can now keep maintenance issues up to date. Thank you for watching.', ml: 'ഇനി മെയിന്റനൻസ് പ്രശ്നങ്ങൾ എപ്പോഴും പുതുക്കി സൂക്ഷിക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'maintenance-track',
    module: MODULE,
    category: CATEGORY,
    order: 4,
    title: 'How to Track Maintenance Work',
    titleMl: 'മെയിന്റനൻസ് ജോലികൾ ശ്രദ്ധിക്കുന്ന വിധം',
    description: 'Follow open and resolved issues with the counts, the tabs, and search.',
    descriptionMl: 'എണ്ണങ്ങൾ, ടാബുകൾ, സെർച്ച് എന്നിവ ഉപയോഗിച്ച് തുറന്നതും പരിഹരിച്ചതുമായ പ്രശ്നങ്ങൾ ശ്രദ്ധിക്കുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    prepare: acIssue,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to keep track of maintenance work.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. മെയിന്റനൻസ് ജോലികൾ എങ്ങനെ ശ്രദ്ധിക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Maintenance. The counts show at a glance what is open, in progress, under maintenance, and resolved.',
        ml: 'Maintenance തുറക്കുക. തുറന്നവ, നടന്നുകൊണ്ടിരിക്കുന്നവ, സർവീസിന് പുറത്തുള്ളവ, പരിഹരിച്ചവ എന്നിവ എണ്ണങ്ങളിൽ ഒറ്റനോട്ടത്തിൽ കാണാം.',
        run: async (d) => {
          await openMaintenance(d);
          await d.keepThumbnail();
          await d.point(main(d.page).getByRole('list', { name: 'Maintenance counts' }), undefined, 2800);
        },
      },
      { en: 'Open issues lists everything still to do, with the most urgent shown clearly.', ml: 'ഇനി ചെയ്യാനുള്ളതെല്ലാം Open issues-ൽ കാണാം, ഏറ്റവും അടിയന്തരമായവ വ്യക്തമായി കാണിക്കുന്നു.', run: (d) => d.point(main(d.page).getByRole('table', { name: 'Open issues' }), undefined, 2600) },
      {
        en: 'Search by room number or issue to find one quickly.',
        ml: 'ഒന്ന് വേഗത്തിൽ കണ്ടെത്താൻ റൂം നമ്പറോ പ്രശ്നമോ കൊണ്ട് തിരയുക.',
        run: async (d) => {
          await d.type(main(d.page).getByRole('textbox', { name: 'Search issues' }), '104');
          await d.wait(1500);
        },
      },
      {
        en: 'The Resolved tab keeps the history of finished work, with what was done.',
        ml: 'പൂർത്തിയായ ജോലികളുടെ ചരിത്രം, ചെയ്ത കാര്യം സഹിതം Resolved ടാബിൽ സൂക്ഷിക്കുന്നു.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('tab', { name: 'Resolved' }));
          await d.wait(1800);
        },
      },
      { en: 'Rooms under maintenance also show on the Dashboard and in Room Availability. Thank you for watching.', ml: 'Maintenance-ലുള്ള റൂമുകൾ ഡാഷ്‌ബോർഡിലും Room Availability-യിലും കാണാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
];
