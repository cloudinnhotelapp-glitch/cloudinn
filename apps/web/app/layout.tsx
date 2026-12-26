// Root layout that wraps every page with the HTML shell, the theme font, global styles, and page metadata.
import type { Metadata } from 'next';
import { DM_Sans, Google_Sans } from 'next/font/google';
import { DrawerCloseAnimation } from '@/components/drawer-close-animation';
import { FormCapitalize } from '@/components/form-capitalize';
import { FormKeyboard } from '@/components/form-keyboard';
import { PasteToUpload } from '@/components/paste-to-upload';
import { PageScrollbar } from '@/components/layout/page-scrollbar';
import { TableCardLabels } from '@/components/layout/table-card-labels';
import { EXTENSION_ATTRIBUTE_SCRIPT } from '@/lib/extension-attributes';
import { LANGUAGE_BOOT_SCRIPT } from '@/lib/i18n/language';
import { IOS_INPUT_ZOOM_SCRIPT } from '@/lib/ios-input-zoom';
import { PICKER_INPUT_SCRIPT } from '@/lib/picker-inputs';
import { SELECT_SCROLLBAR_CSS } from '@/lib/select-scrollbar';
import { ZOOM_BOOT_SCRIPT } from '@/lib/zoom';
import './globals.css';

// Google Sans (self-hosted by next/font at build time), exposed as a CSS variable used by the "font-sans" theme token.
// next/font has no fallback metrics for Google Sans (it warned on every compile), so the system UI font is the fallback.
const googleSans = Google_Sans({
  subsets: ['latin'],
  weight: 'variable',
  variable: '--font-google-sans',
  display: 'swap',
  adjustFontFallback: false,
  fallback: ['system-ui', 'Segoe UI', 'Roboto', 'Arial', 'sans-serif'],
});
// DM Sans, the Classic theme's font (owner request 2026-12-04, was Inter), self-hosted the same way.
const dmSans = DM_Sans({ subsets: ['latin'], variable: '--font-dm-sans', display: 'swap' });

// Browser tab title and description; search engines are told not to index this internal tool.
export const metadata: Metadata = {
  title: 'CloudMyHotel',
  description: 'CloudMyHotel: internal hotel operations platform for hotel teams',
  applicationName: 'CloudMyHotel',
  robots: { index: false, follow: false },
};

// Renders the outer HTML structure shared by all pages.
export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" dir="ltr" className={`${googleSans.variable} ${dmSans.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Applies the zoom chosen in the header before the first paint (see lib/zoom.ts). */}
        <script dangerouslySetInnerHTML={{ __html: ZOOM_BOOT_SCRIPT }} />
        {/* Sets the chosen language and, for Arabic, right to left before the first paint (see lib/i18n/language.ts). */}
        <script dangerouslySetInnerHTML={{ __html: LANGUAGE_BOOT_SCRIPT }} />
        {/* Removes marker attributes that form-filling browser extensions add before React loads (see lib/extension-attributes.ts). */}
        <script dangerouslySetInnerHTML={{ __html: EXTENSION_ATTRIBUTE_SCRIPT }} />
        {/* Opens a date or time box's picker from a click anywhere in the box, not only its icon (see lib/picker-inputs.ts). */}
        <script dangerouslySetInnerHTML={{ __html: PICKER_INPUT_SCRIPT }} />
        {/* Stops iPhone Safari zooming and scrolling the page when a text field is tapped (see lib/ios-input-zoom.ts). */}
        <script dangerouslySetInnerHTML={{ __html: IOS_INPUT_ZOOM_SCRIPT }} />
        {/* The scrollbar of open dropdown lists (see lib/select-scrollbar.ts). */}
        <style dangerouslySetInnerHTML={{ __html: SELECT_SCROLLBAR_CSS }} />
      </head>
      <body className="flex min-h-full flex-col">
        {children}
        {/* Column names for tables shown as cards on phones (see components/layout/table-card-labels.tsx). */}
        <TableCardLabels />
        {/* The page does not jump when a popup locks its scrolling (see components/layout/page-scrollbar.tsx). */}
        <PageScrollbar />
        {/* Form text starts with a capital letter (see components/form-capitalize.tsx). */}
        <FormCapitalize />
        {/* Enter and the arrow keys move to the next field (see components/form-keyboard.tsx). */}
        <FormKeyboard />
        <DrawerCloseAnimation />
        {/* Ctrl+V pastes a copied picture or file into an upload box (see components/paste-to-upload.tsx). */}
        <PasteToUpload />
      </body>
    </html>
  );
}
