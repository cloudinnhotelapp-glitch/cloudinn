// Draws CMS pages (owner requests 2026-12-24 "add cms pages menu in super admin leftsidebar to edit /home and /reseller pages
// like page builder and add option to add new pages", "cms page builder like wordpress elementor"): one component per block
// type, used by the public pages and by the builder's canvas. Sizes follow the page's own width (container queries, the
// "@" classes) rather than the window, so the builder's Desktop / Tablet / Mobile frames show exactly what a visitor sees.
// The look matches the coded /home and /reseller pages. Every text is shown as text (never as HTML); links and pictures
// were checked by the server (checkCmsBlocks).
import type { ReactNode } from 'react';
import { CMS_BLOCK_LABELS, isSafeCmsHref, youTubeId, type CmsBlock, type CmsBlockProps, type CmsBlockStyle, type CmsButton, type CmsHeroIllustration, type CmsWidget } from '@hms/shared';
import { CloudInnLogo, CloudInnWordmark, PRODUCT_NAME } from '@/components/brand/cloudinn-brand';
import { Icon, isIconName, type IconName } from '@/components/ui/icons';
import { RequestDemoSection } from '@/features/demo/request-demo';
import { LandingPricingAndContact } from '@/features/landing/landing-contact';
import { ResellerFeatureVideos, ResellerMobileContact, ResellerOfferTabs } from '@/features/resellers/reseller-landing-offer';

type Of<T extends CmsBlock['type']> = Extract<CmsBlock, { type: T }>;

// Colours for dark text on a light background, and white text on a dark one.
function tone(light: boolean) {
  return light
    ? { title: 'text-white', body: 'text-white/80', eyebrow: 'text-amber-300', muted: 'text-white/60', card: 'border-white/10 bg-white/5', iconBox: 'bg-white/10 text-amber-300', link: 'text-white/80 hover:text-white' }
    : { title: 'text-slate-900', body: 'text-slate-600', eyebrow: 'text-[#2d7d62]', muted: 'text-slate-500', card: 'border-slate-100 bg-white', iconBox: 'bg-amber-50 text-amber-600', link: 'text-slate-600 hover:text-[#2d7d62]' };
}

const ALIGN_TEXT = { left: 'text-left', center: 'text-center', right: 'text-right' } as const;
const ALIGN_FLEX = { left: 'justify-start', center: 'justify-center', right: 'justify-end' } as const;
const ALIGN_BOX = { left: 'mr-auto', center: 'mx-auto', right: 'ml-auto' } as const;
const PADDING = { none: 'py-0', sm: 'py-6', md: 'py-12 @3xl:py-16', lg: 'py-16 @3xl:py-20', xl: 'py-16 @3xl:py-24' } as const;

// A link of the page; web addresses open in a new tab.
function CmsLink({ href, className, children, label }: { href: string; className: string; children: ReactNode; label?: string }) {
  const safe = isSafeCmsHref(href) && href !== '' ? href : '#';
  const external = /^https?:\/\//i.test(safe);
  return (
    <a href={safe} className={className} aria-label={label} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
      {children}
    </a>
  );
}

