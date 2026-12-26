// The settings panel of the CMS page builder (owner request 2026-12-24 "cms page builder like wordpress elementor"): the
// Content fields of each block type (texts, links, pictures, buttons, cards, questions) and the Style fields every block
// shares (background, text colour, spacing, alignment, anchor, hiding on phones or computers). Each field is described
// once in FIELDS; the editors below draw them.
'use client';

import { useId, useState, type ReactNode } from 'react';
import { CMS_HERO_ILLUSTRATIONS, CMS_LIMITS, CMS_WIDGET_LABELS, CMS_WIDGETS, type CmsBlock, type CmsBlockStyle, type CmsBlockType } from '@hms/shared';
import { Icon, ICON_NAMES, isIconName } from '@/components/ui/icons';
import { CmsMediaPicker } from './cms-media-picker';

type Option = { value: string | number; label: string };
type ListKind = 'buttons' | 'links' | 'items' | 'questions' | 'strings';
export type FieldDef =
  | { key: string; label: string; kind: 'text' | 'textarea' | 'richtext' | 'href' | 'image' | 'icon'; hint?: string }
  | { key: string; label: string; kind: 'select'; options: Option[]; hint?: string }
  | { key: string; label: string; kind: 'checkbox'; hint?: string }
  | { key: string; label: string; kind: ListKind; hint?: string };

const BUTTON_STYLES: Option[] = [
  { value: 'primary', label: 'Amber (main)' },
  { value: 'brand', label: 'Green' },
  { value: 'outline', label: 'Outline' },
];
const RICH_HINT = '**bold**, [link text](https://…), "- " at the start of lines for a list, and a blank line between paragraphs.';
const HREF_HINT = 'A page of the site (/login), a section of this page (#contact), https://…, mailto: or tel:';

