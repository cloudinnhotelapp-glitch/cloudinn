// CMS pages built by the Super Admin with the page builder (owner requests 2026-12-24 "add cms pages menu in super admin
// leftsidebar to edit /home and /reseller pages like page builder and add option to add new pages", "cms page builder like
// wordpress elementor"). A page is a list of blocks (widgets); each block has its own content fields and the same style
// fields. Shared by the server (which checks every block before saving) and the browser (builder and public pages).

// The widgets of the builder, in the order the widget panel shows them.
export const CMS_BLOCK_TYPES = [
  'navbar',
  'hero',
  'heading',
  'text',
  'image',
  'imageText',
  'buttons',
  'features',
  'steps',
  'faq',
  'cta',
  'video',
  'spacer',
  'divider',
  'widget',
  'footer',
] as const;
export type CmsBlockType = (typeof CMS_BLOCK_TYPES)[number];

export const CMS_BLOCK_LABELS: Readonly<Record<CmsBlockType, string>> = {
  navbar: 'Header menu',
  hero: 'Hero banner',
  heading: 'Heading',
  text: 'Text',
  image: 'Image',
  imageText: 'Image and text',
  buttons: 'Buttons',
  features: 'Feature cards',
  steps: 'Numbered steps',
  faq: 'FAQ',
  cta: 'Call to action',
  video: 'Video',
  spacer: 'Spacer',
  divider: 'Divider',
  widget: 'Built-in section',
  footer: 'Footer',
};

// The built-in interactive sections of the existing pages (forms and tabs that need the app's own code).
export const CMS_WIDGETS = ['pricingContact', 'demoForm', 'resellerOffer', 'resellerVideos'] as const;
export type CmsWidget = (typeof CMS_WIDGETS)[number];
export const CMS_WIDGET_LABELS: Readonly<Record<CmsWidget, string>> = {
  pricingContact: 'Pricing and Contact us form',
  demoForm: 'Request demo form',
  resellerOffer: 'Reseller commission and packages tabs',
  resellerVideos: 'Feature videos',
};

// Pictures beside a hero banner when no image is chosen: the examples of the existing pages.
export const CMS_HERO_ILLUSTRATIONS = ['none', 'roomBoard', 'resellerWallet'] as const;
export type CmsHeroIllustration = (typeof CMS_HERO_ILLUSTRATIONS)[number];

export interface CmsButton {
  label: string;
  href: string;
  /** primary: filled amber; brand: filled green; outline: bordered. */
  style: 'primary' | 'brand' | 'outline';
  /** A Material Symbols icon name from the app's icon set, or empty. */
  icon: string;
}
export interface CmsLink {
  label: string;
  href: string;
}
export interface CmsItem {
  icon: string;
  title: string;
  body: string;
}
export interface CmsQuestion {
  q: string;
  a: string;
}

// Content of each widget.
export interface CmsBlockProps {
  navbar: { brandHref: string; badge: string; links: CmsLink[]; buttons: CmsButton[] };
  hero: { eyebrow: string; title: string; highlight: string; subtitle: string; buttons: CmsButton[]; bullets: string[]; imageUrl: string; imageAlt: string; illustration: CmsHeroIllustration };
  heading: { eyebrow: string; title: string; intro: string; level: 'h1' | 'h2' | 'h3' };
  text: { body: string };
  image: { url: string; alt: string; caption: string; maxWidth: 'sm' | 'md' | 'lg' | 'full'; rounded: boolean };
  imageText: { imageUrl: string; imageAlt: string; imageSide: 'left' | 'right'; eyebrow: string; title: string; body: string; buttons: CmsButton[] };
  buttons: { buttons: CmsButton[] };
  features: { eyebrow: string; title: string; intro: string; columns: 2 | 3 | 4; cardStyle: 'card' | 'plain'; items: CmsItem[] };
  steps: { eyebrow: string; title: string; intro: string; items: CmsItem[] };
  faq: { eyebrow: string; title: string; items: CmsQuestion[] };
  cta: { title: string; body: string; buttons: CmsButton[] };
  video: { url: string; title: string };
  spacer: { size: 'sm' | 'md' | 'lg' | 'xl' };
  divider: { width: 'narrow' | 'full' };
  widget: { name: CmsWidget };
  footer: { text: string; links: CmsLink[]; mobileContact: boolean };
}

