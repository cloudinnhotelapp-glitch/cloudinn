// Module K. Staff Management (owner request 2026-12-08: "create balance steps videos"), scripted from the real screens
// (busy demo hotel, which has Suresh Kumar, housekeeping staff): Staff Registration (role, department, designation, login,
// edit, deactivate), Staff Permissions per person, Staff Settings (departments, designations, shifts, basic salary),
// Attendance Management and its report, Salary Details and the Salary Report, and Staff Performance in Reports.
// Punching in on the Staff app (camera and location at the hotel) is not recorded (see planned.ts).
// English narration only (no Malayalam voice yet).
import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { callApi } from '../kit/api';
import type { Director } from '../kit/director';
import type { TutorialScript } from '../kit/types';

const MODULE = 'K. Staff Management';
const CATEGORY = 'staff-management';
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const main = (page: Page) => page.getByRole('main');
const dialog = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name });
const field = (scope: Locator, label: string) => scope.getByLabel(new RegExp(`^${label}`));
const form = (page: Page) => main(page).getByRole('form', { name: 'Staff registration form' });
const staffRow = (page: Page, name: string) => main(page).getByRole('table', { name: 'Registered staff' }).getByRole('row').filter({ hasText: name });

// Suresh Kumar in the Housekeeping department as a Room Attendant, with a mobile number, set off camera (the demo
// hotel has no departments, and the form needs one before an edit can be saved).
async function sureshPlaced(api: APIRequestContext): Promise<void> {
  type Departments = { id: string; name: string; designations: { id: string; name: string }[] }[];
  const afterDepartment = await callApi<Departments>(api, 'POST', '/staff-settings/departments', { name: 'Housekeeping' });
  const department = afterDepartment.find((item) => item.name === 'Housekeeping')!;
  const afterDesignation = await callApi<Departments>(api, 'POST', '/staff-settings/designations', { name: 'Room Attendant', departmentId: department.id });
  const designation = afterDesignation.find((item) => item.id === department.id)!.designations.find((item) => item.name === 'Room Attendant')!;
  const people = await callApi<{ id: string; name: string }[]>(api, 'GET', '/staff-accounts');
  const suresh = people.find((person) => person.name === 'Suresh Kumar')!;
  await callApi(api, 'PATCH', `/staff-accounts/${suresh.id}`, { departmentId: department.id, designationId: designation.id, phone: '9447150921' });
}

// Waits until Update has saved: the side panel with the form closes.
async function updated(d: Director): Promise<void> {
  await d.click(form(d.page).getByRole('button', { name: 'Update' }));
  await form(d.page).waitFor({ state: 'detached', timeout: 20_000 });
}

// Opens an empty registration form: the list comes first, and Add staff opens the form in a side panel (owner request
// 2026-12-19).
async function openAddStaff(d: Director): Promise<void> {
  await d.click(main(d.page).getByRole('button', { name: 'Add staff' }));
  await form(d.page).waitFor();
}

// Opens a Staff Management page from the side menu.
async function openMenu(d: Director, link: string, heading: string): Promise<void> {
  await d.click(nav(d.page).getByRole('link', { name: link, exact: true }));
  await d.page.getByRole('heading', { name: heading, level: 1 }).waitFor();
}

// Adds a department, then a designation in it, from the + buttons of the registration form.
async function addPositions(d: Director, department: string, designation: string): Promise<void> {
  await d.click(form(d.page).getByRole('button', { name: 'Add department' }));
  const dep = dialog(d.page, 'Add department');
  await d.type(dep.getByRole('textbox').first(), department);
  await d.click(dep.getByRole('button', { name: 'Add department' }));
  await dep.waitFor({ state: 'hidden' });
  await d.click(form(d.page).getByRole('button', { name: 'Add designation' }));
  const des = dialog(d.page, 'Add designation');
  await d.type(des.getByRole('textbox').first(), designation);
  await d.click(des.getByRole('button', { name: 'Add designation' }));
  await des.waitFor({ state: 'hidden' });
}

// Opens one of the Staff Settings items.
async function settingsItem(d: Director, item: string): Promise<Locator> {
  await d.click(main(d.page).getByRole('group', { name: 'Choose items' }).getByRole('radio', { name: item, exact: true }));
  const region = main(d.page).getByRole('region', { name: item, exact: true });
  await region.waitFor();
  return region;
}

