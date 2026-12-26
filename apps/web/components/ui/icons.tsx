// The app's single icon set: Google's Material Symbols Outlined (weight 400, the same icon font the reference app uses),
// self-hosted from the "material-symbols" package. Every icon in the app goes through <Icon>, so the whole set can be
// changed here. Icons are decorative (hidden from screen readers); the surrounding text carries the meaning.
import type { CSSProperties, HTMLAttributes } from 'react';
import 'material-symbols/outlined.css';

// App icon names mapped to Material Symbols ligatures.
const SYMBOLS = {
  hotel: 'hotel',
  building: 'apartment',
  briefcase: 'work',
  concierge: 'room_service',
  dashboard: 'dashboard',
  roomStatus: 'grid_view',
  floors: 'layers',
  tag: 'sell',
  bed: 'bed',
  users: 'group',
  calendarCheck: 'event_available',
  calendar: 'calendar_month',
  roomGrid: 'view_module',
  list: 'list_alt',
  groups: 'groups',
  hall: 'meeting_room',
  sparkles: 'auto_awesome',
  key: 'key',
  settings: 'settings',
  logOut: 'logout',
  menu: 'menu',
  chevronLeft: 'chevron_left',
  chevronRight: 'chevron_right',
  chevronDown: 'expand_more',
  firstPage: 'first_page',
  lastPage: 'last_page',
  close: 'close',
  bell: 'notifications',
  search: 'search',
  plus: 'add',
  reset: 'restart_alt',
  minus: 'remove',
  user: 'person',
  inbox: 'inbox',
  // Customer enquiries: a person with a headset, the usual customer-contact sign (owner request 2026-11-30, clearer than
  // the inbox).
  enquiry: 'support_agent',
  trash: 'delete',
  archive: 'inventory_2',
  edit: 'edit',
  moreVertical: 'more_vert',
  toggleOn: 'toggle_on',
  toggleOff: 'toggle_off',
  filter: 'filter_list',
  sliders: 'tune',
  refresh: 'refresh',
  info: 'info',
  mapPin: 'location_on',
  eye: 'visibility',
  eyeOff: 'visibility_off',
  arrowLeft: 'arrow_back',
  arrowRight: 'arrow_forward',
  checkCircle: 'check_circle',
  radioOff: 'radio_button_unchecked',
  check: 'check',
  alertTriangle: 'warning',
  error: 'error',
  arrivals: 'south_west',
  departures: 'north_east',
  clipboard: 'assignment',
  shield: 'verified_user',
  lock: 'lock',
  mail: 'mail',
  spinner: 'progress_activity',
  upload: 'upload',
  cloudUpload: 'cloud_upload',
  download: 'download',
  excel: 'table_view',
  pdf: 'picture_as_pdf',
  importFile: 'upload_file',
  image: 'image',
  // Login Page settings in the Super Admin console (2026-12-23).
  palette: 'palette',
  addPhoto: 'add_photo_alternate',
  file: 'description',
  idCard: 'badge',
  swap: 'swap_horiz',
  roomSearch: 'manage_search',
  badge: 'badge',
  campaign: 'campaign',
  offer: 'local_offer',
  send: 'send',
  pending: 'schedule_send',
  globe: 'language',
  qrCode: 'qr_code_2',
  build: 'build',
  payments: 'payments',
  darkMode: 'dark_mode',
  lightMode: 'light_mode',
  camera: 'photo_camera',
  arrowUp: 'arrow_upward',
  arrowDown: 'arrow_downward',
  star: 'star',
  reports: 'bar_chart',
  // Video Tutorials (owner request 2026-12-05).
  play: 'play_circle',
  subtitles: 'subtitles',
  replay10: 'replay_10',
  forward10: 'forward_10',
  speed: 'speed',
  translate: 'translate',
  // Help Center (owner request 2026-12-05).
  help: 'help',
  article: 'article',
  menuBook: 'menu_book',
  // Guest Engagement (owner request 2026-12-06).
  reviews: 'reviews',
  storefront: 'storefront',
  insights: 'insights',
  schedule: 'schedule',
  sync: 'sync',
  link: 'link',
  linkOff: 'link_off',
  gift: 'redeem',
  copy: 'content_copy',
  // QR room service (owner request 2026-12-24).
  restaurant: 'restaurant',
  category: 'category',
  print: 'print',
  cart: 'shopping_cart',
  history: 'history',
  // AI Assistant (owner request 2026-12-12).
  assistant: 'smart_toy',
  mic: 'mic',
  stop: 'stop_circle',
  volumeUp: 'volume_up',
  volumeOff: 'volume_off',
  chat: 'chat',
  // Subscription popup (owner request 2026-12-08 "change popup like this").
  rocket: 'rocket_launch',
  award: 'workspace_premium',
  // Partner expenses (owner request 2026-12-09).
  wallet: 'account_balance_wallet',
  receipt: 'receipt_long',
  // Reseller landing page (owner request 2026-12-10).
  phone: 'call',
  percent: 'percent',
  renew: 'autorenew',
  package: 'package_2',
  currencies: 'currency_exchange',
  chevronUp: 'expand_less',
  // AC / Non-AC room types (owner request 2026-12-22).
  snowflake: 'ac_unit',
  fan: 'mode_fan',
  // The CMS page builder (owner request 2026-12-24).
  undo: 'undo',
  redo: 'redo',
  desktop: 'desktop_windows',
  tablet: 'tablet_mac',
  smartphone: 'smartphone',
  layers: 'layers',
  widgets: 'widgets',
  dragIndicator: 'drag_indicator',
  web: 'web',
} as const;

// Every available icon name.
export type IconName = keyof typeof SYMBOLS;

// Every icon name, and a check for names typed by people (the CMS page builder, owner request 2026-12-24).
export const ICON_NAMES = Object.keys(SYMBOLS) as IconName[];
export const isIconName = (name: string): name is IconName => Object.hasOwn(SYMBOLS, name);

// Props: the icon name, an optional filled style (used for the active menu entry, as in the reference), and normal span
// attributes. The size comes from the h-* class in className (h-5 = 20px), the colour from the text colour.
export interface IconProps extends HTMLAttributes<HTMLSpanElement> {
  name: IconName;
  filled?: boolean;
}

// Converts a Tailwind height class (h-4, h-4.5, h-[18px]) into a pixel font size for the icon glyph; defaults to 20px.
function sizeFromClass(className: string): number {
  const arbitrary = /(?:^|\s)h-\[(\d+(?:\.\d+)?)px\]/.exec(className);
  if (arbitrary) return Number(arbitrary[1]);
  const scale = /(?:^|\s)h-(\d+(?:\.\d+)?)(?:\s|$)/.exec(className);
  return scale ? Number(scale[1]) * 4 : 20;
}

// Renders one decorative icon.
export function Icon({ name, filled = false, className = 'h-5 w-5', style, ...rest }: IconProps) {
  const size = sizeFromClass(className);
  const glyphStyle: CSSProperties = {
    fontSize: size,
    width: size,
    height: size,
    fontVariationSettings: `'FILL' ${filled ? 1 : 0}, 'wght' 400, 'GRAD' 0, 'opsz' 24`,
    ...style,
  };
  return (
    <span aria-hidden="true" className={`material-symbols-outlined inline-flex shrink-0 select-none items-center justify-center overflow-hidden leading-none ${className}`} style={glyphStyle} {...rest}>
      {SYMBOLS[name]}
    </span>
  );
}
