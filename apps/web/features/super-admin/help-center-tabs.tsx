// Super Admin → Help Center tabs (owner request 2026-12-05): Video Tutorials and Articles, the two parts of the Help
// Center that business users see.
import Link from 'next/link';

// The tabs, with the current one marked.
export function HelpCenterConsoleTabs({ current }: { current: 'tutorials' | 'articles' }) {
  const tabs = [
    { id: 'tutorials', label: 'Video Tutorials', href: '/super-admin/video-tutorials' },
    { id: 'articles', label: 'Articles', href: '/super-admin/help-articles' },
  ] as const;
  return (
    <nav aria-label="Help Center content" className="flex gap-1 border-b border-slate-200 dark:border-slate-700">
      {tabs.map((tab) => (
        <Link
          key={tab.id}
          href={tab.href}
          aria-current={tab.id === current ? 'page' : undefined}
          className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold no-underline ${
            tab.id === current ? 'border-brand-500 text-brand-700 dark:text-brand-300' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
