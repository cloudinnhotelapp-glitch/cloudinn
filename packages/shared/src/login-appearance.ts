// The look of the role-selection page on /login, set by the Super Admin (owner request 2026-12-23: "add super admin to
// control styles change background color or background image to this page").

/** DEFAULT: the left sidebar's background; COLOR: one colour; IMAGE: an uploaded picture covering the page. */
export const LOGIN_BACKGROUND_MODES = ['DEFAULT', 'COLOR', 'IMAGE'] as const;
export type LoginBackgroundMode = (typeof LOGIN_BACKGROUND_MODES)[number];

/** The colour of the title on the page: dark text for light backgrounds, white for dark ones and pictures. */
export const LOGIN_TITLE_TONES = ['DARK', 'LIGHT'] as const;
export type LoginTitleTone = (typeof LOGIN_TITLE_TONES)[number];

/** A colour as #rrggbb. */
export const LOGIN_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

/** Largest picture accepted (it is stored as WebP, at most 2400 pixels wide). */
export const LOGIN_BACKGROUND_MAX_BYTES = 5 * 1024 * 1024;

/** What the page and the Super Admin settings show. */
export interface LoginAppearance {
  mode: LoginBackgroundMode;
  /** The chosen colour (also shown behind a picture while it loads); null = never chosen. */
  color: string | null;
  titleTone: LoginTitleTone;
  /** When the picture was uploaded (its address changes with it); null = no picture. */
  imageUpdatedAt: string | null;
}

/** Saved by the Super Admin (the picture is uploaded separately). */
export interface SaveLoginAppearanceInput {
  mode: LoginBackgroundMode;
  color: string | null;
  titleTone: LoginTitleTone;
}

/** Nothing set: the page as designed. */
export const DEFAULT_LOGIN_APPEARANCE: LoginAppearance = { mode: 'DEFAULT', color: null, titleTone: 'DARK', imageUpdatedAt: null };

/** The picture's address; the upload time makes browsers load a new one at once. */
export function loginBackgroundImageUrl(updatedAt: string): string {
  return `/api/v1/login-appearance/image?v=${encodeURIComponent(updatedAt)}`;
}

/** The style sheet the login page loads for a look (empty for the default look). Only a checked #rrggbb colour and the
 * picture's own address reach the CSS. */
export function loginBackgroundCss(look: LoginAppearance): string {
  const color = look.color && LOGIN_COLOR_PATTERN.test(look.color) ? look.color : null;
  let background: string | null = null;
  if (look.mode === 'COLOR' && color) background = color;
  if (look.mode === 'IMAGE' && look.imageUpdatedAt) background = `${color ?? '#334155'} url("${loginBackgroundImageUrl(look.imageUpdatedAt)}") center / cover no-repeat`;
  if (!background) return '';
  const title = look.titleTone === 'LIGHT' ? 'color:#fff;text-shadow:0 1px 3px rgb(0 0 0 / 0.35)' : 'color:#1e293b;text-shadow:none';
  return `.role-popup::backdrop,.role-popup-backdrop{background:${background}}.role-popup-title{${title}}`;
}