// Style fields of every block.
export interface CmsBlockStyle {
  /** "#rrggbb", or empty for none (the page's white). */
  background: string;
  /** light: white text for dark backgrounds; dark: the usual dark text. */
  text: 'dark' | 'light';
  paddingY: 'none' | 'sm' | 'md' | 'lg' | 'xl';
  align: 'left' | 'center' | 'right';
  /** The block's anchor for menu links such as "#features" (letters, digits, dashes), or empty. */
  anchor: string;
  hideOn: 'none' | 'mobile' | 'desktop';
}

export type CmsBlock = { [T in CmsBlockType]: { id: string; type: T; props: CmsBlockProps[T]; style: CmsBlockStyle } }[CmsBlockType];

export const CMS_DEFAULT_STYLE: CmsBlockStyle = { background: '', text: 'dark', paddingY: 'md', align: 'left', anchor: '', hideOn: 'none' };

// A new block of a type, with sample content to edit.
export function newCmsBlock(type: CmsBlockType, id: string): CmsBlock {
  const style = { ...CMS_DEFAULT_STYLE };
  const button = (label: string, style: CmsButton['style'] = 'brand'): CmsButton => ({ label, href: '#', style, icon: '' });
  switch (type) {
    case 'navbar':
      return { id, type, style: { ...style, paddingY: 'none' }, props: { brandHref: '/home', badge: '', links: [{ label: 'Features', href: '#features' }], buttons: [button('Contact us')] } };
    case 'hero':
      return { id, type, style: { ...style, background: '#2d7d62', text: 'light', paddingY: 'xl' }, props: { eyebrow: 'For hotels and resorts', title: 'Your big headline', highlight: '', subtitle: 'One or two lines that explain the offer.', buttons: [button('Get started', 'primary')], bullets: [], imageUrl: '', imageAlt: '', illustration: 'none' } };
    case 'heading':
      return { id, type, style: { ...style, align: 'center' }, props: { eyebrow: '', title: 'Section heading', intro: '', level: 'h2' } };
    case 'text':
      return { id, type, style, props: { body: 'Write your text here. Use **bold** for bold words and [link text](https://example.com) for links.\n\nA blank line starts a new paragraph.' } };
    case 'image':
      return { id, type, style: { ...style, align: 'center' }, props: { url: '', alt: '', caption: '', maxWidth: 'lg', rounded: true } };
    case 'imageText':
      return { id, type, style, props: { imageUrl: '', imageAlt: '', imageSide: 'right', eyebrow: '', title: 'A title beside a picture', body: 'Tell the story here.', buttons: [] } };
    case 'buttons':
      return { id, type, style: { ...style, align: 'center' }, props: { buttons: [button('Click here')] } };
    case 'features':
      return { id, type, style, props: { eyebrow: 'Features', title: 'What you get', intro: '', columns: 3, cardStyle: 'card', items: [{ icon: 'star', title: 'Feature', body: 'What it does.' }] } };
    case 'steps':
      return { id, type, style, props: { eyebrow: 'How it works', title: 'In a few steps', intro: '', items: [{ icon: 'send', title: 'First step', body: 'What happens.' }] } };
    case 'faq':
      return { id, type, style: { ...style, background: '#f8fafc' }, props: { eyebrow: 'Questions', title: 'Frequently asked questions', items: [{ q: 'A question?', a: 'The answer.' }] } };
    case 'cta':
      return { id, type, style, props: { title: 'Ready to start?', body: 'One line that invites the visitor.', buttons: [button('Get started', 'primary')] } };
    case 'video':
      return { id, type, style: { ...style, align: 'center' }, props: { url: '', title: '' } };
    case 'spacer':
      return { id, type, style: { ...style, paddingY: 'none' }, props: { size: 'md' } };
    case 'divider':
      return { id, type, style: { ...style, paddingY: 'sm' }, props: { width: 'full' } };
    case 'widget':
      return { id, type, style: { ...style, paddingY: 'none' }, props: { name: 'demoForm' } };
    case 'footer':
      return { id, type, style: { ...style, paddingY: 'sm' }, props: { text: '© CloudMyHotel', links: [], mobileContact: false } };
  }
}

