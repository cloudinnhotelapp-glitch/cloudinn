// The tutorial library (owner request 2026-12-05): the tutorial categories and every tutorial, scripted or still planned.
// Scripts live in modules/<letter>-*.ts; the checklist of planned tutorials is in planned.ts.
import type { PlannedTutorial, TutorialScript } from './kit/types';
import { gettingStarted } from './modules/a-getting-started';
import { dashboard } from './modules/b-dashboard';
import { roomManagement } from './modules/c-room-management';
import { guestManagement } from './modules/d-guest-management';
import { reservations } from './modules/e-reservations';
import { checkIn } from './modules/f-check-in';
import { checkOut } from './modules/g-check-out';
import { billing } from './modules/h-billing';
import { inventory } from './modules/i-inventory';
import { food } from './modules/j-food';
import { staff } from './modules/k-staff';
import { reports } from './modules/l-reports';
import { website } from './modules/m-website';
import { enquiries } from './modules/n-enquiries';
import { maintenance } from './modules/o-maintenance';
import { settings } from './modules/p-settings';
import { other } from './modules/q-other';
import { PLANNED } from './planned';

// Category names (as in the video_tutorial_categories table).
export const CATEGORY_NAMES: Record<string, { en: string; ml: string }> = {
  'getting-started': { en: 'Getting Started with CloudMyHotel', ml: 'CloudMyHotel ഉപയോഗിച്ചു തുടങ്ങാം' },
  'dashboard-overview': { en: 'Dashboard Overview', ml: 'ഡാഷ്‌ബോർഡ് പരിചയം' },
  'room-management': { en: 'Room Management', ml: 'റൂം മാനേജ്‌മെന്റ്' },
  'guest-management': { en: 'Guest Management', ml: 'അതിഥി മാനേജ്‌മെന്റ്' },
  'reservations-and-bookings': { en: 'Reservations and Bookings', ml: 'റിസർവേഷനുകളും ബുക്കിംഗുകളും' },
  'check-in-process': { en: 'Check-in Process', ml: 'ചെക്ക്-ഇൻ ചെയ്യുന്ന വിധം' },
  'guest-registration-card': { en: 'Guest Registration Card (GRC)', ml: 'ഗസ്റ്റ് രജിസ്ട്രേഷൻ കാർഡ് (GRC)' },
  'check-out-process': { en: 'Check-out Process', ml: 'ചെക്ക്-ഔട്ട് ചെയ്യുന്ന വിധം' },
  'billing-and-payments': { en: 'Billing and Payments', ml: 'ബില്ലിംഗും പേയ്‌മെന്റുകളും' },
  'discounts-and-additional-charges': { en: 'Discounts and Additional Charges', ml: 'ഡിസ്‌കൗണ്ടുകളും അധിക ചാർജുകളും' },
  'inventory-management': { en: 'Inventory Management', ml: 'ഇൻവെന്ററി മാനേജ്‌മെന്റ്' },
  'food-and-restaurant-billing': { en: 'Food and Restaurant Billing', ml: 'ഭക്ഷണവും റെസ്റ്റോറന്റ് ബില്ലിംഗും' },
  'staff-management': { en: 'Staff Management', ml: 'സ്റ്റാഫ് മാനേജ്‌മെന്റ്' },
  'reports-and-analytics': { en: 'Reports and Analytics', ml: 'റിപ്പോർട്ടുകളും വിശകലനവും' },
  'hotel-website-builder': { en: 'Hotel Website Builder', ml: 'ഹോട്ടൽ വെബ്സൈറ്റ് നിർമ്മാണം' },
  'enquiry-management': { en: 'Enquiry Management', ml: 'എൻക്വയറി മാനേജ്‌മെന്റ്' },
  'maintenance-management': { en: 'Maintenance Management', ml: 'മെയിന്റനൻസ് മാനേജ്‌മെന്റ്' },
  'business-settings': { en: 'Business Settings', ml: 'ബിസിനസ് ക്രമീകരണങ്ങൾ' },
  'subscription-and-account-access': { en: 'Subscription and Account Access', ml: 'സബ്‌സ്‌ക്രിപ്‌ഷനും അക്കൗണ്ട് ആക്‌സസും' },
};

// Every tutorial with a recording script.
export const SCRIPTS: TutorialScript[] = [...gettingStarted, ...dashboard, ...roomManagement, ...guestManagement, ...reservations, ...checkIn, ...checkOut, ...billing, ...inventory, ...food, ...staff, ...reports, ...website, ...enquiries, ...maintenance, ...settings, ...other];

// Every tutorial still to be scripted (the rest of the checklist).
export const PLANNED_TUTORIALS: PlannedTutorial[] = PLANNED.filter((planned) => !SCRIPTS.some((script) => script.id === planned.id));
