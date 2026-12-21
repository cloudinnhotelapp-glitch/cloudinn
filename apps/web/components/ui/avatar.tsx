// A round picture with a person's initials (staff and guests have no profile photo). The letters are drawn by CSS, so they
// never become part of the name when it is copied or read out.
import { initials } from '@/lib/format';

// Colours of the pictures; a person keeps the same one everywhere.
const AVATAR_TONES = ['bg-blue-100 text-blue-700', 'bg-emerald-100 text-emerald-700', 'bg-amber-100 text-amber-800', 'bg-violet-100 text-violet-700', 'bg-rose-100 text-rose-700', 'bg-sky-100 text-sky-700'];
const SIZES = { sm: 'h-8 w-8 text-[11px]', lg: 'h-10 w-10 text-xs' };

export function Avatar({ name, size = 'sm' }: { name: string; size?: keyof typeof SIZES }) {
  const tone = [...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % AVATAR_TONES.length;
  return <span aria-hidden="true" data-initials={initials(name)} className={`flex shrink-0 items-center justify-center rounded-full font-bold before:content-[attr(data-initials)] ${SIZES[size]} ${AVATAR_TONES[tone]}`} />;
}
