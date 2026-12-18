// Module I. Inventory Management (owner request 2026-12-08: "create balance steps videos"), scripted from the real screens
// (busy demo hotel): the Inventory page (items, stock count, type, status, search and filter), adding an item, adjusting
// stock (add, remove, set counted) with a reason, the stock history, low stock, and the guest consumption recorded on the
// checkout page, which lowers the stock by itself. Items are added off camera where a video needs them.
// English narration only (no Malayalam voice yet).
import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { callApi } from '../kit/api';
import type { Director } from '../kit/director';
import type { TutorialScript } from '../kit/types';

const MODULE = 'I. Inventory Management';
const CATEGORY = 'inventory-management';
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const main = (page: Page) => page.getByRole('main');
const dialog = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name });
const field = (scope: Locator, label: string) => scope.getByLabel(new RegExp(`^${label}`));
const itemRow = (page: Page, name: string) => main(page).getByRole('table', { name: 'Inventory' }).getByRole('row').filter({ hasText: name });

// The demo hotel's store room (added off camera).
async function stockRoom(api: APIRequestContext): Promise<void> {
  const items = [
    { name: 'Mineral water bottle', stockCount: 48, itemType: 'CONSUMABLE', minimumStock: 20 },
    { name: 'Shampoo sachet', stockCount: 14, itemType: 'CONSUMABLE', minimumStock: 20 },
    { name: 'Bath towel', stockCount: 36, itemType: 'REUSABLE', minimumStock: 10 },
    { name: 'Tea bags', stockCount: 0, itemType: 'CONSUMABLE', minimumStock: 25 },
  ];
  for (const item of items) await callApi(api, 'POST', '/inventory/items', item);
}

// Opens Inventory from the side menu.
async function openInventory(d: Director): Promise<void> {
  await d.click(nav(d.page).getByRole('link', { name: 'Inventory', exact: true }));
  await d.page.getByRole('heading', { name: 'Inventory', level: 1 }).waitFor();
}

// Opens one item's actions menu and chooses an action.
async function itemAction(d: Director, item: string, action: string): Promise<void> {
  await d.click(itemRow(d.page, item).getByRole('button', { name: `Actions for ${item}` }));
  await d.click(d.page.getByRole('menu', { name: `Actions for ${item}` }).getByRole('menuitem', { name: action }));
}

// Adjust stock popup of an item: the kind of change, the quantity, and the reason; then saves.
async function adjust(d: Director, item: string, kind: string, quantity: string, reason: string): Promise<void> {
  await itemAction(d, item, 'Adjust stock');
  const form = dialog(d.page, `Adjust stock of ${item}`);
  await form.waitFor();
  await d.click(form.getByRole('radio', { name: kind }));
  await d.type(form.getByLabel(/^(Quantity to add|Quantity to remove|Counted stock)/), quantity);
  await d.type(field(form, 'Reason'), reason);
}

// Saves the open Adjust stock popup.
async function saveAdjustment(d: Director, item: string): Promise<void> {
  const form = dialog(d.page, `Adjust stock of ${item}`);
  await d.click(form.getByRole('button', { name: 'Save adjustment' }));
  await form.waitFor({ state: 'hidden', timeout: 20_000 });
  await d.wait(900);
}

