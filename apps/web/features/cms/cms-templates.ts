// Starting content for the page builder (owner request 2026-12-24): the coded /home and /reseller pages written as CMS
// blocks, so the Super Admin can start from the current page ("Start from current page") instead of an empty one. The
// texts are those of landing-page.tsx and reseller-landing.tsx on 2026-12-24.
import { CMS_DEFAULT_STYLE, type CmsBlock, type CmsBlockStyle, type CmsButton } from '@hms/shared';
import { PRODUCT_NAME } from '@/components/brand/cloudinn-brand';

const style = (overrides: Partial<CmsBlockStyle> = {}): CmsBlockStyle => ({ ...CMS_DEFAULT_STYLE, ...overrides });
const button = (label: string, href: string, kind: CmsButton['style'], icon = ''): CmsButton => ({ label, href, style: kind, icon });
const NAME = PRODUCT_NAME;

export function homeTemplate(): CmsBlock[] {
  return [
    {
      id: 'home-header',
      type: 'navbar',
      style: style({ paddingY: 'none' }),
      props: {
        brandHref: '/home',
        badge: '',
        links: [
          { label: 'Features', href: '#features' },
          { label: 'How it works', href: '#how-it-works' },
          { label: 'Pricing', href: '#pricing' },
          { label: 'FAQ', href: '#faq' },
        ],
        buttons: [button('Log in', '/login', 'outline'), button('Contact us', '#contact', 'brand')],
      },
    },
    {
      id: 'home-hero',
      type: 'hero',
      style: style({ background: '#2d7d62', text: 'light', paddingY: 'xl' }),
      props: {
        eyebrow: 'For hotels and resorts',
        title: 'Run your whole property from',
        highlight: 'one simple app.',
        subtitle: 'Reservations, check-in, bills, housekeeping, staff, and reports in one place, for your front desk, your managers, and you.',
        buttons: [button('Contact us', '#contact', 'primary', 'arrowRight'), button('Request demo', '#demo', 'outline', 'rocket'), button('Register your property', '/register-business', 'outline', 'clipboard')],
        bullets: ['Set-up help included', 'Phone, tablet, and computer', 'Nothing to install'],
        imageUrl: '',
        imageAlt: '',
        illustration: 'roomBoard',
      },
    },
    {
      id: 'home-for-whom',
      type: 'features',
      style: style({ paddingY: 'sm' }),
      props: {
        eyebrow: '',
        title: '',
        intro: '',
        columns: 4,
        cardStyle: 'plain',
        items: [
          { icon: 'hotel', title: 'Hotels', body: 'Floors, room types, and a busy front desk.' },
          { icon: 'concierge', title: 'Resorts', body: 'Cottages and villas, with or without floors.' },
          { icon: 'building', title: 'Groups', body: 'Several locations under one business.' },
          { icon: 'bed', title: 'Homestays and lodges', body: 'Simple enough for a small team.' },
        ],
      },
    },
    {
      id: 'home-features',
      type: 'features',
      style: style({ align: 'center', anchor: 'features', paddingY: 'lg' }),
      props: {
        eyebrow: 'Features',
        title: 'Everything your hotel does, in one place',
        intro: 'From the first enquiry to the last bill, your whole team works in the same app.',
        columns: 3,
        cardStyle: 'card',
        items: [
          { icon: 'calendarCheck', title: 'Reservations', body: 'Book rooms from a day-by-day grid, take group bookings and advances, and see availability at a glance.' },
          { icon: 'idCard', title: 'Check-in in minutes', body: 'Walk-ins and arrivals with ID upload or scan, the guest registration card, extra beds, and room moves.' },
          { icon: 'payments', title: 'Bills and payments', body: 'GST bills, cash, UPI and card payments, part payments, credit notes, and refunds.' },
          { icon: 'roomStatus', title: 'Live room status', body: 'Occupied, reserved, needs cleaning, or under maintenance: every room on one dashboard.' },
          { icon: 'sparkles', title: 'Housekeeping and maintenance', body: 'Cleaning tasks after every check-out, room complaints, and rooms kept under maintenance until fixed.' },
          { icon: 'users', title: 'Staff and attendance', body: 'Staff records, attendance with photo punch-in at the hotel, shifts, salaries, and permissions.' },
          { icon: 'enquiry', title: 'Enquiries and follow-ups', body: 'Record every enquiry, get follow-up reminders, and turn it into a booking.' },
          { icon: 'globe', title: 'Your hotel website', body: 'Build and publish your own hotel website with rooms, photos, and contact details, no designer needed.' },
          { icon: 'reports', title: 'Reports', body: 'Arrivals, payments, occupancy, room types, and staff performance, with downloads.' },
        ],
      },
    },
    {
      id: 'home-steps',
      type: 'steps',
      style: style({ background: '#0f172a', text: 'light', align: 'center', anchor: 'how-it-works', paddingY: 'lg' }),
      props: {
        eyebrow: 'How it works',
        title: 'From first call to first check-in',
        intro: '',
        items: [
          { icon: 'send', title: 'Contact us', body: 'Fill in the short form below. Tell us your property and how many rooms it has.' },
          { icon: 'payments', title: 'Pick your plan', body: `The ${NAME} team calls you, answers your questions, and sets up the plan you choose: 3, 6, or 12 months.` },
          { icon: 'settings', title: 'We set you up', body: 'Your locations, floors, room types, rooms, and rates are added for you.' },
          { icon: 'play', title: 'Start working', body: 'Your team signs in and learns with short step-by-step videos in the Help Center.' },
        ],
      },
    },
    { id: 'home-demo', type: 'widget', style: style({ paddingY: 'none' }), props: { name: 'demoForm' } },
    { id: 'home-pricing', type: 'widget', style: style({ paddingY: 'none' }), props: { name: 'pricingContact' } },
    {
      id: 'home-faq',
      type: 'faq',
      style: style({ background: '#f8fafc', align: 'center', anchor: 'faq', paddingY: 'lg' }),
      props: {
        eyebrow: 'Questions',
        title: 'Frequently asked questions',
        items: [
          { q: `How much does ${NAME} cost?`, a: 'Quarterly is ₹4,000 for 3 months, half-yearly is ₹7,000 for 6 months, and yearly is ₹12,000 for 12 months. Every plan has every feature.' },
          { q: 'Does it work for resorts with cottages or villas?', a: 'Yes. Rooms do not need a floor, so cottages, villas, and tents fit just as well as hotel rooms.' },
          { q: 'Can I use it on my phone?', a: `Yes. ${NAME} works in the browser on a phone, a tablet, or a computer. There is nothing to install.` },
          { q: 'Can I manage more than one property?', a: 'Yes. One business can have several locations, and each person sees the locations they work at.' },
          { q: 'Who sets up my rooms?', a: `The ${NAME} team adds your locations, room types, rooms, and rates, so you can start working straight away.` },
          { q: 'How will my staff learn it?', a: `The Help Center inside ${NAME} has short videos and articles for every task, from check-in to reports.` },
        ],
      },
    },
    {
      id: 'home-cta',
      type: 'cta',
      style: style({ align: 'center', paddingY: 'lg' }),
      props: {
        title: `Ready to run your property with ${NAME}?`,
        body: `Tell us about your hotel or resort. The ${NAME} team will get back to you with a walk-through.`,
        buttons: [button('Register your property', '/register-business', 'primary', 'arrowRight'), button('Contact us', '#contact', 'outline')],
      },
    },
    {
      id: 'home-footer',
      type: 'footer',
      style: style({ paddingY: 'sm' }),
      props: {
        text: `© ${NAME} · Hotel and resort management`,
        links: [
          { label: 'Contact us', href: '#contact' },
          { label: 'Request demo', href: '#demo' },
          { label: 'Register your property', href: '/register-business' },
          { label: 'Log in', href: '/login' },
          { label: 'Become a reseller', href: '/reseller' },
        ],
        mobileContact: true,
      },
    },
  ];
}

