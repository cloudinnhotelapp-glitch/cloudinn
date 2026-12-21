// Next.js configuration: proxies /api/v1 to the NestJS API, sets security headers, and enables Tailwind.
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';
import { resolveApiInternalUrl } from './lib/api-url';

// Loads the repository-root .env file (if it exists) so API_INTERNAL_URL can be set in one place.
const rootEnvFile = path.resolve(process.cwd(), '../../.env');
if (existsSync(rootEnvFile)) {
  process.loadEnvFile(rootEnvFile);
}

// Server-side API address; never exposed to the browser, which only calls same-origin /api/v1 paths. Validated here so a
// bad or missing API_INTERNAL_URL stops the build with a clear message instead of an invalid rewrite (see lib/api-url.ts).
const apiInternalUrl = resolveApiInternalUrl();

// Baseline security headers for every page; a full Content-Security-Policy is added in the security phase.
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Camera and location are allowed for CloudMyHotel's own pages only, for attendance.
  // Microphone for the AI Assistant's voice input (owner request 2026-12-12); own pages only, like the camera.
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(self)' },
];

// Main Next.js settings object.
const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,

  // Request bodies passing through the proxy are cut at 10 MB by default, which broke video tutorial uploads (the API accepts
  // videos up to 500 MB, TUTORIAL_VIDEO_MAX_BYTES); found 2026-12-05 uploading a 13 MB recorded tutorial. The API still
  // enforces each route's own limit.
  // The proxy also gave up on API requests after 30 seconds (its default), which cut off slow AI Assistant answers (owner
  // report 2026-12-12: "Request failed with status 500", socket hang up on /assistant/transcribe); 2 minutes now.
  experimental: {
    proxyClientMaxBodySize: '520mb',
    proxyTimeout: 120_000,
    // Builds always start fresh. The saved build cache, which Vercel keeps between deployments, gave the live site an old
    // stylesheet with new pages (owner report 2026-12-21 "why this left": side panels opened on the left).
    turbopackFileSystemCacheForBuild: false,
  },

  // Runs Tailwind CSS on stylesheets through Turbopack.
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },

  // Same-origin proxy so session cookies stay first-party and no API URL is exposed to the browser.
  async rewrites() {
    return {
      beforeFiles: [],
      afterFiles: [{ source: '/api/v1/:path*', destination: `${apiInternalUrl}/api/v1/:path*` }],
      // Hotel websites at /<website address> (owner request 2026-11-29: "frontend.vercel.app/grand-palace-hotel"). A fallback
      // runs only when no CloudMyHotel page, file, or route matches, so app pages always win; their names are reserved so no
      // hotel can take one (RESERVED_WEBSITE_SLUGS, checked by a test).
      // The website's All-in-One page is /<website address>/go (owner request 2026-12-10).
      fallback: [
        { source: '/:slug([a-z0-9][a-z0-9-]{1,61}[a-z0-9])', destination: '/site/:slug' },
        { source: '/:slug([a-z0-9][a-z0-9-]{1,61}[a-z0-9])/go', destination: '/site/:slug/go' },
      ],
    };
  },

  // Old addresses that moved (Room Status is its own page again since 2026-11-12, so it is no longer redirected).
  async redirects() {
    return [
      // Floors, room types, and rooms are tabs of one Property Setup page; it opens on Rooms, and the old addresses open their tab.
      { source: '/property', destination: '/property/rooms', permanent: false },
      { source: '/floors', destination: '/property/floors', permanent: false },
      { source: '/room-types', destination: '/property/room-types', permanent: false },
      { source: '/rooms', destination: '/property/rooms', permanent: false },
      // The Calendar is a tab of Room Availability (owner decision 2026-11-11); old links open that tab.
      { source: '/calendar', destination: '/availability/calendar', permanent: false },
      // The Attendance Report is a tab of Staff Attendance (owner request 2026-12-21); old links open that tab.
      { source: '/attendance/report', destination: '/attendance/manage/report', permanent: false },
      // The Staff sign-in is /login/staff, next to the other role sign-ins (owner request 2026-11-12).
      { source: '/staff/login', destination: '/login/staff', permanent: false },
      // Video Tutorials became the Help Center's Tutorials tab (owner request 2026-12-05); the Help Center opens on Tutorials.
      { source: '/help-center', destination: '/help-center/tutorials', permanent: false },
      { source: '/video-tutorials', destination: '/help-center/tutorials', permanent: false },
      // The guest's spin wheel page moved from /feedback/<token> to /spin/<token> (owner request 2026-12-06); links already
      // sent on WhatsApp keep working.
      { source: '/feedback/:token', destination: '/spin/:token', permanent: false },
      { source: '/video-tutorials/:id', destination: '/help-center/tutorials/:id', permanent: false },
    ];
  },

  // Applies the security headers to all routes.
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