export const staff: TutorialScript[] = [
  {
    id: 'add-staff',
    module: MODULE,
    category: CATEGORY,
    order: 1,
    title: 'How to Register a Staff Member',
    titleMl: 'ഒരു ജീവനക്കാരനെ രജിസ്റ്റർ ചെയ്യുന്ന വിധം',
    description: 'Register an employee with their role, department, designation, contact, join date, and employee ID.',
    descriptionMl: 'റോൾ, ഡിപ്പാർട്ട്മെന്റ്, തസ്തിക, ഫോൺ, ചേർന്ന തീയതി, എംപ്ലോയി ID എന്നിവ സഹിതം ഒരു ജീവനക്കാരനെ രജിസ്റ്റർ ചെയ്യുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to register a new staff member.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. പുതിയ ഒരു ജീവനക്കാരനെ എങ്ങനെ രജിസ്റ്റർ ചെയ്യാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Staff Registration from the side menu, under Staff Management. The registered staff are listed; click Add staff to open the form.',
        ml: 'സൈഡ് മെനുവിലെ Staff Management-ൽ നിന്ന് Staff Registration തുറക്കുക. രജിസ്റ്റർ ചെയ്ത ജീവനക്കാരുടെ ലിസ്റ്റ് കാണാം; ഫോം തുറക്കാൻ Add staff ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await openMenu(d, 'Staff Registration', 'Staff Registration');
          await openAddStaff(d);
          await d.keepThumbnail();
        },
      },
      {
        en: 'Choose the role. Staff use CloudMyHotel only for attendance. A Receptionist also does front office work, and needs an email address.',
        ml: 'റോൾ തിരഞ്ഞെടുക്കുക. Staff ഹാജറിനായി മാത്രമാണ് CloudMyHotel ഉപയോഗിക്കുന്നത്. Receptionist ഫ്രണ്ട് ഓഫീസ് ജോലിയും ചെയ്യുന്നു, അവർക്ക് ഇമെയിൽ വിലാസം വേണം.',
        run: (d) => d.point(form(d.page).getByRole('group', { name: 'Role' }), 'Role', 3000),
      },
      {
        en: 'Choose the department and designation. To add a new one, use the plus button next to it. Here we add Kitchen, and Cook.',
        ml: 'ഡിപ്പാർട്ട്മെന്റും തസ്തികയും തിരഞ്ഞെടുക്കുക. പുതിയത് ചേർക്കാൻ അതിനടുത്തുള്ള പ്ലസ് ബട്ടൺ ഉപയോഗിക്കുക. ഇവിടെ Kitchen, Cook എന്നിവ ചേർക്കുന്നു.',
        run: (d) => addPositions(d, 'Kitchen', 'Cook'),
      },
      {
        en: 'Type the name, the mobile number, and the join date. The employee ID is optional.',
        ml: 'പേര്, മൊബൈൽ നമ്പർ, ചേർന്ന തീയതി എന്നിവ ടൈപ്പ് ചെയ്യുക. എംപ്ലോയി ID നൽകണമെന്നില്ല.',
        run: async (d) => {
          await d.type(field(form(d.page), 'Name'), 'Joseph Mathew');
          await d.type(form(d.page).getByRole('textbox', { name: /^Mobile no/ }), '98473 21456');
          await d.click(field(form(d.page), 'Join date'));
          await field(form(d.page), 'Join date').fill('2026-12-01');
          await d.type(field(form(d.page), 'Employee ID'), 'GV-KT-01');
        },
      },
      {
        en: 'Click Save. The new staff member is in the list, with their department, designation, and role.',
        ml: 'Save ക്ലിക്ക് ചെയ്യുക. പുതിയ ജീവനക്കാരൻ ഡിപ്പാർട്ട്മെന്റ്, തസ്തിക, റോൾ എന്നിവ സഹിതം ലിസ്റ്റിൽ കാണാം.',
        run: async (d) => {
          await d.click(form(d.page).getByRole('button', { name: 'Save', exact: true }));
          await staffRow(d.page, 'Joseph Mathew').waitFor();
          await d.point(staffRow(d.page, 'Joseph Mathew'), undefined, 2600);
        },
      },
      { en: 'To let them mark attendance, give them a login. The next videos show how. Thank you for watching.', ml: 'അവർക്ക് ഹാജർ രേഖപ്പെടുത്താൻ ഒരു ലോഗിൻ നൽകുക. എങ്ങനെയെന്ന് അടുത്ത വീഡിയോകളിൽ കാണാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'edit-staff',
    module: MODULE,
    category: CATEGORY,
    order: 2,
    title: 'How to Edit Staff Information',
    titleMl: 'ജീവനക്കാരന്റെ വിവരങ്ങൾ മാറ്റുന്ന വിധം',
    description: 'Change a staff member’s details with Edit in the Registered staff list, then Update.',
    descriptionMl: 'Registered staff ലിസ്റ്റിലെ Edit വഴി ജീവനക്കാരന്റെ വിവരങ്ങൾ മാറ്റി Update ചെയ്യുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    prepare: sureshPlaced,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to change a staff member’s details.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു ജീവനക്കാരന്റെ വിവരങ്ങൾ എങ്ങനെ മാറ്റാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Staff Registration from the side menu.', ml: 'സൈഡ് മെനുവിൽ നിന്ന് Staff Registration തുറക്കുക.', run: (d) => openMenu(d, 'Staff Registration', 'Staff Registration') },
      {
        en: 'Find the person in Registered staff, and click the Edit button in their row.',
        ml: 'Registered staff-ൽ ആളെ കണ്ടെത്തി അവരുടെ വരിയിലെ Edit ബട്ടൺ ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Edit Suresh Kumar' }));
          await form(d.page).getByRole('button', { name: 'Update' }).waitFor();
          await d.keepThumbnail();
        },
      },
      { en: 'Their details are loaded into the form. Change what you need, for example the mobile number.', ml: 'അവരുടെ വിവരങ്ങൾ ഫോമിൽ വരുന്നു. വേണ്ടത് മാറ്റുക, ഉദാഹരണത്തിന് മൊബൈൽ നമ്പർ.', run: (d) => d.type(form(d.page).getByRole('textbox', { name: /^Mobile no/ }), '94471 50922') },
      {
        en: 'Click Update. The list shows the new details.',
        ml: 'Update ക്ലിക്ക് ചെയ്യുക. പുതിയ വിവരങ്ങൾ ലിസ്റ്റിൽ കാണാം.',
        run: async (d) => {
          await updated(d);
          await d.point(staffRow(d.page, 'Suresh Kumar'), undefined, 2400);
        },
      },
      { en: 'You can now keep your staff details up to date. Thank you for watching.', ml: 'ഇനി ജീവനക്കാരുടെ വിവരങ്ങൾ എപ്പോഴും പുതുക്കി സൂക്ഷിക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'staff-accounts',
    module: MODULE,
    category: CATEGORY,
    order: 3,
    title: 'How to Manage Staff Sign-ins',
    titleMl: 'ജീവനക്കാരുടെ സൈൻ-ഇൻ കൈകാര്യം ചെയ്യുന്ന വിധം',
    description: 'Give a staff member a username and password for the Staff login, and deactivate a sign-in.',
    descriptionMl: 'Staff login-നായി ജീവനക്കാരന് യൂസർനെയിമും പാസ്‌വേഡും നൽകുക, ഒരു സൈൻ-ഇൻ നിർത്തലാക്കുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    prepare: sureshPlaced,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to give staff a sign-in, and how to stop it.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ജീവനക്കാർക്ക് സൈൻ-ഇൻ എങ്ങനെ നൽകാം, എങ്ങനെ നിർത്താം എന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Staff Registration, and click Edit for the staff member.',
        ml: 'Staff Registration തുറന്ന് ജീവനക്കാരന്റെ Edit ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await openMenu(d, 'Staff Registration', 'Staff Registration');
          await d.click(main(d.page).getByRole('button', { name: 'Edit Suresh Kumar' }));
          await form(d.page).getByRole('button', { name: 'Update' }).waitFor();
        },
      },
      {
        en: 'Under Login, the username is what they type at the Staff login. Enter a password of at least twelve characters. For someone who already has a login, this replaces it.',
        ml: 'Login-ൽ, Staff login-ൽ അവർ ടൈപ്പ് ചെയ്യുന്നതാണ് യൂസർനെയിം. കുറഞ്ഞത് പന്ത്രണ്ട് അക്ഷരങ്ങളുള്ള ഒരു പാസ്‌വേഡ് നൽകുക. നേരത്തെ ലോഗിൻ ഉള്ളയാൾക്ക് ഇത് അതിന് പകരമാകും.',
        run: async (d) => {
          const login = form(d.page).getByRole('group', { name: 'Login' });
          await d.point(login, 'Login', 1600);
          await d.type(login.getByLabel(/^(new )?password$/i), 'Welcome-2026-GV', { secret: true });
          await d.keepThumbnail();
        },
      },
      {
        en: 'Give the password in person. Staff cannot change it themselves; only you or the Super Admin can. Click Update.',
        ml: 'പാസ്‌വേഡ് നേരിട്ട് നൽകുക. ജീവനക്കാർക്ക് ഇത് സ്വയം മാറ്റാൻ കഴിയില്ല; നിങ്ങൾക്കോ Super Admin-നോ മാത്രമേ കഴിയൂ. Update ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await updated(d);
        },
      },
      {
        en: 'When someone leaves, click Deactivate in their row. They can no longer sign in, and their records are kept.',
        ml: 'ആരെങ്കിലും ജോലി വിടുമ്പോൾ അവരുടെ വരിയിലെ Deactivate ക്ലിക്ക് ചെയ്യുക. അവർക്ക് ഇനി സൈൻ-ഇൻ ചെയ്യാനാകില്ല, അവരുടെ രേഖകൾ സൂക്ഷിക്കും.',
        run: (d) => d.point(main(d.page).getByRole('button', { name: 'Deactivate Suresh Kumar' }), 'Deactivate', 2800),
      },
      { en: 'Receptionists and Managers sign in with their email address at the business login. Thank you for watching.', ml: 'റിസപ്ഷനിസ്റ്റുകളും മാനേജർമാരും ബിസിനസ് ലോഗിനിൽ ഇമെയിൽ വിലാസം ഉപയോഗിച്ചാണ് സൈൻ-ഇൻ ചെയ്യുന്നത്. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'staff-roles',
    module: MODULE,
    category: CATEGORY,
    order: 4,
    title: 'How to Assign Roles',
    titleMl: 'റോളുകൾ നൽകുന്ന വിധം',
    description: 'Choose whether a person is Staff (attendance only) or a Receptionist (front office), and register a Receptionist.',
    descriptionMl: 'ഒരാൾ Staff ആണോ (ഹാജർ മാത്രം) Receptionist ആണോ (ഫ്രണ്ട് ഓഫീസ്) എന്ന് തിരഞ്ഞെടുക്കുക, ഒരു Receptionist-നെ രജിസ്റ്റർ ചെയ്യുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn about roles, and how to register a Receptionist.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. റോളുകളെക്കുറിച്ചും ഒരു Receptionist-നെ എങ്ങനെ രജിസ്റ്റർ ചെയ്യാമെന്നും ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Staff Registration from the side menu, and click Add staff.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Staff Registration തുറന്ന് Add staff ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await openMenu(d, 'Staff Registration', 'Staff Registration');
          await openAddStaff(d);
        },
      },
      {
        en: 'There are two roles here. Staff only mark attendance, on the Staff app. A Receptionist signs in at the business login, for front office work.',
        ml: 'ഇവിടെ രണ്ട് റോളുകളുണ്ട്. Staff ആപ്പിൽ ഹാജർ രേഖപ്പെടുത്തുക മാത്രമാണ് Staff ചെയ്യുന്നത്. Receptionist ഫ്രണ്ട് ഓഫീസ് ജോലിക്കായി ബിസിനസ് ലോഗിനിൽ സൈൻ-ഇൻ ചെയ്യുന്നു.',
        run: async (d) => {
          await d.keepThumbnail();
          await d.point(form(d.page).getByRole('group', { name: 'Role' }), 'Role', 3200);
        },
      },
      {
        en: 'Choose Receptionist. An email address is now required: it is their sign-in.',
        ml: 'Receptionist തിരഞ്ഞെടുക്കുക. ഇപ്പോൾ ഇമെയിൽ വിലാസം നിർബന്ധമാണ്: അതാണ് അവരുടെ സൈൻ-ഇൻ.',
        run: (d) => d.click(form(d.page).getByRole('radio', { name: /^Receptionist/ })),
      },
      {
        en: 'Add the department and designation, the name, mobile, and email, and click Save.',
        ml: 'ഡിപ്പാർട്ട്മെന്റ്, തസ്തിക, പേര്, മൊബൈൽ, ഇമെയിൽ എന്നിവ ചേർത്ത് Save ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await addPositions(d, 'Front Office', 'Night Receptionist');
          await d.type(field(form(d.page), 'Name'), 'Anu Thomas');
          await d.type(form(d.page).getByRole('textbox', { name: /^Mobile no/ }), '97451 88230');
          await d.type(field(form(d.page), 'Email id'), 'anu.thomas@greenvalley.example');
          await d.click(form(d.page).getByRole('button', { name: 'Save', exact: true }));
          await staffRow(d.page, 'Anu Thomas').waitFor({ timeout: 20_000 });
        },
      },
      {
        en: 'What each Receptionist or Manager may do is set in Staff Permissions. Admins and Managers are set up by the business owner.',
        ml: 'ഓരോ Receptionist-നും Manager-നും എന്തൊക്കെ ചെയ്യാം എന്നത് Staff Permissions-ൽ നൽകുന്നു. അഡ്മിനെയും മാനേജറെയും ബിസിനസ് ഉടമയാണ് സജ്ജമാക്കുന്നത്.',
        run: (d) => d.point(staffRow(d.page, 'Anu Thomas'), undefined, 2600),
      },
      { en: 'You can now give each person the right role. Thank you for watching.', ml: 'ഇനി ഓരോരുത്തർക്കും ശരിയായ റോൾ നൽകാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'staff-permissions',
    module: MODULE,
    category: CATEGORY,
    order: 5,
    title: 'How to Set Permissions for Each Staff Member',
    titleMl: 'ഓരോ ജീവനക്കാരനും അനുമതികൾ നൽകുന്ന വിധം',
    description: 'Tick what each Manager and Receptionist may do at this location, and go back to the role’s defaults.',
    descriptionMl: 'ഈ ലൊക്കേഷനിൽ ഓരോ Manager-നും Receptionist-നും ചെയ്യാവുന്നവ ടിക്ക് ചെയ്യുക, റോളിന്റെ സാധാരണ ക്രമീകരണത്തിലേക്ക് തിരികെ പോകുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to choose what each user may do.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഓരോ ഉപയോക്താവിനും എന്തൊക്കെ ചെയ്യാമെന്ന് എങ്ങനെ തിരഞ്ഞെടുക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Staff Permissions from the side menu. Choose the person.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Staff Permissions തുറക്കുക. ആളെ തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          await openMenu(d, 'Staff Permissions', 'Staff Permissions');
          await d.click(main(d.page).getByRole('group', { name: 'Choose a person' }).getByRole('radio', { name: /^Fathima Rasheed/ }));
          await d.keepThumbnail();
        },
      },
      {
        en: 'The ticked items are what this person can do. They start from their role, here Receptionist, and are grouped by area.',
        ml: 'ടിക്ക് ചെയ്തവയാണ് ഈ ആൾക്ക് ചെയ്യാവുന്നത്. അവ റോളിൽ നിന്ന് തുടങ്ങുന്നു, ഇവിടെ Receptionist, ഭാഗങ്ങളായി തരംതിരിച്ചിരിക്കുന്നു.',
        run: (d) => d.point(main(d.page).getByRole('region', { name: 'Permissions' }), undefined, 3000),
      },
      {
        en: 'Tick or untick what you want to change. Here, Fathima may also edit the location details.',
        ml: 'മാറ്റേണ്ടവ ടിക്ക് ചെയ്യുകയോ ഒഴിവാക്കുകയോ ചെയ്യുക. ഇവിടെ ഫാത്തിമയ്ക്ക് ലൊക്കേഷൻ വിവരങ്ങളും മാറ്റാം.',
        run: (d) => d.click(main(d.page).getByRole('checkbox', { name: 'Edit location details (tax rate, check-in and check-out times)' })),
      },
      {
        en: 'Click Save permissions. The change applies to this person only, at this location.',
        ml: 'Save permissions ക്ലിക്ക് ചെയ്യുക. ഈ മാറ്റം ഈ ലൊക്കേഷനിൽ ഈ ആൾക്ക് മാത്രം ബാധകമാണ്.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('button', { name: 'Save permissions' }));
          await d.wait(1500);
        },
      },
      {
        en: 'Use Receptionist defaults puts everything back to the standard set for the role.',
        ml: 'Use Receptionist defaults എല്ലാം ആ റോളിന്റെ സാധാരണ ക്രമീകരണത്തിലേക്ക് തിരികെ കൊണ്ടുവരുന്നു.',
        run: (d) => d.point(main(d.page).getByRole('button', { name: /defaults$/ }), undefined, 2400),
      },
      { en: 'You can now give each person exactly the access they need. Thank you for watching.', ml: 'ഇനി ഓരോരുത്തർക്കും ആവശ്യമായ അനുമതി മാത്രം കൃത്യമായി നൽകാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'staff-settings',
    module: MODULE,
    category: CATEGORY,
    order: 6,
    title: 'How to Use Staff Settings (Designations and Shifts)',
    titleMl: 'Staff Settings (തസ്തികകളും ഷിഫ്റ്റുകളും) ഉപയോഗിക്കുന്ന വിധം',
    description: 'Add departments, designations, and shifts in Staff Settings, and see the other settings items.',
    descriptionMl: 'Staff Settings-ൽ ഡിപ്പാർട്ട്മെന്റുകൾ, തസ്തികകൾ, ഷിഫ്റ്റുകൾ എന്നിവ ചേർക്കുക, മറ്റ് ക്രമീകരണങ്ങളും കാണുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to set up departments, designations, and shifts.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഡിപ്പാർട്ട്മെന്റുകൾ, തസ്തികകൾ, ഷിഫ്റ്റുകൾ എന്നിവ എങ്ങനെ സജ്ജമാക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Staff Settings from the side menu. Choose items lists everything you can set up. Department is open first.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Staff Settings തുറക്കുക. സജ്ജമാക്കാവുന്നതെല്ലാം Choose items-ൽ കാണാം. ആദ്യം Department തുറന്നിരിക്കും.',
        run: async (d) => {
          await openMenu(d, 'Staff Settings', 'Staff Settings');
          await d.keepThumbnail();
          await d.point(main(d.page).getByRole('group', { name: 'Choose items' }), undefined, 2000);
        },
      },
      {
        en: 'Click Add department, type a department name, for example Housekeeping, and click Save.',
        ml: 'Add department ക്ലിക്ക് ചെയ്ത്, ഒരു ഡിപ്പാർട്ട്മെന്റിന്റെ പേര് ടൈപ്പ് ചെയ്യുക, ഉദാഹരണത്തിന് Housekeeping, Save ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          const department = main(d.page).getByRole('region', { name: 'Department', exact: true });
          await d.click(department.getByRole('button', { name: 'Add department' }));
          await d.type(field(department, 'Department name'), 'Housekeeping');
          await d.click(department.getByRole('button', { name: 'Save', exact: true }));
          await d.wait(1000);
        },
      },
      {
        en: 'Choose Designation and click Add designation. Pick the department, type the designation, for example Room Attendant, and click Save.',
        ml: 'Designation തിരഞ്ഞെടുത്ത് Add designation ക്ലിക്ക് ചെയ്യുക. ഡിപ്പാർട്ട്മെന്റ് എടുത്ത്, തസ്തിക ടൈപ്പ് ചെയ്ത്, ഉദാഹരണത്തിന് Room Attendant, Save ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          const designation = await settingsItem(d, 'Designation');
          await d.click(designation.getByRole('button', { name: 'Add designation' }));
          const select = designation.getByRole('combobox').first();
          await d.choose(select, 'Housekeeping');
          await d.type(designation.getByRole('textbox').first(), 'Room Attendant');
          await d.click(designation.getByRole('button', { name: 'Save', exact: true }));
          await d.wait(1000);
        },
      },
      {
        en: 'Choose Shift and click Add shift. Type the shift name and its start and end times, for example Morning, six to two, and click Save.',
        ml: 'Shift തിരഞ്ഞെടുത്ത് Add shift ക്ലിക്ക് ചെയ്യുക. ഷിഫ്റ്റിന്റെ പേരും തുടങ്ങുന്നതും അവസാനിക്കുന്നതുമായ സമയവും ടൈപ്പ് ചെയ്യുക, ഉദാഹരണത്തിന് Morning, ആറു മുതൽ രണ്ടു വരെ, Save ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          const shift = await settingsItem(d, 'Shift');
          await d.click(shift.getByRole('button', { name: 'Add shift' }));
          await d.type(field(shift, 'Shift name'), 'Morning');
          await d.click(field(shift, 'Start time'));
          await field(shift, 'Start time').fill('06:00');
          await d.click(field(shift, 'Ending time'));
          await field(shift, 'Ending time').fill('14:00');
          await d.click(shift.getByRole('button', { name: 'Save', exact: true }));
          await d.wait(1000);
        },
      },
      {
        en: 'Assign Shift gives a shift to staff for a month. Shift Details shows who works which shift. Basic Salary and Leave Settings are used for salaries.',
        ml: 'Assign Shift ഒരു മാസത്തേക്ക് ജീവനക്കാർക്ക് ഷിഫ്റ്റ് നൽകുന്നു. ആര് ഏത് ഷിഫ്റ്റിൽ ജോലി ചെയ്യുന്നു എന്ന് Shift Details കാണിക്കുന്നു. Basic Salary, Leave Settings എന്നിവ ശമ്പളത്തിനായി ഉപയോഗിക്കുന്നു.',
        run: (d) => d.point(main(d.page).getByRole('group', { name: 'Choose items' }), undefined, 3200),
      },
      { en: 'You can now set up your staff structure. Thank you for watching.', ml: 'ഇനി നിങ്ങളുടെ ജീവനക്കാരുടെ ഘടന സജ്ജമാക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'attendance-manage',
    module: MODULE,
    category: CATEGORY,
    order: 8,
    title: 'How to View and Manage Staff Attendance',
    titleMl: 'ജീവനക്കാരുടെ ഹാജർ കാണുകയും കൈകാര്യം ചെയ്യുകയും ചെയ്യുന്ന വിധം',
    description: 'See staff attendance by date and person, approve correction requests, and check absences.',
    descriptionMl: 'തീയതിയും ആളും അനുസരിച്ച് ജീവനക്കാരുടെ ഹാജർ കാണുക, തിരുത്തൽ അപേക്ഷകൾ അംഗീകരിക്കുക, ഹാജരില്ലാത്ത ദിവസങ്ങൾ പരിശോധിക്കുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to check your staff’s attendance.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. നിങ്ങളുടെ ജീവനക്കാരുടെ ഹാജർ എങ്ങനെ പരിശോധിക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Staff Attendance from the side menu. Staff punch in and out on the Staff app, with a photo, at the hotel.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Staff Attendance തുറക്കുക. ജീവനക്കാർ ഹോട്ടലിൽ വെച്ച് ഫോട്ടോ സഹിതം Staff ആപ്പിൽ പഞ്ച് ഇൻ, പഞ്ച് ഔട്ട് ചെയ്യുന്നു.',
        run: async (d) => {
          await openMenu(d, 'Staff Attendance', 'Staff Attendance');
          await d.keepThumbnail();
        },
      },
      {
        en: 'Choose the dates, and one employee or all of them.',
        ml: 'തീയതികളും ഒരു ജീവനക്കാരനെയോ എല്ലാവരെയോ തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          await d.point(main(d.page).getByRole('textbox', { name: 'From' }), undefined, 1200);
          await d.choose(main(d.page).getByRole('combobox', { name: 'Employee' }), 'Suresh Kumar');
        },
      },
      {
        en: 'Pending Corrections lists requests from staff who forgot to punch. Approve or reject each one.',
        ml: 'പഞ്ച് ചെയ്യാൻ മറന്ന ജീവനക്കാരുടെ അപേക്ഷകൾ Pending Corrections-ൽ കാണാം. ഓരോന്നും അംഗീകരിക്കുകയോ നിരസിക്കുകയോ ചെയ്യുക.',
        run: (d) => d.point(main(d.page).getByRole('region', { name: 'Pending Corrections' }), undefined, 2600),
      },
      {
        en: 'Attendance lists each day’s punch in and out, with the photos. Absences lists past days with no attendance and no approved leave.',
        ml: 'Attendance-ൽ ഓരോ ദിവസത്തെയും പഞ്ച് ഇൻ, പഞ്ച് ഔട്ട് ഫോട്ടോ സഹിതം കാണാം. ഹാജരോ അംഗീകരിച്ച ലീവോ ഇല്ലാത്ത കഴിഞ്ഞ ദിവസങ്ങൾ Absences-ൽ കാണാം.',
        run: async (d) => {
          await d.point(main(d.page).getByRole('region', { name: 'Attendance', exact: true }), undefined, 2000);
          await d.point(main(d.page).getByRole('region', { name: 'Absences' }), undefined, 2000);
        },
      },
      { en: 'You can now keep track of staff attendance. Thank you for watching.', ml: 'ഇനി ജീവനക്കാരുടെ ഹാജർ ശ്രദ്ധിക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'attendance-report',
    module: MODULE,
    category: CATEGORY,
    order: 9,
    title: 'How to Read the Attendance Report',
    titleMl: 'ഹാജർ റിപ്പോർട്ട് വായിക്കുന്ന വിധം',
    description: 'See each employee’s present, late, incomplete, leave, and absent days and hours for a month, and print it.',
    descriptionMl: 'ഒരു മാസത്തെ ഓരോ ജീവനക്കാരന്റെയും ഹാജർ, വൈകിയ, അപൂർണ്ണ, ലീവ്, ഹാജരില്ലാത്ത ദിവസങ്ങളും മണിക്കൂറുകളും കാണുക, പ്രിന്റ് ചെയ്യുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to read the monthly attendance report.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. മാസ ഹാജർ റിപ്പോർട്ട് എങ്ങനെ വായിക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Staff Attendance from the side menu, and click the Attendance Report tab. Choose the month.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Staff Attendance തുറന്ന് Attendance Report ടാബ് ക്ലിക്ക് ചെയ്യുക. മാസം തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          await openMenu(d, 'Staff Attendance', 'Staff Attendance');
          await d.click(main(d.page).getByRole('link', { name: 'Attendance Report' }));
          await d.keepThumbnail();
          await d.point(main(d.page).getByRole('textbox', { name: 'Month' }), 'Month', 1400);
        },
      },
      {
        en: 'Each row is an employee: present days, late days, incomplete days with a punch in but no punch out, leave, absent days, and hours worked.',
        ml: 'ഓരോ വരിയും ഒരു ജീവനക്കാരനാണ്: ഹാജരായ ദിവസങ്ങൾ, വൈകിയ ദിവസങ്ങൾ, പഞ്ച് ഇൻ ഉണ്ടെങ്കിലും പഞ്ച് ഔട്ട് ഇല്ലാത്ത അപൂർണ്ണ ദിവസങ്ങൾ, ലീവ്, ഹാജരില്ലാത്ത ദിവസങ്ങൾ, ജോലി ചെയ്ത മണിക്കൂറുകൾ.',
        run: (d) => d.point(main(d.page).getByRole('table', { name: 'Attendance report' }), undefined, 3600),
      },
      { en: 'Click Print for a paper copy, for example for salaries.', ml: 'പേപ്പർ കോപ്പിക്കായി Print ക്ലിക്ക് ചെയ്യുക, ഉദാഹരണത്തിന് ശമ്പളത്തിനായി.', run: (d) => d.point(main(d.page).getByRole('button', { name: 'Print' }), 'Print', 2000) },
      { en: 'You can now read the attendance report. Thank you for watching.', ml: 'ഇനി ഹാജർ റിപ്പോർട്ട് വായിക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'salary-details',
    module: MODULE,
    category: CATEGORY,
    order: 10,
    title: 'How to Record Salary Details',
    titleMl: 'ശമ്പള വിവരങ്ങൾ രേഖപ്പെടുത്തുന്ന വിധം',
    description: 'Set a staff member’s salary type, basic salary, allowances, working days, and deductions in Basic Salary.',
    descriptionMl: 'Basic Salary-ൽ ജീവനക്കാരന്റെ ശമ്പള തരം, അടിസ്ഥാന ശമ്പളം, അലവൻസുകൾ, ജോലി ദിവസങ്ങൾ, കിഴിവുകൾ എന്നിവ നൽകുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to set a staff member’s salary.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു ജീവനക്കാരന്റെ ശമ്പളം എങ്ങനെ നൽകാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Salary from the side menu. Each staff member is listed for the month. Click Set salary.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Salary തുറക്കുക. ആ മാസത്തെ ഓരോ ജീവനക്കാരനെയും കാണാം. Set salary ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await openMenu(d, 'Salary', 'Salary');
          await d.click(main(d.page).getByRole('link', { name: 'Set salary for Suresh Kumar' }));
          await main(d.page).getByRole('region', { name: 'Basic Salary' }).waitFor();
        },
      },
      {
        en: 'Basic Salary opens in Staff Settings. Choose the staff member.',
        ml: 'Staff Settings-ൽ Basic Salary തുറക്കുന്നു. ജീവനക്കാരനെ തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          const panel = main(d.page).getByRole('region', { name: 'Basic Salary' });
          const staffSelect = field(panel, 'Staff');
          await d.moveTo(staffSelect);
          const option = (await staffSelect.locator('option').filter({ hasText: 'Suresh Kumar' }).first().textContent())!.trim();
          await d.choose(staffSelect, option);
          await d.keepThumbnail();
        },
      },
      {
        en: 'Choose monthly or daily salary, and type the basic salary. Allowances are entered as a percent.',
        ml: 'മാസ ശമ്പളമോ ദിവസ ശമ്പളമോ തിരഞ്ഞെടുത്ത് അടിസ്ഥാന ശമ്പളം ടൈപ്പ് ചെയ്യുക. അലവൻസുകൾ ശതമാനമായാണ് നൽകുന്നത്.',
        run: async (d) => {
          const panel = main(d.page).getByRole('region', { name: 'Basic Salary' });
          await d.type(panel.getByLabel(/^Basic salary/), '15000');
        },
      },
      {
        en: 'Enter the expected working days and the paid leave days in a month, and how unpaid absences and late days are deducted.',
        ml: 'ഒരു മാസത്തെ പ്രതീക്ഷിക്കുന്ന ജോലി ദിവസങ്ങളും ശമ്പളമുള്ള ലീവ് ദിവസങ്ങളും, ശമ്പളമില്ലാത്ത അവധിയും വൈകിയ ദിവസങ്ങളും എങ്ങനെ കിഴിക്കുന്നു എന്നതും നൽകുക.',
        run: async (d) => {
          const panel = main(d.page).getByRole('region', { name: 'Basic Salary' });
          await d.type(field(panel, 'Expected working days'), '26');
          await d.type(field(panel, 'Paid leave days'), '2');
        },
      },
      {
        en: 'Click Save. The salary is listed under Basic salaries, and Salary Details now works out the net salary from attendance.',
        ml: 'Save ക്ലിക്ക് ചെയ്യുക. ശമ്പളം Basic salaries-ൽ കാണാം, Salary Details ഇപ്പോൾ ഹാജർ നോക്കി അറ്റ ശമ്പളം കണക്കാക്കുന്നു.',
        run: async (d) => {
          const panel = main(d.page).getByRole('region', { name: 'Basic Salary' });
          await d.click(panel.getByRole('button', { name: 'Save', exact: true }));
          await panel.getByRole('table', { name: 'Basic salaries' }).waitFor();
          await d.point(panel.getByRole('table', { name: 'Basic salaries' }), undefined, 2400);
        },
      },
      { en: 'You can now record salary details. Thank you for watching.', ml: 'ഇനി ശമ്പള വിവരങ്ങൾ രേഖപ്പെടുത്താം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'salary-report',
    module: MODULE,
    category: CATEGORY,
    order: 11,
    title: 'How to Read the Salary Report',
    titleMl: 'ശമ്പള റിപ്പോർട്ട് വായിക്കുന്ന വിധം',
    description: 'See each employee’s base salary, days present and absent, deductions, and final payable for a month.',
    descriptionMl: 'ഒരു മാസത്തെ ഓരോ ജീവനക്കാരന്റെയും അടിസ്ഥാന ശമ്പളം, ഹാജരായതും ഇല്ലാത്തതുമായ ദിവസങ്ങൾ, കിഴിവുകൾ, അവസാനം നൽകേണ്ട തുക എന്നിവ കാണുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to read the monthly salary report.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. മാസ ശമ്പള റിപ്പോർട്ട് എങ്ങനെ വായിക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Salary from the side menu, click the Salary Report tab, and choose the month.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Salary തുറന്ന് Salary Report ടാബ് ക്ലിക്ക് ചെയ്ത് മാസം തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          await openMenu(d, 'Salary', 'Salary');
          await d.click(main(d.page).getByRole('link', { name: 'Salary Report' }));
          await d.keepThumbnail();
        },
      },
      {
        en: 'For each employee: the salary type and base salary, expected days, days present, absent, late, and incomplete, allowances, deductions, and the final payable.',
        ml: 'ഓരോ ജീവനക്കാരനും: ശമ്പള തരവും അടിസ്ഥാന ശമ്പളവും, പ്രതീക്ഷിക്കുന്ന ദിവസങ്ങൾ, ഹാജരായ, ഹാജരില്ലാത്ത, വൈകിയ, അപൂർണ്ണ ദിവസങ്ങൾ, അലവൻസുകൾ, കിഴിവുകൾ, അവസാനം നൽകേണ്ട തുക.',
        run: (d) => d.point(main(d.page).getByRole('table', { name: 'Salary report' }), undefined, 4000),
      },
      { en: 'Status shows No salary set until the salary is set in Basic Salary.', ml: 'Basic Salary-ൽ ശമ്പളം നൽകുന്നതുവരെ Status-ൽ No salary set എന്ന് കാണിക്കും.', run: (d) => d.point(main(d.page).getByRole('columnheader', { name: 'Status' }), 'Status', 2200) },
      { en: 'Click Print for a copy for your accounts. Thank you for watching.', ml: 'നിങ്ങളുടെ കണക്കുകൾക്കായി ഒരു കോപ്പിക്ക് Print ക്ലിക്ക് ചെയ്യുക. കണ്ടതിന് നന്ദി.', run: (d) => d.point(main(d.page).getByRole('button', { name: 'Print' }), 'Print', 1800) },
    ],
  },
  {
    id: 'staff-performance',
    module: MODULE,
    category: CATEGORY,
    order: 12,
    title: 'How to View Staff Performance (Collections and Check-ins)',
    titleMl: 'ജീവനക്കാരുടെ പ്രകടനം (കളക്ഷനും ചെക്ക്-ഇന്നുകളും) കാണുന്ന വിധം',
    description: 'See who collected the most money and did the most check-ins, in the Staff Performance part of Reports.',
    descriptionMl: 'Reports-ലെ Staff Performance ഭാഗത്ത് ആരാണ് ഏറ്റവും കൂടുതൽ പണം വാങ്ങിയതെന്നും ഏറ്റവും കൂടുതൽ ചെക്ക്-ഇന്നുകൾ ചെയ്തതെന്നും കാണുക.',
    role: 'ADMIN',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to see each staff member’s collections and check-ins.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഓരോ ജീവനക്കാരന്റെയും കളക്ഷനും ചെക്ക്-ഇന്നുകളും എങ്ങനെ കാണാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Reports from the side menu, and scroll down to Staff Performance.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Reports തുറന്ന് Staff Performance വരെ താഴേക്ക് സ്ക്രോൾ ചെയ്യുക.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Reports', exact: true }));
          await d.page.getByRole('heading', { name: 'Reports', level: 1 }).waitFor();
          await d.point(main(d.page).getByRole('region', { name: 'Staff Performance' }), undefined, 1800);
          await d.keepThumbnail();
        },
      },
      {
        en: 'It shows who collected the highest amount and who did the most check-ins, for the dates chosen at the top.',
        ml: 'മുകളിൽ തിരഞ്ഞെടുത്ത തീയതികളിൽ ഏറ്റവും കൂടുതൽ തുക വാങ്ങിയതും ഏറ്റവും കൂടുതൽ ചെക്ക്-ഇന്നുകൾ ചെയ്തതും ആരാണെന്ന് ഇത് കാണിക്കുന്നു.',
        run: (d) => d.point(main(d.page).getByRole('region', { name: 'Staff Performance' }), 'Staff Performance', 3200),
      },
      {
        en: 'Each payment and check-in is credited to the person whose login recorded it, if they were on duty then, from staff attendance.',
        ml: 'ഓരോ പേയ്‌മെന്റും ചെക്ക്-ഇന്നും അത് രേഖപ്പെടുത്തിയ ലോഗിനിലെ ആൾക്ക് കണക്കാക്കുന്നു, ജീവനക്കാരുടെ ഹാജർ പ്രകാരം അവർ അപ്പോൾ ഡ്യൂട്ടിയിലായിരുന്നെങ്കിൽ.',
        run: (d) => d.wait(3000),
      },
      { en: 'Change the dates at the top to compare months. Thank you for watching.', ml: 'മാസങ്ങൾ താരതമ്യം ചെയ്യാൻ മുകളിലെ തീയതികൾ മാറ്റുക. കണ്ടതിന് നന്ദി.' },
    ],
  },
];