// The content fields of each block type.
export const FIELDS: Record<CmsBlockType, FieldDef[]> = {
  navbar: [
    { key: 'brandHref', label: 'Logo link', kind: 'href' },
    { key: 'badge', label: 'Badge beside the logo', kind: 'text', hint: 'For example "Resellers"; leave empty for none.' },
    { key: 'links', label: 'Menu links (computers and tablets)', kind: 'links' },
    { key: 'buttons', label: 'Buttons', kind: 'buttons' },
  ],
  hero: [
    { key: 'eyebrow', label: 'Small heading', kind: 'text' },
    { key: 'title', label: 'Title', kind: 'textarea' },
    { key: 'highlight', label: 'Highlighted words after the title', kind: 'text' },
    { key: 'subtitle', label: 'Subtitle', kind: 'textarea' },
    { key: 'buttons', label: 'Buttons', kind: 'buttons' },
    { key: 'bullets', label: 'Ticks under the buttons', kind: 'strings' },
    { key: 'imageUrl', label: 'Picture on the right', kind: 'image' },
    { key: 'imageAlt', label: 'Picture description (for screen readers)', kind: 'text' },
    {
      key: 'illustration',
      label: 'Example drawing (when no picture)',
      kind: 'select',
      options: CMS_HERO_ILLUSTRATIONS.map((value) => ({ value, label: value === 'none' ? 'None' : value === 'roomBoard' ? 'Room status board' : 'Reseller wallet on a phone' })),
    },
  ],
  heading: [
    { key: 'eyebrow', label: 'Small heading', kind: 'text' },
    { key: 'title', label: 'Title', kind: 'textarea' },
    { key: 'intro', label: 'Intro', kind: 'textarea' },
    {
      key: 'level',
      label: 'Size',
      kind: 'select',
      options: [
        { value: 'h1', label: 'Large (page title)' },
        { value: 'h2', label: 'Medium (section title)' },
        { value: 'h3', label: 'Small' },
      ],
    },
  ],
  text: [{ key: 'body', label: 'Text', kind: 'richtext', hint: RICH_HINT }],
  image: [
    { key: 'url', label: 'Picture', kind: 'image' },
    { key: 'alt', label: 'Picture description (for screen readers)', kind: 'text' },
    { key: 'caption', label: 'Caption', kind: 'text' },
    {
      key: 'maxWidth',
      label: 'Width',
      kind: 'select',
      options: [
        { value: 'sm', label: 'Small' },
        { value: 'md', label: 'Medium' },
        { value: 'lg', label: 'Large' },
        { value: 'full', label: 'Full width' },
      ],
    },
    { key: 'rounded', label: 'Rounded corners', kind: 'checkbox' },
  ],
  imageText: [
    { key: 'imageUrl', label: 'Picture', kind: 'image' },
    { key: 'imageAlt', label: 'Picture description (for screen readers)', kind: 'text' },
    {
      key: 'imageSide',
      label: 'Picture side',
      kind: 'select',
      options: [
        { value: 'left', label: 'Left' },
        { value: 'right', label: 'Right' },
      ],
    },
    { key: 'eyebrow', label: 'Small heading', kind: 'text' },
    { key: 'title', label: 'Title', kind: 'text' },
    { key: 'body', label: 'Text', kind: 'richtext', hint: RICH_HINT },
    { key: 'buttons', label: 'Buttons', kind: 'buttons' },
  ],
  buttons: [{ key: 'buttons', label: 'Buttons', kind: 'buttons' }],
  features: [
    { key: 'eyebrow', label: 'Small heading', kind: 'text' },
    { key: 'title', label: 'Title', kind: 'text' },
    { key: 'intro', label: 'Intro', kind: 'textarea' },
    {
      key: 'columns',
      label: 'Cards per row (computers)',
      kind: 'select',
      options: [
        { value: 2, label: '2' },
        { value: 3, label: '3' },
        { value: 4, label: '4' },
      ],
    },
    {
      key: 'cardStyle',
      label: 'Card style',
      kind: 'select',
      options: [
        { value: 'card', label: 'Bordered cards' },
        { value: 'plain', label: 'Plain (icon and text)' },
      ],
    },
    { key: 'items', label: 'Cards', kind: 'items' },
  ],
  steps: [
    { key: 'eyebrow', label: 'Small heading', kind: 'text' },
    { key: 'title', label: 'Title', kind: 'text' },
    { key: 'intro', label: 'Intro', kind: 'textarea' },
    { key: 'items', label: 'Steps', kind: 'items' },
  ],
  faq: [
    { key: 'eyebrow', label: 'Small heading', kind: 'text' },
    { key: 'title', label: 'Title', kind: 'text' },
    { key: 'items', label: 'Questions', kind: 'questions' },
  ],
  cta: [
    { key: 'title', label: 'Title', kind: 'text' },
    { key: 'body', label: 'Text', kind: 'textarea' },
    { key: 'buttons', label: 'Buttons', kind: 'buttons' },
  ],
  video: [
    { key: 'url', label: 'YouTube link', kind: 'text', hint: 'For example https://www.youtube.com/watch?v=…' },
    { key: 'title', label: 'Video title (for screen readers)', kind: 'text' },
  ],
  spacer: [
    {
      key: 'size',
      label: 'Height',
      kind: 'select',
      options: [
        { value: 'sm', label: 'Small' },
        { value: 'md', label: 'Medium' },
        { value: 'lg', label: 'Large' },
        { value: 'xl', label: 'Extra large' },
      ],
    },
  ],
  divider: [
    {
      key: 'width',
      label: 'Width',
      kind: 'select',
      options: [
        { value: 'narrow', label: 'Narrow' },
        { value: 'full', label: 'Full' },
      ],
    },
  ],
  widget: [{ key: 'name', label: 'Section', kind: 'select', options: CMS_WIDGETS.map((value) => ({ value, label: CMS_WIDGET_LABELS[value] })), hint: 'These sections work as on the current pages: their forms and tabs are part of the app.' }],
  footer: [
    { key: 'text', label: 'Footer text', kind: 'text' },
    { key: 'links', label: 'Links', kind: 'links' },
    { key: 'mobileContact', label: 'Call and WhatsApp buttons at the bottom on phones', kind: 'checkbox' },
  ],
};

