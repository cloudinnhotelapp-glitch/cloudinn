// Unit tests for the Knowledge Base article body (owner request 2026-12-05): headings, bullet lists, and paragraphs from
// plain text, and the language fallback.
import { articleText, parseArticleBody } from '@hms/shared';

describe('parseArticleBody', () => {
  it('turns plain text into headings, lists, and paragraphs', () => {
    expect(parseArticleBody('## Before you start\nKeep the ID\nready.\n\n- Open Guests\n* Choose Add Guest\nThen save.\r\n\r\n### Done')).toEqual([
      { kind: 'heading', text: 'Before you start' },
      { kind: 'paragraph', text: 'Keep the ID ready.' },
      { kind: 'list', items: ['Open Guests', 'Choose Add Guest'] },
      { kind: 'paragraph', text: 'Then save.' },
      { kind: 'heading', text: 'Done' },
    ]);
    // Markup is kept as text (never HTML).
    expect(parseArticleBody('<script>alert(1)</script>')).toEqual([{ kind: 'paragraph', text: '<script>alert(1)</script>' }]);
    expect(parseArticleBody('')).toEqual([]);
  });

  it('shows Malayalam when written and falls back to English', () => {
    const article = { title: 'Add', titleMl: 'ചേർക്കുക', summary: 'S', summaryMl: null, body: 'English body', bodyMl: null };
    expect(articleText(article, 'ml')).toEqual({ title: 'ചേർക്കുക', summary: 'S', body: 'English body', bodyLanguage: 'en' });
    expect(articleText({ ...article, bodyMl: 'മലയാളം' }, 'ml').bodyLanguage).toBe('ml');
    expect(articleText(article, 'en').title).toBe('Add');
  });
});
