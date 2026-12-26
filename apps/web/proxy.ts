// Next.js proxy (runs before pages render): sends visitors without the right session cookie to the matching login page,
// and sends "/" to the dashboard or the business login. This only improves navigation; the API checks every session itself.
import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIES } from '@hms/shared';

// Redirects to a login page, remembering where the visitor wanted to go.
function toLogin(request: NextRequest, loginPath: string): NextResponse {
  const { pathname, search } = request.nextUrl;
  const login = new URL(loginPath, request.url);
  login.searchParams.set('next', `${pathname}${search}`);
  return NextResponse.redirect(login);
}

// Lets the request through, telling the server-rendered layouts which address was asked for (so an expired session can
// return to it after signing in). The proxy always sets this header itself; a value sent by the browser is replaced.
function pass(request: NextRequest): NextResponse {
  const headers = new Headers(request.headers);
  headers.set('x-hms-path', `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.next({ request: { headers } });
}

// Applies the Super Admin rules to /super-admin pages and the business rules to business pages.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === '/super-admin' || pathname.startsWith('/super-admin/')) {
    if (pathname === '/super-admin/login' || request.cookies.has(SESSION_COOKIES.superAdmin.session)) return pass(request);
    return toLogin(request, '/super-admin/login');
  }

  // The reseller app (owner request 2026-12-07) needs the reseller session; the landing page (/reseller), its login, and
  // the public referral form are open.
  if (pathname === '/reseller' || pathname.startsWith('/reseller/')) {
    if (pathname === '/reseller' || pathname === '/reseller/login' || pathname === '/reseller/register') return pass(request);
    return request.cookies.has(SESSION_COOKIES.reseller.session) ? pass(request) : toLogin(request, '/reseller/login');
  }

  // Staff pages need the Staff session; the Staff login page (/login/staff) is open to everyone.
  if (pathname === '/staff' || pathname.startsWith('/staff/')) {
    if (request.cookies.has(SESSION_COOKIES.staff.session)) return pathname === '/staff' ? NextResponse.redirect(new URL('/staff/attendance', request.url)) : pass(request);
    return toLogin(request, '/login/staff');
  }

  const hasBusinessSession = request.cookies.has(SESSION_COOKIES.businessUser.session);
  if (pathname === '/') {
    return NextResponse.redirect(new URL(hasBusinessSession ? '/dashboard' : '/login', request.url));
  }
  return hasBusinessSession ? pass(request) : toLogin(request, '/login');
}

// Runs for the root, the Super Admin console, and the business-app pages (never for /login, /api, or static files).
export const config = {
  matcher: [
    '/',
    '/super-admin',
    '/super-admin/:path*',
    '/staff',
    '/staff/:path*',
    // Reseller app (owner request 2026-12-07).
    '/reseller',
    '/reseller/:path*',
    '/dashboard',
    '/favourites',
    '/room-status',
    '/select-location',
    '/change-password',
    '/settings',
    // The page a business sees while its subscription does not allow access (owner request 2026-12-04).
    '/subscription',
    // The business's own subscription transactions (owner request 2026-12-04).
    '/my-subscription',
    // Archived list and conference hall pages (owner requests 2026-11-27).
    '/archived',
    '/payouts',
    // Create Website (owner request 2026-11-29).
    '/website',
    // All-in-One QR page builder (owner request 2026-12-10).
    '/all-in-one',
    // Channel Manager (owner request 2026-12-18).
    '/channel-manager',
    // Refer & Earn (owner request 2026-12-12).
    '/refer-earn',
    // AI Assistant (owner request 2026-12-12).
    '/ai-assistant',
    // Google Business Profile and its pages (owner request 2026-12-11).
    '/google-business',
    '/google-business/:path*',
    '/conference-hall',
    '/conference-hall/:path*',
    '/housekeeping',
    // Maintenance (owner request 2026-11-29).
    '/maintenance',
    // Hotel assets (owner request 2026-11-30).
    '/assets',
    // Customer enquiries (owner request 2026-11-30).
    '/enquiries',
    // Guest Engagement (owner request 2026-12-06); the guest's /spin/<token> page is public and not listed.
    '/spin-wheel',
    // Help Center: video tutorials and help articles (owner request 2026-12-05).
    '/help-center',
    '/help-center/:path*',
    '/inventory',
    // QR room service (owner request 2026-12-24); the guest pages at /room-service stay public.
    '/food-orders',
    '/restaurant-menu',
    '/reports',
    '/property',
    '/property/:path*',
    // Business pages that were missing from this list (found in the SSR audit, 2026-11-16): without it a visitor with
    // no session saw the page frame until the browser's first API answer (401) sent them to the login page.
    '/ads',
    // Guest offers (owner request 2026-12-07); the guest's /offer/<token> page is public and not listed.
    '/offers',
    '/offers/:path*',
    '/attendance',
    '/attendance/:path*',
    '/availability',
    '/availability/:path*',
    '/bills/:path*',
    '/check-in',
    '/check-in/:path*',
    '/check-out',
    '/check-out/:path*',
    '/group-reservation',
    '/guests',
    '/guests/:path*',
    '/registration-cards/:path*',
    '/reservations',
    '/reservations/:path*',
    '/room-reservation',
    '/salary',
    '/salary/:path*',
    '/staff-management',
    '/staff-management/:path*',
    '/walk-ins',
    '/walk-ins/:path*',
  ],
};