const LIST_LIMIT: Record<ListKind, number> = { buttons: CMS_LIMITS.maxButtons, links: CMS_LIMITS.maxLinks, items: CMS_LIMITS.maxItems, questions: CMS_LIMITS.maxItems, strings: CMS_LIMITS.maxBullets };
const LIST_NEW: Record<ListKind, () => unknown> = {
  buttons: () => ({ label: 'Button', href: '#', style: 'brand', icon: '' }),
  links: () => ({ label: 'Link', href: '#' }),
  items: () => ({ icon: 'star', title: 'Title', body: 'Text' }),
  questions: () => ({ q: 'Question?', a: 'Answer.' }),
  strings: () => 'New line',
};
const LIST_ITEM: Record<ListKind, string> = { buttons: 'Button', links: 'Link', items: 'Card', questions: 'Question', strings: 'Line' };
const SUB_FIELDS: Record<Exclude<ListKind, 'strings'>, FieldDef[]> = {
  buttons: [
    { key: 'label', label: 'Text', kind: 'text' },
    { key: 'href', label: 'Link', kind: 'href' },
    { key: 'style', label: 'Style', kind: 'select', options: BUTTON_STYLES },
    { key: 'icon', label: 'Icon', kind: 'icon' },
  ],
  links: [
    { key: 'label', label: 'Text', kind: 'text' },
    { key: 'href', label: 'Link', kind: 'href' },
  ],
  items: [
    { key: 'icon', label: 'Icon', kind: 'icon' },
    { key: 'title', label: 'Title', kind: 'text' },
    { key: 'body', label: 'Text', kind: 'textarea' },
  ],
  questions: [
    { key: 'q', label: 'Question', kind: 'text' },
    { key: 'a', label: 'Answer', kind: 'textarea' },
  ],
};

const input = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';
const smallButton = 'inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 dark:hover:bg-slate-800';

function Label({ htmlFor, children, hint }: { htmlFor?: string; children: ReactNode; hint?: string }) {
  return (
    <>
      <label htmlFor={htmlFor} className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {children}
      </label>
      {hint && <p className="m-0 -mt-0.5 text-[11px] leading-snug text-slate-400">{hint}</p>}
    </>
  );
}

