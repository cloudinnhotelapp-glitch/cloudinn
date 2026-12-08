// Help Center Knowledge Base (owner request 2026-12-05): help articles in English and Malayalam, written and published by
// the Super Admin, read by Business Admins, Managers, and Receptionists ("tutorials.view" opens the whole Help Center).
// Articles use the tutorial categories. The body is plain text with a few simple marks, turned into blocks by
// parseArticleBody (never rendered as HTML).
import type { TutorialLanguage } from './video-tutorials.js';

// Longest accepted body, in characters.
export const HELP_ARTICLE_BODY_MAX = 20_000;

// A help article.
export interface HelpArticleSummary {
  id: string;
  title: string;
  titleMl: string | null;
  summary: string | null;
  summaryMl: string | null;
  body: string;
  bodyMl: string | null;
  category: { id: string; name: string; nameMl: string; slug: string };
  displayOrder: number;
  isPublished: boolean;
  publishedAt: string | null;
  updatedAt: string;
}

// Super Admin: a new article or changed details.
export interface SaveHelpArticleRequest {
  title: string;
  titleMl?: string | null;
  summary?: string | null;
  summaryMl?: string | null;
  body: string;
  bodyMl?: string | null;
  categoryId: string;
  displayOrder?: number;
}

// A help category with its published article count (business) or all articles (Super Admin).
export interface HelpArticleCategory {
  id: string;
  name: string;
  nameMl: string;
  slug: string;
  displayOrder: number;
  articleCount: number;
}

// One block of an article body.
export type ArticleBlock = { kind: 'heading'; text: string } | { kind: 'paragraph'; text: string } | { kind: 'list'; items: string[] };

// Splits an article body into headings ("## "), bullet lists ("- " or "* "), and paragraphs (separated by blank lines).
export function parseArticleBody(body: string): ArticleBlock[] {
  const blocks: ArticleBlock[] = [];
  let paragraph: string[] = [];
  let list: string[] | null = null;
  const flush = () => {
    if (paragraph.length > 0) blocks.push({ kind: 'paragraph', text: paragraph.join(' ') });
    paragraph = [];
    if (list) blocks.push({ kind: 'list', items: list });
    list = null;
  };
  for (const raw of body.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (line === '') {
      flush();
    } else if (/^#{1,3}\s+/.test(line)) {
      flush();
      blocks.push({ kind: 'heading', text: line.replace(/^#{1,3}\s+/, '') });
    } else if (/^[-*]\s+/.test(line)) {
      if (paragraph.length > 0) flush();
      (list ??= []).push(line.replace(/^[-*]\s+/, ''));
    } else {
      if (list) flush();
      paragraph.push(line);
    }
  }
  flush();
  return blocks;
}

// The article's title, summary, and body in the chosen language, falling back to English.
export function articleText(article: Pick<HelpArticleSummary, 'title' | 'titleMl' | 'summary' | 'summaryMl' | 'body' | 'bodyMl'>, language: TutorialLanguage) {
  const ml = language === 'ml';
  return {
    title: ml && article.titleMl ? article.titleMl : article.title,
    summary: ml && article.summaryMl ? article.summaryMl : article.summary,
    body: ml && article.bodyMl ? article.bodyMl : article.body,
    /** The language the body is actually in. */
    bodyLanguage: (ml && article.bodyMl ? 'ml' : 'en') as TutorialLanguage,
  };
}