// Limits checked on both sides.
export const CMS_LIMITS = { maxBlocks: 80, maxItems: 24, maxButtons: 6, maxLinks: 12, maxBullets: 8, shortText: 200, longText: 6000, maxJsonBytes: 400_000 } as const;
export const CMS_SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
export const CMS_SYSTEM_SLUGS = ['home', 'reseller'] as const;
// The public address of a page.
export function cmsPagePath(slug: string): string {
  return slug === 'home' ? '/home' : slug === 'reseller' ? '/reseller' : `/pages/${slug}`;
}

// A link may go to a page of the site ("/…"), an anchor ("#…"), a web address (http/https), an e-mail, or a phone number.
export function isSafeCmsHref(href: string): boolean {
  if (href === '') return true;
  if (/^\/(?!\/)/.test(href) || /^#[A-Za-z0-9_-]*$/.test(href)) return true;
  return /^(https?:\/\/[^\s"'<>]+|mailto:[^\s"'<>]+|tel:\+?[0-9 ()-]{3,20})$/i.test(href);
}
// Pictures: an uploaded CMS picture, a page of the site, or an https address.
export function isSafeCmsImage(url: string): boolean {
  return url === '' || /^\/(?!\/)[^\s"'<>]*$/.test(url) || /^https:\/\/[^\s"'<>]+$/i.test(url);
}
// The YouTube video id of a link, or null.
export function youTubeId(url: string): string | null {
  const match = /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(url.trim());
  return match ? match[1]! : null;
}

const oneOf = <T extends string | number>(value: unknown, options: readonly T[]): value is T => options.includes(value as T);

// Reads a page's blocks: returns the cleaned blocks, or the problems found (messages for the Super Admin).
export function checkCmsBlocks(input: unknown): { blocks: CmsBlock[]; problems: string[] } {
  const problems: string[] = [];
  if (!Array.isArray(input)) return { blocks: [], problems: ['The page content is not a list of blocks.'] };
  if (input.length > CMS_LIMITS.maxBlocks) problems.push(`A page can have at most ${CMS_LIMITS.maxBlocks} blocks.`);
  if (JSON.stringify(input).length > CMS_LIMITS.maxJsonBytes) problems.push('The page is too large. Remove some blocks or shorten the text.');
  const blocks: CmsBlock[] = [];
  const ids = new Set<string>();
  input.slice(0, CMS_LIMITS.maxBlocks).forEach((raw, index) => {
    const where = `Block ${index + 1}`;
    if (!raw || typeof raw !== 'object') return void problems.push(`${where} is not valid.`);
    const block = raw as Record<string, unknown>;
    if (!oneOf(block.type, CMS_BLOCK_TYPES)) return void problems.push(`${where} has an unknown type.`);
    const type = block.type;
    const label = `${where} (${CMS_BLOCK_LABELS[type]})`;
    const id = typeof block.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(block.id) && !ids.has(block.id) ? block.id : `b${index}-${Math.random().toString(36).slice(2, 8)}`;
    ids.add(id);
    const base = newCmsBlock(type, id);
    const props = (block.props && typeof block.props === 'object' ? block.props : {}) as Record<string, unknown>;
    const style = (block.style && typeof block.style === 'object' ? block.style : {}) as Record<string, unknown>;

    const text = (value: unknown, field: string, max: number = CMS_LIMITS.shortText): string => {
      const result = typeof value === 'string' ? value : '';
      if (result.length > max) problems.push(`${label}: ${field} can have at most ${max} characters.`);
      return result.slice(0, max);
    };
    const href = (value: unknown, field: string): string => {
      const result = text(value, field, 500).trim();
      if (!isSafeCmsHref(result)) {
        problems.push(`${label}: ${field} "${result.slice(0, 60)}" is not an allowed link. Use a page of the site (/…), #anchor, https://…, mailto: or tel:.`);
        return '#';
      }
      return result;
    };
    const image = (value: unknown, field: string): string => {
      const result = text(value, field, 500).trim();
      if (!isSafeCmsImage(result)) {
        problems.push(`${label}: ${field} must be an uploaded picture or an https:// address.`);
        return '';
      }
      return result;
    };
    const icon = (value: unknown): string => (typeof value === 'string' && /^[a-zA-Z0-9]{0,40}$/.test(value) ? value : '');
    const list = <T>(value: unknown, max: number, field: string, read: (item: Record<string, unknown>) => T): T[] => {
      const items = Array.isArray(value) ? value : [];
      if (items.length > max) problems.push(`${label}: at most ${max} ${field}.`);
      return items.slice(0, max).map((item) => read(item && typeof item === 'object' ? (item as Record<string, unknown>) : {}));
    };
    const strings = (value: unknown, max: number, field: string, length: number): string[] => {
      const values = Array.isArray(value) ? value : [];
      if (values.length > max) problems.push(`${label}: at most ${max} ${field}.`);
      return values.slice(0, max).map((item) => text(item, field, length));
    };
    const buttons = (value: unknown) =>
      list(value, CMS_LIMITS.maxButtons, 'buttons', (b): CmsButton => ({ label: text(b.label, 'button text', 60), href: href(b.href, 'button link'), style: oneOf(b.style, ['primary', 'brand', 'outline'] as const) ? b.style : 'brand', icon: icon(b.icon) }));
    const links = (value: unknown) => list(value, CMS_LIMITS.maxLinks, 'links', (l): CmsLink => ({ label: text(l.label, 'link text', 60), href: href(l.href, 'link') }));
    const items = (value: unknown) => list(value, CMS_LIMITS.maxItems, 'items', (i): CmsItem => ({ icon: icon(i.icon), title: text(i.title, 'item title', 120), body: text(i.body, 'item text', 600) }));

    const p = base.props as unknown as Record<string, unknown>;
    switch (type) {
      case 'navbar':
        Object.assign(p, { brandHref: href(props.brandHref, 'logo link'), badge: text(props.badge, 'badge', 30), links: links(props.links), buttons: buttons(props.buttons) });
        break;
      case 'hero':
        Object.assign(p, {
          eyebrow: text(props.eyebrow, 'small heading'),
          title: text(props.title, 'title'),
          highlight: text(props.highlight, 'highlighted words'),
          subtitle: text(props.subtitle, 'subtitle', 600),
          buttons: buttons(props.buttons),
          bullets: strings(props.bullets, CMS_LIMITS.maxBullets, 'ticks', 80),
          imageUrl: image(props.imageUrl, 'picture'),
          imageAlt: text(props.imageAlt, 'picture description'),
          illustration: oneOf(props.illustration, CMS_HERO_ILLUSTRATIONS) ? props.illustration : 'none',
        });
        break;
      case 'heading':
        Object.assign(p, { eyebrow: text(props.eyebrow, 'small heading'), title: text(props.title, 'title'), intro: text(props.intro, 'intro', 600), level: oneOf(props.level, ['h1', 'h2', 'h3'] as const) ? props.level : 'h2' });
        break;
      case 'text':
        Object.assign(p, { body: text(props.body, 'text', CMS_LIMITS.longText) });
        break;
      case 'image':
        Object.assign(p, { url: image(props.url, 'picture'), alt: text(props.alt, 'picture description'), caption: text(props.caption, 'caption'), maxWidth: oneOf(props.maxWidth, ['sm', 'md', 'lg', 'full'] as const) ? props.maxWidth : 'lg', rounded: props.rounded !== false });
        break;
      case 'imageText':
        Object.assign(p, {
          imageUrl: image(props.imageUrl, 'picture'),
          imageAlt: text(props.imageAlt, 'picture description'),
          imageSide: props.imageSide === 'left' ? 'left' : 'right',
          eyebrow: text(props.eyebrow, 'small heading'),
          title: text(props.title, 'title'),
          body: text(props.body, 'text', CMS_LIMITS.longText),
          buttons: buttons(props.buttons),
        });
        break;
      case 'buttons':
        Object.assign(p, { buttons: buttons(props.buttons) });
        break;
      case 'features':
        Object.assign(p, { eyebrow: text(props.eyebrow, 'small heading'), title: text(props.title, 'title'), intro: text(props.intro, 'intro', 600), columns: oneOf(props.columns, [2, 3, 4] as const) ? props.columns : 3, cardStyle: props.cardStyle === 'plain' ? 'plain' : 'card', items: items(props.items) });
        break;
      case 'steps':
        Object.assign(p, { eyebrow: text(props.eyebrow, 'small heading'), title: text(props.title, 'title'), intro: text(props.intro, 'intro', 600), items: items(props.items) });
        break;
      case 'faq':
        Object.assign(p, { eyebrow: text(props.eyebrow, 'small heading'), title: text(props.title, 'title'), items: list(props.items, CMS_LIMITS.maxItems, 'questions', (q): CmsQuestion => ({ q: text(q.q, 'question'), a: text(q.a, 'answer', 2000) })) });
        break;
      case 'cta':
        Object.assign(p, { title: text(props.title, 'title'), body: text(props.body, 'text', 600), buttons: buttons(props.buttons) });
        break;
      case 'video': {
        const url = text(props.url, 'video link', 300).trim();
        if (url && !youTubeId(url)) problems.push(`${label}: use a YouTube link, for example https://www.youtube.com/watch?v=…`);
        Object.assign(p, { url: youTubeId(url) ? url : '', title: text(props.title, 'video title') });
        break;
      }
      case 'spacer':
        Object.assign(p, { size: oneOf(props.size, ['sm', 'md', 'lg', 'xl'] as const) ? props.size : 'md' });
        break;
      case 'divider':
        Object.assign(p, { width: props.width === 'narrow' ? 'narrow' : 'full' });
        break;
      case 'widget':
        if (!oneOf(props.name, CMS_WIDGETS)) problems.push(`${label}: choose a built-in section.`);
        Object.assign(p, { name: oneOf(props.name, CMS_WIDGETS) ? props.name : 'demoForm' });
        break;
      case 'footer':
        Object.assign(p, { text: text(props.text, 'footer text'), links: links(props.links), mobileContact: props.mobileContact === true });
        break;
    }
    const background = typeof style.background === 'string' ? style.background.trim() : '';
    if (background && !/^#[0-9a-fA-F]{6}$/.test(background)) problems.push(`${label}: the background colour must look like #2d7d62.`);
    const anchor = typeof style.anchor === 'string' ? style.anchor.trim() : '';
    if (anchor && !/^[a-z0-9-]{1,40}$/.test(anchor)) problems.push(`${label}: the anchor can use small letters, digits and dashes only.`);
    base.style = {
      background: /^#[0-9a-fA-F]{6}$/.test(background) ? background.toLowerCase() : '',
      text: style.text === 'light' ? 'light' : 'dark',
      paddingY: oneOf(style.paddingY, ['none', 'sm', 'md', 'lg', 'xl'] as const) ? style.paddingY : base.style.paddingY,
      align: oneOf(style.align, ['left', 'center', 'right'] as const) ? style.align : base.style.align,
      anchor: /^[a-z0-9-]{1,40}$/.test(anchor) ? anchor : '',
      hideOn: oneOf(style.hideOn, ['none', 'mobile', 'desktop'] as const) ? style.hideOn : 'none',
    };
    blocks.push(base);
  });
  return { blocks, problems };
}

// A page in the Super Admin's list.
export interface CmsPageSummary {
  id: string;
  slug: string;
  title: string;
  path: string;
  isSystem: boolean;
  /** Published, with changes in the draft not yet published, or never published. */
  status: 'PUBLISHED' | 'CHANGED' | 'DRAFT';
  publishedAt: string | null;
  updatedAt: string;
}

// A page in the builder.
export interface CmsPageDetail extends CmsPageSummary {
  metaDescription: string;
  blocks: CmsBlock[];
}

// A published page, as the public site reads it.
export interface PublicCmsPage {
  slug: string;
  title: string;
  metaDescription: string;
  blocks: CmsBlock[];
}

// The body of a save.
export interface SaveCmsPageBody {
  title: string;
  slug: string;
  metaDescription: string;
  blocks: CmsBlock[];
}

// An uploaded picture.
export interface CmsMediaItem {
  id: string;
  url: string;
  fileName: string;
  width: number | null;
  height: number | null;
  createdAt: string;
}