// Text with **bold**, [links](https://…), "- " lists, and blank lines between paragraphs.
function inline(text: string, linkClass: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const pattern = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    if (match[1] !== undefined) parts.push(<strong key={match.index}>{match[1]}</strong>);
    else
      parts.push(
        <CmsLink key={match.index} href={match[3]!} className={`font-semibold underline ${linkClass}`}>
          {match[2]}
        </CmsLink>,
      );
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export function RichText({ text, light, className = '' }: { text: string; light: boolean; className?: string }) {
  const t = tone(light);
  const blocks = text.split(/\n\s*\n/).filter((part) => part.trim() !== '');
  return (
    <div className={`flex flex-col gap-4 text-base leading-relaxed ${t.body} ${className}`}>
      {blocks.map((part, index) => {
        const lines = part.split('\n');
        if (lines.every((line) => /^\s*[-•]\s+/.test(line)))
          return (
            <ul key={index} className="m-0 flex list-disc flex-col gap-1 pl-5 text-left">
              {lines.map((line, i) => (
                <li key={i}>{inline(line.replace(/^\s*[-•]\s+/, ''), t.link)}</li>
              ))}
            </ul>
          );
        return (
          <p key={index} className="m-0">
            {lines.map((line, i) => (
              <span key={i}>
                {i > 0 && <br />}
                {inline(line, t.link)}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}

const BUTTON_BASE = 'inline-flex items-center justify-center gap-2 rounded-xl font-bold no-underline transition-colors focus-visible:outline-none focus-visible:ring-4';

function buttonClass(style: CmsButton['style'], light: boolean, small: boolean): string {
  const size = small ? 'px-3 py-2 text-sm' : 'px-6 py-3 text-base';
  if (style === 'primary') return `${BUTTON_BASE} ${size} bg-amber-400 text-slate-900 shadow-lg shadow-amber-500/20 hover:bg-amber-300 focus-visible:ring-amber-300/50`;
  if (style === 'brand') return `${BUTTON_BASE} ${size} bg-[#2d7d62] text-white hover:bg-[#236350] focus-visible:ring-emerald-200`;
  return light ? `${BUTTON_BASE} ${size} border border-white/30 text-white hover:bg-white/10 focus-visible:ring-white/30` : `${BUTTON_BASE} ${size} border border-[#2d7d62] text-[#2d7d62] hover:bg-emerald-50 focus-visible:ring-emerald-200`;
}

function Buttons({ buttons, light, align = 'left', small = false, className = '' }: { buttons: CmsButton[]; light: boolean; align?: CmsBlockStyle['align']; small?: boolean; className?: string }) {
  if (buttons.length === 0) return null;
  return (
    <div className={`flex flex-wrap gap-3 ${ALIGN_FLEX[align]} ${className}`}>
      {buttons.map((button, index) => {
        const icon = button.icon && isIconName(button.icon) ? button.icon : null;
        const trailing = icon === 'arrowRight';
        return (
          <CmsLink key={index} href={button.href} className={buttonClass(button.style, light, small)}>
            {icon && !trailing && <Icon name={icon} className={small ? 'h-4 w-4' : 'h-5 w-5'} />}
            {button.label}
            {icon && trailing && <Icon name={icon} className={small ? 'h-4 w-4' : 'h-5 w-5'} />}
          </CmsLink>
        );
      })}
    </div>
  );
}

function SectionTitle({ eyebrow, title, intro, light, align, level = 'h2' }: { eyebrow: string; title: string; intro: string; light: boolean; align: CmsBlockStyle['align']; level?: 'h1' | 'h2' | 'h3' }) {
  if (!eyebrow && !title && !intro) return null;
  const t = tone(light);
  const Heading = level;
  const size = level === 'h1' ? 'text-4xl @3xl:text-5xl' : level === 'h3' ? 'text-2xl' : 'text-3xl @xl:text-4xl';
  return (
    <div className={`mb-10 max-w-2xl ${ALIGN_BOX[align]} ${ALIGN_TEXT[align]}`}>
      {eyebrow && <p className={`m-0 mb-2 text-xs font-bold uppercase tracking-widest ${t.eyebrow}`}>{eyebrow}</p>}
      {title && <Heading className={`m-0 font-black leading-tight ${size} ${t.title}`}>{title}</Heading>}
      {intro && <p className={`m-0 mt-3 text-base leading-relaxed ${t.body}`}>{intro}</p>}
    </div>
  );
}

const Wrap = ({ children, narrow = false }: { children: ReactNode; narrow?: boolean }) => <div className={`mx-auto px-4 @xl:px-6 ${narrow ? 'max-w-3xl' : 'max-w-6xl'}`}>{children}</div>;

// ── Blocks ──

function Navbar({ block }: { block: Of<'navbar'> }) {
  const { props } = block;
  const light = block.style.text === 'light';
  const t = tone(light);
  return (
    <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-3 @xl:gap-3 @xl:px-6">
      <CmsLink href={props.brandHref || '/home'} label={`${PRODUCT_NAME} home`} className="flex shrink-0 items-center gap-2 no-underline @xl:gap-2.5">
        <CloudInnLogo inverted className="h-8 w-8 rounded-xl! border border-slate-100 p-1 @xl:h-9 @xl:w-9" />
        <CloudInnWordmark inverted={light} className="text-lg @xl:text-xl" />
        {props.badge && <span className="hidden rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-[#2d7d62] @xl:inline">{props.badge}</span>}
      </CmsLink>
      <nav aria-label="Page" className="flex shrink-0 items-center gap-1 whitespace-nowrap @xl:gap-2">
        {props.links.map((link, index) => (
          <CmsLink key={index} href={link.href} className={`hidden rounded-lg px-3 py-2 text-sm font-semibold no-underline @3xl:inline ${t.link}`}>
            {link.label}
          </CmsLink>
        ))}
        <Buttons buttons={props.buttons} light={light} small className="flex-nowrap gap-1.5 @xl:gap-2" />
      </nav>
    </div>
  );
}

function RoomBoardExample() {
  const rooms = [
    ['101', 'Occupied', 'border-violet-200 bg-violet-50 text-violet-700'],
    ['102', 'Available', 'border-emerald-200 bg-emerald-50 text-emerald-700'],
    ['103', 'Arriving', 'border-sky-200 bg-sky-50 text-sky-700'],
    ['104', 'Cleaning', 'border-amber-200 bg-amber-50 text-amber-700'],
    ['Villa 1', 'Occupied', 'border-violet-200 bg-violet-50 text-violet-700'],
    ['Villa 2', 'Available', 'border-emerald-200 bg-emerald-50 text-emerald-700'],
  ] as const;
  const events = [
    ['Checked in Room 103', 'checkCircle', 'text-emerald-600'],
    ['Bill paid by UPI', 'payments', 'text-sky-600'],
    ['Room 104 cleaned', 'sparkles', 'text-amber-600'],
  ] as const;
  return (
    <figure aria-label="Example of the room status board" className="m-0 rounded-3xl bg-white p-5 text-slate-800 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.35)]">
      <figcaption className="mb-4 flex items-center justify-between">
        <span className="text-sm font-bold text-slate-900">Today’s rooms</span>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">Example</span>
      </figcaption>
      <ul className="m-0 grid list-none grid-cols-3 gap-2.5 p-0">
        {rooms.map(([room, state, colours]) => (
          <li key={room} className={`rounded-xl border p-3 ${colours}`}>
            <span className="block text-base font-black">{room}</span>
            <span className="block text-[11px] font-bold uppercase tracking-wide">{state}</span>
          </li>
        ))}
      </ul>
      <ul className="m-0 mt-4 flex list-none flex-col gap-2 p-0 text-sm">
        {events.map(([text, icon, colour]) => (
          <li key={text} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-slate-700">
            <Icon name={icon} className={`h-4 w-4 ${colour}`} />
            {text}
          </li>
        ))}
      </ul>
    </figure>
  );
}

function ResellerWalletExample() {
  const events: [string, IconName, string][] = [
    ['Commission credited', 'checkCircle', 'text-emerald-600'],
    ['Referral approved', 'building', 'text-sky-600'],
    ['Renewal commission', 'renew', 'text-amber-600'],
    ['Withdrawal paid', 'payments', 'text-slate-600'],
  ];
  return (
    <figure aria-label="Example of the reseller wallet" className="m-0 flex justify-center">
      <div className="w-[260px] rounded-[2.6rem] border-[10px] border-slate-900 bg-white p-4 text-slate-800 shadow-[0_40px_80px_-20px_rgba(15,60,45,0.35)] @xl:w-[290px]">
        <div aria-hidden="true" className="mx-auto mb-4 h-1.5 w-16 rounded-full bg-slate-200" />
        <figcaption className="mb-3 flex items-center justify-between">
          <span className="text-sm font-bold text-slate-900">Commission wallet</span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">Example</span>
        </figcaption>
        <div className="rounded-2xl bg-[#2d7d62] p-4 text-white">
          <p className="m-0 text-[10px] font-bold uppercase tracking-widest text-teal-100">Available</p>
          <div aria-hidden="true" className="mt-2 h-4 w-28 rounded-full bg-white/30" />
          <div className="mt-3 flex gap-2 text-[10px] font-bold">
            <span className="rounded-full bg-white/15 px-2 py-0.5">20% first time</span>
            <span className="rounded-full bg-amber-300/90 px-2 py-0.5 text-slate-900">10% renewal</span>
          </div>
        </div>
        <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0 text-[13px]">
          {events.map(([text, icon, colour]) => (
            <li key={text} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-slate-700">
              <Icon name={icon} className={`h-4 w-4 ${colour}`} />
              {text}
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}

const ILLUSTRATIONS: Record<Exclude<CmsHeroIllustration, 'none'>, () => ReactNode> = { roomBoard: RoomBoardExample, resellerWallet: ResellerWalletExample };

function Picture({ url, alt, className }: { url: string; alt: string; className: string }) {
  if (!url)
    return (
      <div role="img" aria-label="No picture chosen" className={`flex aspect-[4/3] w-full items-center justify-center bg-slate-100 text-slate-400 ${className}`}>
        <Icon name="image" className="h-10 w-10" />
      </div>
    );
  // eslint-disable-next-line @next/next/no-img-element -- a picture the Super Admin uploaded or linked; sizes are unknown
  return <img src={url} alt={alt} loading="lazy" className={className} />;
}

function Hero({ block }: { block: Of<'hero'> }) {
  const { props, style } = block;
  const light = style.text === 'light';
  const t = tone(light);
  const Illustration = props.illustration !== 'none' ? ILLUSTRATIONS[props.illustration] : null;
  const side = props.imageUrl ? <Picture url={props.imageUrl} alt={props.imageAlt} className="w-full rounded-3xl object-cover shadow-[0_40px_80px_-20px_rgba(0,0,0,0.35)]" /> : Illustration ? <Illustration /> : null;
  return (
    <>
      {style.background && (
        <>
          <div aria-hidden="true" className={`absolute -right-32 -top-32 h-96 w-96 rounded-full ${light ? 'bg-white/5' : 'bg-[#2d7d62]/[0.06]'}`} />
          {light && <div aria-hidden="true" className="absolute -bottom-40 -left-24 h-96 w-96 rounded-full bg-amber-300/10" />}
        </>
      )}
      <div className={`relative mx-auto grid max-w-6xl items-center gap-10 px-4 @xl:px-6 ${side ? '@5xl:grid-cols-[1.15fr_1fr]' : ''}`}>
        <div className={`${ALIGN_TEXT[style.align]} ${side ? '' : `max-w-3xl ${ALIGN_BOX[style.align]}`}`}>
          {props.eyebrow && (
            <p className={`m-0 mb-4 inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-widest ${light ? 'bg-white/10 text-teal-100' : 'bg-[#2d7d62]/10 text-[#2d7d62]'}`}>{props.eyebrow}</p>
          )}
          <h1 className={`m-0 text-4xl font-black leading-tight @xl:text-5xl ${t.title}`}>
            {props.title}
            {props.highlight && (
              <>
                {' '}
                <span className={light ? 'bg-gradient-to-r from-amber-400 to-yellow-300 bg-clip-text text-transparent' : 'text-[#2d7d62]'}>{props.highlight}</span>
              </>
            )}
          </h1>
          {props.subtitle && <p className={`m-0 mt-5 text-lg leading-relaxed ${t.body} ${side ? 'max-w-xl' : ''}`}>{props.subtitle}</p>}
          <Buttons buttons={props.buttons} light={light} align={style.align} className="mt-8" />
          {props.bullets.length > 0 && (
            <ul className={`m-0 mt-6 flex list-none flex-wrap gap-x-5 gap-y-2 p-0 text-sm font-semibold ${ALIGN_FLEX[style.align]} ${t.body}`}>
              {props.bullets.map((line, index) => (
                <li key={index} className="flex items-center gap-1.5">
                  <Icon name="checkCircle" className={`h-4 w-4 ${light ? 'text-amber-300' : 'text-[#2d7d62]'}`} />
                  {line}
                </li>
              ))}
            </ul>
          )}
        </div>
        {side}
      </div>
    </>
  );
}

function Heading({ block }: { block: Of<'heading'> }) {
  const { props, style } = block;
  return (
    <Wrap>
      <div className="[&>div]:mb-0">
        <SectionTitle eyebrow={props.eyebrow} title={props.title} intro={props.intro} light={style.text === 'light'} align={style.align} level={props.level} />
      </div>
    </Wrap>
  );
}

function Text({ block }: { block: Of<'text'> }) {
  return (
    <Wrap narrow>
      <RichText text={block.props.body} light={block.style.text === 'light'} className={ALIGN_TEXT[block.style.align]} />
    </Wrap>
  );
}

const IMAGE_WIDTH = { sm: 'max-w-sm', md: 'max-w-xl', lg: 'max-w-4xl', full: 'max-w-none' } as const;

function ImageBlock({ block }: { block: Of<'image'> }) {
  const { props, style } = block;
  return (
    <Wrap>
      <figure className={`m-0 ${IMAGE_WIDTH[props.maxWidth]} ${ALIGN_BOX[style.align]}`}>
        <Picture url={props.url} alt={props.alt} className={`block w-full object-cover ${props.rounded ? 'rounded-2xl' : ''}`} />
        {props.caption && <figcaption className={`mt-2 text-sm ${tone(style.text === 'light').muted} ${ALIGN_TEXT[style.align]}`}>{props.caption}</figcaption>}
      </figure>
    </Wrap>
  );
}

function ImageText({ block }: { block: Of<'imageText'> }) {
  const { props, style } = block;
  const light = style.text === 'light';
  const t = tone(light);
  return (
    <Wrap>
      <div className="grid items-center gap-8 @3xl:grid-cols-2 @3xl:gap-12">
        <div className={props.imageSide === 'left' ? '@3xl:order-1' : '@3xl:order-2'}>
          <Picture url={props.imageUrl} alt={props.imageAlt} className="block w-full rounded-2xl object-cover" />
        </div>
        <div className={`${props.imageSide === 'left' ? '@3xl:order-2' : '@3xl:order-1'} ${ALIGN_TEXT[style.align]}`}>
          {props.eyebrow && <p className={`m-0 mb-2 text-xs font-bold uppercase tracking-widest ${t.eyebrow}`}>{props.eyebrow}</p>}
          {props.title && <h2 className={`m-0 mb-4 text-3xl font-black leading-tight ${t.title}`}>{props.title}</h2>}
          <RichText text={props.body} light={light} />
          <Buttons buttons={props.buttons} light={light} align={style.align} className="mt-6" />
        </div>
      </div>
    </Wrap>
  );
}

function ButtonsBlock({ block }: { block: Of<'buttons'> }) {
  return (
    <Wrap>
      <Buttons buttons={block.props.buttons} light={block.style.text === 'light'} align={block.style.align} />
    </Wrap>
  );
}

const COLUMNS = { 2: '@xl:grid-cols-2', 3: '@xl:grid-cols-2 @5xl:grid-cols-3', 4: '@xl:grid-cols-2 @5xl:grid-cols-4' } as const;

function Features({ block }: { block: Of<'features'> }) {
  const { props, style } = block;
  const light = style.text === 'light';
  const t = tone(light);
  return (
    <Wrap>
      <SectionTitle eyebrow={props.eyebrow} title={props.title} intro={props.intro} light={light} align={style.align} />
      <ul className={`m-0 grid list-none gap-4 p-0 ${COLUMNS[props.columns]}`}>
        {props.items.map((item, index) =>
          props.cardStyle === 'plain' ? (
            <li key={index} className="flex items-center gap-3 text-left">
              {isIconName(item.icon) && (
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${light ? 'bg-white/10 text-amber-300' : 'bg-emerald-50 text-[#2d7d62]'}`}>
                  <Icon name={item.icon} className="h-6 w-6" />
                </span>
              )}
              <span>
                <span className={`block text-base font-bold ${t.title}`}>{item.title}</span>
                {item.body && <span className={`block text-sm ${t.muted}`}>{item.body}</span>}
              </span>
            </li>
          ) : (
            <li key={index} className={`flex gap-4 rounded-2xl border p-5 text-left ${t.card}`}>
              {isIconName(item.icon) && (
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${t.iconBox}`}>
                  <Icon name={item.icon} className="h-5 w-5" />
                </span>
              )}
              <div>
                <h3 className={`m-0 text-base font-bold ${t.title}`}>{item.title}</h3>
                {item.body && <p className={`m-0 mt-1 text-sm leading-relaxed ${t.body}`}>{item.body}</p>}
              </div>
            </li>
          ),
        )}
      </ul>
    </Wrap>
  );
}

function Steps({ block }: { block: Of<'steps'> }) {
  const { props, style } = block;
  const light = style.text === 'light';
  const t = tone(light);
  const columns = props.items.length >= 4 ? '@xl:grid-cols-2 @5xl:grid-cols-4' : props.items.length === 3 ? '@xl:grid-cols-3' : '@xl:grid-cols-2';
  return (
    <Wrap>
      <SectionTitle eyebrow={props.eyebrow} title={props.title} intro={props.intro} light={light} align={style.align} />
      <ol className={`m-0 grid list-none gap-4 p-0 ${columns}`}>
        {props.items.map((step, index) => (
          <li key={index} className={`relative rounded-2xl border p-6 text-left ${light ? 'border-white/10 bg-white/5' : 'border-slate-100 bg-white shadow-sm'}`}>
            <span className={`absolute right-5 top-5 text-4xl font-black ${light ? 'text-white/10' : 'text-slate-100'}`} aria-hidden="true">
              {index + 1}
            </span>
            {isIconName(step.icon) && (
              <span className={`mb-3 flex h-11 w-11 items-center justify-center rounded-xl ${light ? 'bg-white/10 text-amber-400' : 'bg-emerald-50 text-[#2d7d62]'}`}>
                <Icon name={step.icon} className="h-6 w-6" />
              </span>
            )}
            <h3 className={`m-0 text-base font-bold ${t.title}`}>
              <span className="sr-only">Step {index + 1}: </span>
              {step.title}
            </h3>
            {step.body && <p className={`m-0 mt-1 text-sm leading-relaxed ${light ? 'text-slate-300' : 'text-slate-600'}`}>{step.body}</p>}
          </li>
        ))}
      </ol>
    </Wrap>
  );
}

function Faq({ block }: { block: Of<'faq'> }) {
  const { props, style } = block;
  const light = style.text === 'light';
  return (
    <Wrap narrow>
      <SectionTitle eyebrow={props.eyebrow} title={props.title} intro="" light={light} align={style.align} />
      <div className="flex flex-col gap-3 text-left">
        {props.items.map((item, index) => (
          <details key={index} className="group rounded-2xl border border-slate-200 bg-white p-5 open:shadow-sm">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-bold text-slate-900">
              {item.q}
              <Icon name="chevronDown" className="h-5 w-5 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
            </summary>
            <RichText text={item.a} light={false} className="mt-3 text-sm" />
          </details>
        ))}
      </div>
    </Wrap>
  );
}

function Cta({ block }: { block: Of<'cta'> }) {
  const { props, style } = block;
  return (
    <div className="px-4 @xl:px-6">
      <div className={`mx-auto flex max-w-6xl flex-col gap-6 rounded-3xl bg-[#2d7d62] px-6 py-12 @xl:px-12 ${style.align === 'left' ? 'items-start text-left' : style.align === 'right' ? 'items-end text-right' : 'items-center text-center'}`}>
        {props.title && <h2 className="m-0 max-w-2xl text-3xl font-black leading-tight text-white">{props.title}</h2>}
        {props.body && <p className="m-0 max-w-xl text-base text-teal-50/85">{props.body}</p>}
        <Buttons buttons={props.buttons} light align={style.align} />
      </div>
    </div>
  );
}

function Video({ block }: { block: Of<'video'> }) {
  const id = youTubeId(block.props.url);
  return (
    <Wrap>
      <div className={`max-w-4xl ${ALIGN_BOX[block.style.align]}`}>
        {id ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${id}`}
            title={block.props.title || 'Video'}
            loading="lazy"
            allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            className="aspect-video w-full rounded-2xl border-0"
          />
        ) : (
          <div role="img" aria-label="No video chosen" className="flex aspect-video w-full items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
            <Icon name="play" className="h-12 w-12" />
          </div>
        )}
      </div>
    </Wrap>
  );
}

const SPACER = { sm: 'h-6', md: 'h-12', lg: 'h-20', xl: 'h-32' } as const;

function Widget({ name, slug, editing }: { name: CmsWidget; slug: string; editing: boolean }) {
  const source = slug === 'reseller' ? 'RESELLER_PAGE' : 'HOME';
  const content = name === 'pricingContact' ? <LandingPricingAndContact /> : name === 'demoForm' ? <RequestDemoSection source={source} /> : name === 'resellerOffer' ? <ResellerOfferTabs /> : <ResellerFeatureVideos />;
  // In the builder the section is a picture of itself: clicks select the block instead of filling in the form.
  return editing ? (
    <div inert className="pointer-events-none select-none">
      {content}
    </div>
  ) : (
    content
  );
}

function Footer({ block }: { block: Of<'footer'> }) {
  const { props, style } = block;
  const t = tone(style.text === 'light');
  return (
    <div className={`mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 text-sm @xl:px-6 ${style.align === 'center' ? 'flex-col justify-center' : 'justify-between'} ${t.muted}`}>
      {props.text && <span>{props.text}</span>}
      {props.links.length > 0 && (
        <span className="flex flex-wrap gap-4">
          {props.links.map((link, index) => (
            <CmsLink key={index} href={link.href} className={`no-underline ${t.link}`}>
              {link.label}
            </CmsLink>
          ))}
        </span>
      )}
    </div>
  );
}

function content(block: CmsBlock, slug: string, editing: boolean): ReactNode {
  switch (block.type) {
    case 'navbar':
      return <Navbar block={block} />;
    case 'hero':
      return <Hero block={block} />;
    case 'heading':
      return <Heading block={block} />;
    case 'text':
      return <Text block={block} />;
    case 'image':
      return <ImageBlock block={block} />;
    case 'imageText':
      return <ImageText block={block} />;
    case 'buttons':
      return <ButtonsBlock block={block} />;
    case 'features':
      return <Features block={block} />;
    case 'steps':
      return <Steps block={block} />;
    case 'faq':
      return <Faq block={block} />;
    case 'cta':
      return <Cta block={block} />;
    case 'video':
      return <Video block={block} />;
    case 'spacer':
      return <div aria-hidden="true" className={SPACER[block.props.size]} />;
    case 'divider':
      return (
        <div className={block.props.width === 'narrow' ? 'mx-auto max-w-3xl px-4' : 'mx-auto max-w-6xl px-4 @xl:px-6'}>
          <hr className={`m-0 border-0 border-t ${block.style.text === 'light' ? 'border-white/20' : 'border-slate-200'}`} />
        </div>
      );
    case 'widget':
      return <Widget name={block.props.name} slug={slug} editing={editing} />;
    case 'footer':
      return <Footer block={block} />;
  }
}

// One block in its section: background, text colour, spacing, anchor, and hiding on phones or computers.
export function CmsBlockView({ block, slug, editing = false }: { block: CmsBlock; slug: string; editing?: boolean }) {
  const { style } = block;
  const hide = editing ? '' : style.hideOn === 'mobile' ? '@max-3xl:hidden' : style.hideOn === 'desktop' ? '@3xl:hidden' : '';
  const colours = style.text === 'light' ? 'text-white' : 'text-slate-800';
  const background = style.background ? { backgroundColor: style.background } : undefined;
  if (block.type === 'navbar') {
    return (
      <header id={style.anchor || undefined} className={`${editing ? 'relative' : 'sticky top-0'} z-20 border-b border-slate-100 ${style.background ? '' : 'bg-white/90 backdrop-blur'} ${PADDING[style.paddingY]} ${hide} ${colours}`} style={background}>
        {content(block, slug, editing)}
      </header>
    );
  }
  if (block.type === 'footer') {
    return (
      <footer id={style.anchor || undefined} className={`border-t border-slate-100 ${PADDING[style.paddingY]} ${hide} ${colours}`} style={background}>
        {content(block, slug, editing)}
      </footer>
    );
  }
  return (
    <section id={style.anchor || undefined} aria-label={CMS_BLOCK_LABELS[block.type]} className={`relative scroll-mt-20 overflow-hidden ${PADDING[style.paddingY]} ${hide} ${colours}`} style={background}>
      {content(block, slug, editing)}
    </section>
  );
}

// The Call and WhatsApp buttons fixed at the bottom on phones, when a footer asks for them.
export function CmsMobileContact({ blocks, slug }: { blocks: CmsBlock[]; slug: string }) {
  const wanted = blocks.some((block) => block.type === 'footer' && (block.props as CmsBlockProps['footer']).mobileContact);
  if (!wanted) return null;
  return slug === 'reseller' ? <ResellerMobileContact /> : <ResellerMobileContact message={`Hello ${PRODUCT_NAME}, I would like to know more about ${PRODUCT_NAME} for my hotel.`} />;
}

// A whole published page. The page is always light, also on a phone set to dark, and never wider than the screen.
export function CmsPageView({ slug, blocks }: { slug: string; blocks: CmsBlock[] }) {
  return (
    <div className="light-surface min-h-screen overflow-x-clip bg-white font-sans text-slate-800">
      <main className="@container">
        {blocks.map((block) => (
          <CmsBlockView key={block.id} block={block} slug={slug} />
        ))}
      </main>
      <CmsMobileContact blocks={blocks} slug={slug} />
    </div>
  );
}
