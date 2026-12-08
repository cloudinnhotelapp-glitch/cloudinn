// Renders a Knowledge Base article body (owner request 2026-12-05): headings, bullet lists, and paragraphs from plain
// text (parseArticleBody). Text is shown as text, never as HTML, so an article cannot carry markup or scripts.
import { parseArticleBody } from '@hms/shared';

// The article's blocks.
export function ArticleBody({ body, lang }: { body: string; lang?: string }) {
  return (
    <div lang={lang} className="flex flex-col gap-3 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
      {parseArticleBody(body).map((block, index) => {
        if (block.kind === 'heading') {
          return (
            <h3 key={index} className="m-0 mt-2 text-base font-semibold text-slate-900 dark:text-slate-100">
              {block.text}
            </h3>
          );
        }
        if (block.kind === 'list') {
          return (
            <ul key={index} className="m-0 flex list-disc flex-col gap-1 pl-5">
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{item}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={index} className="m-0">
            {block.text}
          </p>
        );
      })}
    </div>
  );
}