export function resellerTemplate(): CmsBlock[] {
  return [
    {
      id: 'reseller-header',
      type: 'navbar',
      style: style({ paddingY: 'none' }),
      props: {
        brandHref: '/reseller',
        badge: 'Resellers',
        links: [
          { label: 'Commission', href: '#offer' },
          { label: 'How it works', href: '#how-it-works' },
          { label: 'Request demo', href: '#demo' },
        ],
        buttons: [button('Log in', '/reseller/login', 'outline'), button('Refer a business', '/reseller/register', 'brand')],
      },
    },
    {
      id: 'reseller-hero',
      type: 'hero',
      style: style({ background: '#f3faf7', paddingY: 'xl' }),
      props: {
        eyebrow: 'Refer . Earn . Grow',
        title: `Sell ${NAME}.`,
        highlight: 'Earn commission every year.',
        subtitle: `A better way to grow your income with hotels you already know. Bring hotels, resorts, and guest houses to ${NAME}, the hotel operations platform their teams use every day. Earn on the first payment and on every yearly renewal, and track it all in your own reseller wallet.`,
        buttons: [button('Refer a business', '/reseller/register', 'brand', 'arrowRight'), button('Request demo', '#demo', 'outline', 'rocket'), button('Reseller login', '/reseller/login', 'outline')],
        bullets: [],
        imageUrl: '',
        imageAlt: '',
        illustration: 'resellerWallet',
      },
    },
    { id: 'reseller-offer', type: 'widget', style: style({ paddingY: 'none' }), props: { name: 'resellerOffer' } },
    { id: 'reseller-videos', type: 'widget', style: style({ paddingY: 'none' }), props: { name: 'resellerVideos' } },
    { id: 'reseller-demo', type: 'widget', style: style({ paddingY: 'none' }), props: { name: 'demoForm' } },
    {
      id: 'reseller-steps',
      type: 'steps',
      style: style({ background: '#f8fafc', align: 'center', anchor: 'how-it-works', paddingY: 'lg' }),
      props: {
        eyebrow: 'How it works',
        title: 'From referral to commission in four steps',
        intro: '',
        items: [
          { icon: 'tag', title: 'Get your coupon code', body: `The ${NAME} team gives you a personal coupon code. It identifies every business you refer.` },
          { icon: 'send', title: 'Refer a hotel', body: 'Fill in the short referral form with your coupon code and the business details. No account is needed to refer.' },
          { icon: 'checkCircle', title: 'We review and set it up', body: `The ${NAME} team reviews the referral, contacts the business, and sets it up on ${NAME}.` },
          { icon: 'payments', title: 'Earn commission', body: `When the business pays for its ${NAME} subscription, your commission is added to your wallet.` },
        ],
      },
    },
    {
      id: 'reseller-cta',
      type: 'cta',
      style: style({ align: 'center', paddingY: 'lg' }),
      props: {
        title: `Know a hotel that needs ${NAME}?`,
        body: `Send the referral with your coupon code. The ${NAME} team takes it from there.`,
        buttons: [button('Refer a business', '/reseller/register', 'primary', 'arrowRight'), button('Reseller login', '/reseller/login', 'outline')],
      },
    },
    {
      id: 'reseller-footer',
      type: 'footer',
      style: style({ paddingY: 'sm' }),
      props: {
        text: `© ${NAME} · Reseller programme`,
        links: [
          { label: 'Refer a business', href: '/reseller/register' },
          { label: 'Reseller login', href: '/reseller/login' },
        ],
        mobileContact: true,
      },
    },
  ];
}

// The starting content of a page: the current coded page for the system pages, else nothing.
export function cmsTemplate(slug: string): CmsBlock[] {
  return slug === 'home' ? homeTemplate() : slug === 'reseller' ? resellerTemplate() : [];
}