export const inventory: TutorialScript[] = [
  {
    id: 'add-inventory-item',
    module: MODULE,
    category: CATEGORY,
    order: 1,
    title: 'How to Add an Inventory Item',
    titleMl: 'ഇൻവെന്ററിയിൽ ഒരു സാധനം ചേർക്കുന്ന വിധം',
    description: 'Add an item to the store room: its name, stock count, low-stock level, and whether it is used up or reused.',
    descriptionMl: 'സ്റ്റോർ റൂമിൽ ഒരു സാധനം ചേർക്കുക: പേര്, സ്റ്റോക്ക് എണ്ണം, കുറഞ്ഞ സ്റ്റോക്ക് നില, ഉപയോഗിച്ചു തീരുന്നതാണോ വീണ്ടും ഉപയോഗിക്കുന്നതാണോ എന്നത്.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to add an item to your inventory.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. നിങ്ങളുടെ ഇൻവെന്ററിയിൽ ഒരു സാധനം എങ്ങനെ ചേർക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Inventory from the side menu. Each location of your hotel has its own inventory. Click Add Item.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Inventory തുറക്കുക. നിങ്ങളുടെ ഹോട്ടലിന്റെ ഓരോ ലൊക്കേഷനും സ്വന്തം ഇൻവെന്ററിയുണ്ട്. Add Item ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await openInventory(d);
          await d.click(main(d.page).getByRole('button', { name: 'Add Item' }));
          await dialog(d.page, 'Add Item').waitFor();
          await d.keepThumbnail();
        },
      },
      { en: 'Type the item’s name, for example Soap bar.', ml: 'സാധനത്തിന്റെ പേര് ടൈപ്പ് ചെയ്യുക, ഉദാഹരണത്തിന് Soap bar.', run: (d) => d.type(field(dialog(d.page, 'Add Item'), 'Item Name'), 'Soap bar') },
      { en: 'Enter how many you have now in Stock Count.', ml: 'ഇപ്പോൾ എത്രയുണ്ടെന്ന് Stock Count-ൽ നൽകുക.', run: (d) => d.type(field(dialog(d.page, 'Add Item'), 'Stock Count'), '120') },
      {
        en: 'Low stock at is optional. When the count falls to this number, the item shows as Low Stock, so you know to buy more.',
        ml: 'Low stock at നൽകണമെന്നില്ല. എണ്ണം ഈ സംഖ്യയിലേക്ക് താഴുമ്പോൾ സാധനം Low Stock എന്ന് കാണിക്കും, അപ്പോൾ കൂടുതൽ വാങ്ങണമെന്ന് അറിയാം.',
        run: (d) => d.type(field(dialog(d.page, 'Add Item'), 'Low stock at'), '30'),
      },
      {
        en: 'Choose the item type. Consumable items are used up, like soap or water. Reusable items come back, like towels and linen.',
        ml: 'സാധനത്തിന്റെ തരം തിരഞ്ഞെടുക്കുക. സോപ്പ്, വെള്ളം പോലുള്ള Consumable സാധനങ്ങൾ ഉപയോഗിച്ചു തീരുന്നവയാണ്. ടവൽ, ലിനൻ പോലുള്ള Reusable സാധനങ്ങൾ തിരികെ വരുന്നവയാണ്.',
        run: (d) => d.click(dialog(d.page, 'Add Item').getByRole('radio', { name: 'Consumable' })),
      },
      {
        en: 'Click Add item. The item is in the list with its stock count and status.',
        ml: 'Add item ക്ലിക്ക് ചെയ്യുക. സ്റ്റോക്ക് എണ്ണവും സ്റ്റാറ്റസും സഹിതം സാധനം ലിസ്റ്റിൽ കാണാം.',
        run: async (d) => {
          const form = dialog(d.page, 'Add Item');
          await d.click(form.getByRole('button', { name: 'Add item' }));
          await form.waitFor({ state: 'hidden', timeout: 20_000 });
          await d.point(itemRow(d.page, 'Soap bar'), undefined, 2400);
        },
      },
      { en: 'Only Admins and Managers add and edit items. Thank you for watching.', ml: 'അഡ്മിനും മാനേജർക്കും മാത്രമേ സാധനങ്ങൾ ചേർക്കാനും മാറ്റാനും കഴിയൂ. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'stock-in',
    module: MODULE,
    category: CATEGORY,
    order: 2,
    title: 'How to Add Stock (Stock In)',
    titleMl: 'സ്റ്റോക്ക് ചേർക്കുന്ന വിധം (സ്റ്റോക്ക് ഇൻ)',
    description: 'Add new stock to an item when a delivery arrives, with Adjust stock and a reason.',
    descriptionMl: 'പുതിയ ഡെലിവറി എത്തുമ്പോൾ Adjust stock വഴി കാരണം സഹിതം ഒരു സാധനത്തിന് പുതിയ സ്റ്റോക്ക് ചേർക്കുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    prepare: stockRoom,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to add stock when new goods arrive.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. പുതിയ സാധനങ്ങൾ എത്തുമ്പോൾ സ്റ്റോക്ക് എങ്ങനെ ചേർക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Inventory from the side menu. Find the item, and open the actions button at the end of its row. Choose Adjust stock.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Inventory തുറക്കുക. സാധനം കണ്ടെത്തി അതിന്റെ വരിയുടെ അവസാനമുള്ള ആക്ഷൻസ് ബട്ടൺ തുറക്കുക. Adjust stock തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          await openInventory(d);
          await adjust(d, 'Shampoo sachet', 'Add stock', '100', 'Delivery from supplier, invoice 4521');
          await d.keepThumbnail();
        },
      },
      {
        en: 'Choose Add stock. Enter the quantity received, here one hundred, and the reason, for example the supplier’s invoice number.',
        ml: 'Add stock തിരഞ്ഞെടുക്കുക. ലഭിച്ച എണ്ണം നൽകുക, ഇവിടെ നൂറ്, കാരണവും, ഉദാഹരണത്തിന് സപ്ലയറുടെ ഇൻവോയ്സ് നമ്പർ.',
        run: (d) => d.point(dialog(d.page, 'Adjust stock of Shampoo sachet'), undefined, 2800),
      },
      { en: 'Click Save adjustment.', ml: 'Save adjustment ക്ലിക്ക് ചെയ്യുക.', run: (d) => saveAdjustment(d, 'Shampoo sachet') },
      { en: 'The stock count goes up, and the status changes from Low Stock to In Stock.', ml: 'സ്റ്റോക്ക് എണ്ണം കൂടുന്നു, സ്റ്റാറ്റസ് Low Stock-ൽ നിന്ന് In Stock ആയി മാറുന്നു.', run: (d) => d.point(itemRow(d.page, 'Shampoo sachet'), undefined, 2800) },
      { en: 'Every adjustment is kept in the item’s stock history, with who made it and why. Thank you for watching.', ml: 'ഓരോ മാറ്റവും ആര്, എന്തിന് ചെയ്തു എന്നതു സഹിതം സാധനത്തിന്റെ സ്റ്റോക്ക് ചരിത്രത്തിൽ സൂക്ഷിക്കുന്നു. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'view-stock',
    module: MODULE,
    category: CATEGORY,
    order: 3,
    title: 'How to View Available Stock',
    titleMl: 'ലഭ്യമായ സ്റ്റോക്ക് കാണുന്ന വിധം',
    description: 'See every item’s stock count, type, and status; search by name and filter by type.',
    descriptionMl: 'ഓരോ സാധനത്തിന്റെയും സ്റ്റോക്ക് എണ്ണം, തരം, സ്റ്റാറ്റസ് എന്നിവ കാണുക; പേര് കൊണ്ട് തിരയുക, തരം അനുസരിച്ച് ഫിൽട്ടർ ചെയ്യുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    prepare: stockRoom,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to check what is in stock.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. സ്റ്റോക്കിൽ എന്തൊക്കെയുണ്ടെന്ന് എങ്ങനെ നോക്കാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Inventory from the side menu. Each row is an item, with its stock count, its type, and its status.',
        ml: 'സൈഡ് മെനുവിൽ നിന്ന് Inventory തുറക്കുക. ഓരോ വരിയും ഒരു സാധനമാണ്, അതിന്റെ സ്റ്റോക്ക് എണ്ണവും തരവും സ്റ്റാറ്റസും സഹിതം.',
        run: async (d) => {
          await openInventory(d);
          await d.keepThumbnail();
          await d.point(main(d.page).getByRole('table', { name: 'Inventory' }), undefined, 2800);
        },
      },
      {
        en: 'The status shows In Stock, Low Stock, or Out of Stock, worked out from the count and the item’s low-stock level.',
        ml: 'എണ്ണവും സാധനത്തിന്റെ കുറഞ്ഞ സ്റ്റോക്ക് നിലയും നോക്കി സ്റ്റാറ്റസ് In Stock, Low Stock, അല്ലെങ്കിൽ Out of Stock എന്ന് കാണിക്കുന്നു.',
        run: (d) => d.point(main(d.page).getByRole('columnheader', { name: 'Status' }), 'Status', 2400),
      },
      {
        en: 'To find an item, type its name, and click Search.',
        ml: 'ഒരു സാധനം കണ്ടെത്താൻ അതിന്റെ പേര് ടൈപ്പ് ചെയ്ത് Search ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          await d.type(main(d.page).getByRole('textbox', { name: 'Search items' }), 'towel');
          await d.click(main(d.page).getByRole('button', { name: 'Search', exact: true }));
          await d.wait(1400);
          await main(d.page).getByRole('textbox', { name: 'Search items' }).fill('');
          await d.click(main(d.page).getByRole('button', { name: 'Search', exact: true }));
        },
      },
      {
        en: 'Item type shows only consumable or only reusable items.',
        ml: 'Item type ഉപയോഗിച്ചു തീരുന്നവ മാത്രമോ വീണ്ടും ഉപയോഗിക്കുന്നവ മാത്രമോ കാണിക്കുന്നു.',
        run: async (d) => {
          await d.choose(main(d.page).getByRole('combobox', { name: 'Item type' }), 'Consumable');
          await d.wait(1400);
        },
      },
      { en: 'You can now check your stock at any time. Thank you for watching.', ml: 'ഇനി എപ്പോൾ വേണമെങ്കിലും നിങ്ങളുടെ സ്റ്റോക്ക് നോക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'stock-usage',
    module: MODULE,
    category: CATEGORY,
    order: 4,
    title: 'How to Record Stock Used',
    titleMl: 'ഉപയോഗിച്ച സ്റ്റോക്ക് രേഖപ്പെടുത്തുന്ന വിധം',
    description: 'Take used, damaged, or lost stock off an item with Remove stock, or correct it after a count.',
    descriptionMl: 'ഉപയോഗിച്ചതോ കേടായതോ നഷ്ടപ്പെട്ടതോ ആയ സ്റ്റോക്ക് Remove stock വഴി കുറയ്ക്കുക, അല്ലെങ്കിൽ എണ്ണിയ ശേഷം തിരുത്തുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    prepare: stockRoom,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to record stock that is used up or damaged.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഉപയോഗിച്ചു തീർന്നതോ കേടായതോ ആയ സ്റ്റോക്ക് എങ്ങനെ രേഖപ്പെടുത്താമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Inventory. Open the item’s actions button, and choose Adjust stock. Choose Remove stock.',
        ml: 'Inventory തുറക്കുക. സാധനത്തിന്റെ ആക്ഷൻസ് ബട്ടൺ തുറന്ന് Adjust stock തിരഞ്ഞെടുക്കുക. Remove stock തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          await openInventory(d);
          await adjust(d, 'Bath towel', 'Remove stock', '2', 'Two towels torn, sent for disposal');
          await d.keepThumbnail();
        },
      },
      {
        en: 'Enter the quantity, and the reason, for example two towels torn. A reason is always required.',
        ml: 'എണ്ണവും കാരണവും നൽകുക, ഉദാഹരണത്തിന് രണ്ട് ടവലുകൾ കീറി. കാരണം എപ്പോഴും നിർബന്ധമാണ്.',
        run: (d) => d.point(dialog(d.page, 'Adjust stock of Bath towel'), undefined, 2600),
      },
      { en: 'Click Save adjustment. The stock count goes down.', ml: 'Save adjustment ക്ലിക്ക് ചെയ്യുക. സ്റ്റോക്ക് എണ്ണം കുറയുന്നു.', run: (d) => saveAdjustment(d, 'Bath towel') },
      {
        en: 'After a stock count in the store room, use Set counted stock to enter the exact number you counted.',
        ml: 'സ്റ്റോർ റൂമിൽ സ്റ്റോക്ക് എണ്ണിയ ശേഷം, എണ്ണിയ കൃത്യമായ സംഖ്യ നൽകാൻ Set counted stock ഉപയോഗിക്കുക.',
        run: async (d) => {
          await itemAction(d, 'Mineral water bottle', 'Adjust stock');
          const form = dialog(d.page, 'Adjust stock of Mineral water bottle');
          await d.click(form.getByRole('radio', { name: 'Set counted stock' }));
          await d.type(field(form, 'Counted stock'), '45');
          await d.type(field(form, 'Reason'), 'Monthly stock count');
          await saveAdjustment(d, 'Mineral water bottle');
        },
      },
      { en: 'What guests use, like water bottles from the room, is recorded at check-out. The next video shows how. Thank you for watching.', ml: 'റൂമിലെ വാട്ടർ ബോട്ടിലുകൾ പോലെ അതിഥികൾ ഉപയോഗിക്കുന്നവ ചെക്ക്-ഔട്ട് സമയത്ത് രേഖപ്പെടുത്തുന്നു. എങ്ങനെയെന്ന് അടുത്ത വീഡിയോയിൽ കാണാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'automatic-stock',
    module: MODULE,
    category: CATEGORY,
    order: 5,
    title: 'How Stock Goes Down Automatically',
    titleMl: 'സ്റ്റോക്ക് സ്വയം കുറയുന്ന വിധം',
    description: 'Record what a guest used on the checkout page; the item’s stock goes down by itself and the history shows it.',
    descriptionMl: 'അതിഥി ഉപയോഗിച്ചത് ചെക്ക്-ഔട്ട് പേജിൽ രേഖപ്പെടുത്തുക; സാധനത്തിന്റെ സ്റ്റോക്ക് സ്വയം കുറയുകയും ചരിത്രത്തിൽ കാണിക്കുകയും ചെയ്യും.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    prepare: stockRoom,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will see how stock goes down by itself when guests use consumable items.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. അതിഥികൾ ഉപയോഗിച്ചു തീരുന്ന സാധനങ്ങൾ ഉപയോഗിക്കുമ്പോൾ സ്റ്റോക്ക് എങ്ങനെ സ്വയം കുറയുന്നു എന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Check-in, and click Check out on the guest’s row. The checkout page has a Consumables used section.',
        ml: 'Check-in തുറന്ന് അതിഥിയുടെ വരിയിലെ Check out ക്ലിക്ക് ചെയ്യുക. ചെക്ക്-ഔട്ട് പേജിൽ Consumables used എന്ന ഭാഗമുണ്ട്.',
        run: async (d) => {
          await d.click(nav(d.page).getByRole('link', { name: 'Check-in', exact: true }));
          await d.page.getByRole('heading', { name: 'Check-in', level: 1 }).waitFor();
          await d.click(main(d.page).getByRole('link', { name: 'Check out room 101' }));
          await main(d.page).getByRole('region', { name: 'Consumables used' }).waitFor();
          await d.point(main(d.page).getByRole('region', { name: 'Consumables used' }), undefined, 1600);
        },
      },
      {
        en: 'Choose the item the guest used, with the number in stock shown next to it, and enter the quantity. Here, two water bottles.',
        ml: 'അതിഥി ഉപയോഗിച്ച സാധനം തിരഞ്ഞെടുക്കുക, സ്റ്റോക്കിലുള്ള എണ്ണം അതിനടുത്ത് കാണാം, എണ്ണം നൽകുക. ഇവിടെ രണ്ട് വാട്ടർ ബോട്ടിലുകൾ.',
        run: async (d) => {
          const form = main(d.page).getByRole('form', { name: 'Record consumption' });
          const select = field(form, 'Item used');
          await d.moveTo(select);
          const option = (await select.locator('option').filter({ hasText: 'Mineral water bottle' }).first().textContent())!.trim();
          await d.choose(select, option);
          await d.type(field(form, 'Quantity'), '2');
          await d.keepThumbnail();
        },
      },
      {
        en: 'Click Record. The two bottles are listed, and taken off the stock at once.',
        ml: 'Record ക്ലിക്ക് ചെയ്യുക. രണ്ട് ബോട്ടിലുകളും ലിസ്റ്റിൽ വരുന്നു, ഉടൻ തന്നെ സ്റ്റോക്കിൽ നിന്ന് കുറയ്ക്കുന്നു.',
        run: async (d) => {
          await d.click(main(d.page).getByRole('form', { name: 'Record consumption' }).getByRole('button', { name: 'Record' }));
          await main(d.page).getByRole('list', { name: 'Recorded consumption' }).waitFor();
          await d.point(main(d.page).getByRole('list', { name: 'Recorded consumption' }), undefined, 2000);
        },
      },
      {
        en: 'Open Inventory. The water bottles now show two fewer. Removing a recorded item puts the stock back.',
        ml: 'Inventory തുറക്കുക. വാട്ടർ ബോട്ടിലുകൾ ഇപ്പോൾ രണ്ടെണ്ണം കുറവാണ്. രേഖപ്പെടുത്തിയ സാധനം നീക്കം ചെയ്താൽ സ്റ്റോക്ക് തിരികെ വരും.',
        run: async (d) => {
          await openInventory(d);
          await d.point(itemRow(d.page, 'Mineral water bottle'), undefined, 2600);
        },
      },
      { en: 'Only consumable items are recorded this way; reusable items like towels are not used up. Thank you for watching.', ml: 'ഉപയോഗിച്ചു തീരുന്ന സാധനങ്ങൾ മാത്രമേ ഇങ്ങനെ രേഖപ്പെടുത്തൂ; ടവൽ പോലുള്ള വീണ്ടും ഉപയോഗിക്കുന്നവ തീർന്നുപോകുന്നില്ല. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'inventory-transactions',
    module: MODULE,
    category: CATEGORY,
    order: 6,
    title: 'How to View Inventory Transactions',
    titleMl: 'ഇൻവെന്ററി ഇടപാടുകൾ കാണുന്ന വിധം',
    description: 'Open an item’s stock history: every addition, removal, count, and guest use, with who did it and why.',
    descriptionMl: 'ഒരു സാധനത്തിന്റെ സ്റ്റോക്ക് ചരിത്രം തുറക്കുക: ഓരോ കൂട്ടലും കുറയ്ക്കലും എണ്ണലും അതിഥി ഉപയോഗവും, ആര് ചെയ്തു, എന്തിന് എന്നതു സഹിതം.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    prepare: async (api) => {
      await stockRoom(api);
      const list = await callApi<{ id: string; name: string }[]>(api, 'GET', '/inventory/items');
      const towel = list.find((item) => item.name === 'Bath towel')!;
      await callApi(api, 'POST', `/inventory/items/${towel.id}/adjustments`, { change: 20, reason: 'New towels delivered' });
    },
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to see every change to an item’s stock.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഒരു സാധനത്തിന്റെ സ്റ്റോക്കിലെ ഓരോ മാറ്റവും എങ്ങനെ കാണാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      { en: 'Open Inventory from the side menu.', ml: 'സൈഡ് മെനുവിൽ നിന്ന് Inventory തുറക്കുക.', run: (d) => openInventory(d) },
      {
        en: 'Open the item’s actions button, and choose Stock history.',
        ml: 'സാധനത്തിന്റെ ആക്ഷൻസ് ബട്ടൺ തുറന്ന് Stock history തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          await itemAction(d, 'Bath towel', 'Stock history');
          await d.page.getByRole('table', { name: 'Stock history' }).waitFor();
          await d.keepThumbnail();
        },
      },
      {
        en: 'Each row is one change: the date and time, the kind of change, the count before and after, the reason, and the user who made it.',
        ml: 'ഓരോ വരിയും ഒരു മാറ്റമാണ്: തീയതിയും സമയവും, മാറ്റത്തിന്റെ തരം, മുമ്പും ശേഷവുമുള്ള എണ്ണം, കാരണം, ചെയ്ത ആൾ.',
        run: (d) => d.point(d.page.getByRole('table', { name: 'Stock history' }), undefined, 3600),
      },
      {
        en: 'Item added is the first count. Stock adjusted is a change made with a reason. Guest consumption is what a guest used at check-out.',
        ml: 'Item added ആദ്യത്തെ എണ്ണമാണ്. Stock adjusted കാരണം സഹിതം വരുത്തിയ മാറ്റമാണ്. Guest consumption ചെക്ക്-ഔട്ട് സമയത്ത് അതിഥി ഉപയോഗിച്ചതാണ്.',
        run: (d) => d.wait(3000),
      },
      {
        en: 'Close the history with the close button.',
        ml: 'ക്ലോസ് ബട്ടൺ ഉപയോഗിച്ച് ചരിത്രം അടയ്ക്കുക.',
        run: async (d) => {
          await d.click(d.page.getByRole('dialog', { name: /^Stock history of/ }).getByRole('button', { name: 'Close' }));
        },
      },
      { en: 'You can now trace every change in your stock. Thank you for watching.', ml: 'ഇനി നിങ്ങളുടെ സ്റ്റോക്കിലെ ഓരോ മാറ്റവും കണ്ടെത്താം. കണ്ടതിന് നന്ദി.' },
    ],
  },
  {
    id: 'low-stock',
    module: MODULE,
    category: CATEGORY,
    order: 7,
    title: 'How to Watch Low-Stock Items',
    titleMl: 'സ്റ്റോക്ക് കുറഞ്ഞ സാധനങ്ങൾ ശ്രദ്ധിക്കുന്ന വിധം',
    description: 'Set each item’s low-stock level, and spot Low Stock and Out of Stock items in the Inventory list.',
    descriptionMl: 'ഓരോ സാധനത്തിന്റെയും കുറഞ്ഞ സ്റ്റോക്ക് നില നൽകുക, Inventory ലിസ്റ്റിൽ Low Stock, Out of Stock സാധനങ്ങൾ കണ്ടെത്തുക.',
    role: 'MANAGER',
    scene: 'busy',
    start: '/dashboard',
    prepare: stockRoom,
    steps: [
      { en: 'Welcome to CloudMyHotel. In this video, you will learn how to see which items are running low.', ml: 'CloudMyHotel-ലേക്ക് സ്വാഗതം. ഏതൊക്കെ സാധനങ്ങൾ തീരാറായി എന്ന് എങ്ങനെ കാണാമെന്ന് ഈ വീഡിയോയിൽ കാണാം.', run: (d) => d.wait(1200) },
      {
        en: 'Open Inventory. The Status column shows Low Stock when an item is at or below its low-stock level, and Out of Stock at zero.',
        ml: 'Inventory തുറക്കുക. ഒരു സാധനം അതിന്റെ കുറഞ്ഞ സ്റ്റോക്ക് നിലയിലോ അതിന് താഴെയോ ആകുമ്പോൾ Status കോളം Low Stock എന്നും, പൂജ്യമാകുമ്പോൾ Out of Stock എന്നും കാണിക്കും.',
        run: async (d) => {
          await openInventory(d);
          await d.keepThumbnail();
          await d.point(itemRow(d.page, 'Shampoo sachet'), 'Low Stock', 2000);
          await d.point(itemRow(d.page, 'Tea bags'), 'Out of Stock', 2000);
        },
      },
      {
        en: 'To change the level, open the item’s actions button, and choose Edit.',
        ml: 'നില മാറ്റാൻ സാധനത്തിന്റെ ആക്ഷൻസ് ബട്ടൺ തുറന്ന് Edit തിരഞ്ഞെടുക്കുക.',
        run: async (d) => {
          await itemAction(d, 'Mineral water bottle', 'Edit');
          await dialog(d.page, 'Edit Mineral water bottle').waitFor();
        },
      },
      {
        en: 'Set Low stock at, for example fifty, and click Save item.',
        ml: 'Low stock at നൽകുക, ഉദാഹരണത്തിന് അമ്പത്, Save item ക്ലിക്ക് ചെയ്യുക.',
        run: async (d) => {
          const form = dialog(d.page, 'Edit Mineral water bottle');
          await d.type(field(form, 'Low stock at'), '50');
          await d.click(form.getByRole('button', { name: 'Save item' }));
          await form.waitFor({ state: 'hidden', timeout: 20_000 });
        },
      },
      { en: 'With 48 bottles, the water is now Low Stock too. Check this list before you place your orders.', ml: '48 ബോട്ടിലുകൾ മാത്രമുള്ളതിനാൽ വെള്ളവും ഇപ്പോൾ Low Stock ആണ്. ഓർഡർ ചെയ്യുന്നതിന് മുമ്പ് ഈ ലിസ്റ്റ് നോക്കുക.', run: (d) => d.point(itemRow(d.page, 'Mineral water bottle'), undefined, 2800) },
      { en: 'You can now keep an eye on low stock. Thank you for watching.', ml: 'ഇനി കുറഞ്ഞ സ്റ്റോക്ക് ശ്രദ്ധിക്കാം. കണ്ടതിന് നന്ദി.' },
    ],
  },
];