// One field of a block or of a list entry. "mergeKey" lets typing in the same field count as one step for Undo.
function FieldEditor({ def, value, onChange, idPrefix }: { def: FieldDef; value: unknown; onChange: (value: unknown) => void; idPrefix: string }) {
  const id = `${idPrefix}-${def.key}`;
  const [picking, setPicking] = useState(false);
  if (def.kind === 'checkbox')
    return (
      <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
        <input type="checkbox" checked={value === true} onChange={(event) => onChange(event.target.checked)} className="h-4 w-4 accent-brand-600" />
        {def.label}
      </label>
    );
  if (def.kind === 'buttons' || def.kind === 'links' || def.kind === 'items' || def.kind === 'questions' || def.kind === 'strings')
    return <ListEditor def={def} kind={def.kind} value={Array.isArray(value) ? value : []} onChange={onChange} idPrefix={id} />;
  const text = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} hint={def.kind === 'href' ? def.hint ?? HREF_HINT : def.hint}>
        {def.label}
      </Label>
      {def.kind === 'select' ? (
        <select id={id} value={text} onChange={(event) => onChange(typeof def.options[0]?.value === 'number' ? Number(event.target.value) : event.target.value)} className={input}>
          {def.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : def.kind === 'textarea' || def.kind === 'richtext' ? (
        <textarea id={id} value={text} rows={def.kind === 'richtext' ? 8 : 3} onChange={(event) => onChange(event.target.value)} className={`${input} resize-y`} />
      ) : def.kind === 'image' ? (
        <div className="flex flex-col gap-2">
          {text ? (
            // eslint-disable-next-line @next/next/no-img-element -- a preview of the chosen picture
            <img src={text} alt="" className="h-28 w-full rounded-lg border border-slate-200 object-cover dark:border-slate-700" />
          ) : (
            <div className="flex h-20 items-center justify-center rounded-lg border border-dashed border-slate-300 text-xs text-slate-400 dark:border-slate-600">No picture</div>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={() => setPicking(true)} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100">
              <Icon name="image" className="h-4 w-4" />
              {text ? 'Change picture' : 'Choose picture'}
            </button>
            {text && (
              <button type="button" onClick={() => onChange('')} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300">
                Remove
              </button>
            )}
          </div>
          <input id={id} value={text} onChange={(event) => onChange(event.target.value.trim())} placeholder="or paste an https:// picture address" className={input} />
          <CmsMediaPicker
            open={picking}
            onClose={() => setPicking(false)}
            onChoose={(url) => {
              onChange(url);
              setPicking(false);
            }}
          />
        </div>
      ) : def.kind === 'icon' ? (
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">{isIconName(text) ? <Icon name={text} className="h-5 w-5" /> : null}</span>
          <input id={id} value={text} list="cms-icon-names" onChange={(event) => onChange(event.target.value.replace(/[^a-zA-Z0-9]/g, ''))} placeholder="none" className={input} />
        </div>
      ) : (
        <input id={id} value={text} onChange={(event) => onChange(event.target.value)} className={input} />
      )}
    </div>
  );
}

// A list of buttons, links, cards, questions or lines: add, remove, and move entries.
function ListEditor({ def, kind, value, onChange, idPrefix }: { def: FieldDef; kind: ListKind; value: unknown[]; onChange: (value: unknown) => void; idPrefix: string }) {
  const [open, setOpen] = useState<number | null>(value.length === 1 ? 0 : null);
  const limit = LIST_LIMIT[kind];
  const set = (index: number, item: unknown) => onChange(value.map((current, i) => (i === index ? item : current)));
  const move = (index: number, to: number) => {
    const next = [...value];
    const [item] = next.splice(index, 1);
    next.splice(to, 0, item);
    onChange(next);
    setOpen(to);
  };
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
      <legend className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{def.label}</legend>
      {value.map((item, index) => {
        const title = kind === 'strings' ? '' : String((item as Record<string, unknown>)[kind === 'questions' ? 'q' : kind === 'items' ? 'title' : 'label'] ?? '');
        return (
          <div key={index} className="rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center gap-1 px-2 py-1">
              {kind === 'strings' ? (
                <input aria-label={`${LIST_ITEM[kind]} ${index + 1}`} value={String(item ?? '')} onChange={(event) => set(index, event.target.value)} className={`${input} border-transparent px-1`} />
              ) : (
                <button type="button" onClick={() => setOpen(open === index ? null : index)} aria-expanded={open === index} className="flex min-w-0 flex-1 items-center gap-1.5 truncate py-1 text-left text-sm font-medium text-slate-700 dark:text-slate-200">
                  <Icon name={open === index ? 'chevronDown' : 'chevronRight'} className="h-4 w-4 shrink-0 text-slate-400" />
                  <span className="truncate">{title || `${LIST_ITEM[kind]} ${index + 1}`}</span>
                </button>
              )}
              <button type="button" aria-label={`Move ${LIST_ITEM[kind].toLowerCase()} ${index + 1} up`} disabled={index === 0} onClick={() => move(index, index - 1)} className={smallButton}>
                <Icon name="arrowUp" className="h-4 w-4" />
              </button>
              <button type="button" aria-label={`Move ${LIST_ITEM[kind].toLowerCase()} ${index + 1} down`} disabled={index === value.length - 1} onClick={() => move(index, index + 1)} className={smallButton}>
                <Icon name="arrowDown" className="h-4 w-4" />
              </button>
              <button type="button" aria-label={`Remove ${LIST_ITEM[kind].toLowerCase()} ${index + 1}`} onClick={() => onChange(value.filter((_, i) => i !== index))} className={`${smallButton} hover:text-red-600`}>
                <Icon name="trash" className="h-4 w-4" />
              </button>
            </div>
            {kind !== 'strings' && open === index && (
              <div className="flex flex-col gap-3 border-t border-slate-100 p-3 dark:border-slate-800">
                {SUB_FIELDS[kind].map((sub) => (
                  <FieldEditor key={sub.key} def={sub} idPrefix={`${idPrefix}-${index}`} value={(item as Record<string, unknown>)[sub.key]} onChange={(next) => set(index, { ...(item as object), [sub.key]: next })} />
                ))}
              </div>
            )}
          </div>
        );
      })}
      <button
        type="button"
        disabled={value.length >= limit}
        onClick={() => {
          onChange([...value, LIST_NEW[kind]()]);
          setOpen(value.length);
        }}
        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600 hover:border-brand-400 hover:text-brand-700 disabled:opacity-50 dark:border-slate-600 dark:text-slate-300"
      >
        <Icon name="plus" className="h-4 w-4" />
        Add {LIST_ITEM[kind].toLowerCase()}
      </button>
    </fieldset>
  );
}

// The Content tab: the fields of the selected block.
export function ContentFields({ block, onChange }: { block: CmsBlock; onChange: (key: string, value: unknown) => void }) {
  const idPrefix = `cms-${block.id}`;
  const props = block.props as unknown as Record<string, unknown>;
  return (
    <div className="flex flex-col gap-4">
      <datalist id="cms-icon-names">
        {ICON_NAMES.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      {FIELDS[block.type].map((def) => (
        <FieldEditor key={def.key} def={def} idPrefix={idPrefix} value={props[def.key]} onChange={(value) => onChange(def.key, value)} />
      ))}
    </div>
  );
}

const SWATCHES = ['#ffffff', '#f8fafc', '#f3faf7', '#ecfdf5', '#fffbeb', '#2d7d62', '#236350', '#0f172a', '#1e293b'];

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; icon?: Parameters<typeof Icon>[0]['name'] }[]; onChange: (value: T) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      <div role="group" aria-label={label} className="grid gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold ${value === option.value ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'}`}
          >
            {option.icon && <Icon name={option.icon} className="h-4 w-4" />}
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// The Style tab: the same for every block.
export function StyleFields({ style, onChange }: { style: CmsBlockStyle; onChange: (patch: Partial<CmsBlockStyle>, key: string) => void }) {
  const id = useId();
  const validColour = /^#[0-9a-fA-F]{6}$/.test(style.background);
  const [colourText, setColourText] = useState(style.background);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-bg`}>Background colour</Label>
        <div className="flex items-center gap-2">
          <input type="color" aria-label="Pick a background colour" value={validColour ? style.background : '#ffffff'} onChange={(event) => (setColourText(event.target.value), onChange({ background: event.target.value }, 'background'))} className="h-9 w-12 cursor-pointer rounded-lg border border-slate-200 bg-white p-1" />
          <input
            id={`${id}-bg`}
            value={colourText}
            placeholder="None"
            onChange={(event) => {
              const next = event.target.value.trim();
              setColourText(next);
              if (next === '' || /^#[0-9a-fA-F]{6}$/.test(next)) onChange({ background: next.toLowerCase() }, 'background');
            }}
            className={input}
          />
          <button type="button" onClick={() => (setColourText(''), onChange({ background: '' }, 'background-clear'))} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300">
            None
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {SWATCHES.map((colour) => (
            <button key={colour} type="button" aria-label={`Background ${colour}`} onClick={() => (setColourText(colour), onChange({ background: colour }, 'background-swatch'))} className={`h-6 w-6 rounded-md border ${style.background === colour ? 'ring-2 ring-brand-500 ring-offset-1' : 'border-slate-300'}`} style={{ backgroundColor: colour }} />
          ))}
        </div>
      </div>
      <Segmented
        label="Text colour"
        value={style.text}
        options={[
          { value: 'dark', label: 'Dark' },
          { value: 'light', label: 'White' },
        ]}
        onChange={(text) => onChange({ text }, 'text')}
      />
      <Segmented
        label="Space above and below"
        value={style.paddingY}
        options={[
          { value: 'none', label: '0' },
          { value: 'sm', label: 'S' },
          { value: 'md', label: 'M' },
          { value: 'lg', label: 'L' },
          { value: 'xl', label: 'XL' },
        ]}
        onChange={(paddingY) => onChange({ paddingY }, 'paddingY')}
      />
      <Segmented
        label="Alignment"
        value={style.align}
        options={[
          { value: 'left', label: 'Left' },
          { value: 'center', label: 'Centre' },
          { value: 'right', label: 'Right' },
        ]}
        onChange={(align) => onChange({ align }, 'align')}
      />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-anchor`} hint="Menu links and buttons can jump here with #name (small letters, digits and dashes).">
          Anchor name
        </Label>
        <input id={`${id}-anchor`} value={style.anchor} placeholder="for example features" onChange={(event) => onChange({ anchor: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') }, 'anchor')} className={input} />
      </div>
      <Segmented
        label="Show on"
        value={style.hideOn}
        options={[
          { value: 'none', label: 'All' },
          { value: 'mobile', label: 'Not phones' },
          { value: 'desktop', label: 'Phones only' },
        ]}
        onChange={(hideOn) => onChange({ hideOn }, 'hideOn')}
      />
    </div>
  );
}
