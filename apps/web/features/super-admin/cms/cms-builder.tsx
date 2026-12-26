// The CMS page builder of the Super Admin console (/super-admin/cms-pages/<id>, owner requests 2026-12-24 "add cms pages menu
// in super admin leftsidebar to edit /home and /reseller pages like page builder and add option to add new pages", "cms page
// builder like wordpress elementor"). It fills the screen like Elementor:
// - left: the widgets (click or drag one onto the page), the list of blocks (Layers), and the page settings;
// - middle: the page as visitors see it, in a Desktop, Tablet or Mobile frame; click a block to edit it, hover it for
//   Move up / Move down / Duplicate / Delete, and drag blocks to reorder them;
// - right: the selected block's Content and Style settings.
// Undo / Redo (also Ctrl+Z / Ctrl+Y), Save draft (also Ctrl+S) and Publish are at the top. Save keeps a draft; the public
// page changes only on Publish. Leaving with unsaved changes asks first.
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { CMS_BLOCK_LABELS, CMS_BLOCK_TYPES, CMS_LIMITS, CMS_SLUG_PATTERN, CMS_WIDGET_LABELS, newCmsBlock, type CmsBlock, type CmsBlockStyle, type CmsBlockType, type CmsPageDetail, type SaveCmsPageBody } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormErrors } from '@/components/ui/fields';
import { Icon, type IconName } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { CmsBlockView } from '@/features/cms/cms-blocks';
import { cmsTemplate } from '@/features/cms/cms-templates';
import { ContentFields, StyleFields } from './cms-fields';
import { CmsStatusBadge } from './cms-pages-view';

const WIDGET_ICONS: Record<CmsBlockType, IconName> = {
  navbar: 'menu',
  hero: 'web',
  heading: 'article',
  text: 'subtitles',
  image: 'image',
  imageText: 'addPhoto',
  buttons: 'toggleOn',
  features: 'roomGrid',
  steps: 'list',
  faq: 'help',
  cta: 'campaign',
  video: 'play',
  spacer: 'sliders',
  divider: 'minus',
  widget: 'widgets',
  footer: 'menuBook',
};
const DEVICES: { value: Device; label: string; icon: IconName; width: string }[] = [
  { value: 'desktop', label: 'Desktop', icon: 'desktop', width: '100%' },
  { value: 'tablet', label: 'Tablet', icon: 'tablet', width: '768px' },
  { value: 'mobile', label: 'Mobile', icon: 'smartphone', width: '390px' },
];
const DRAG_TYPE = 'application/x-cms-block';

type Device = 'desktop' | 'tablet' | 'mobile';
type Meta = { title: string; slug: string; metaDescription: string };
type History = { past: CmsBlock[][]; present: CmsBlock[]; future: CmsBlock[][]; key: string; at: number };

const newId = () => `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

// A short name for a block in the Layers list.
function blockName(block: CmsBlock): string {
  const props = block.props as unknown as Record<string, unknown>;
  if (block.type === 'widget') return CMS_WIDGET_LABELS[block.props.name];
  const text = [props.title, props.eyebrow, props.body, props.text].find((value) => typeof value === 'string' && value.trim() !== '') as string | undefined;
  return text ? text.replace(/\*\*|\[|\]\([^)]*\)/g, '').slice(0, 40) : CMS_BLOCK_LABELS[block.type];
}

export function CmsBuilderView({ id }: { id: string }) {
  const page = useApiQuery<CmsPageDetail>(`/super-admin/cms/pages/${id}`);
  if (page.error)
    return (
      <div className="p-6">
        <ErrorState error={page.error} onRetry={page.reload} />
      </div>
    );
  if (!page.data) return <LoadingState label="Opening the page builder…" />;
  return <Builder page={page.data} />;
}

function Builder({ page: initial }: { page: CmsPageDetail }) {
  const router = useRouter();
  const notify = useNotify();
  const [page, setPage] = useState(initial);
  const [meta, setMeta] = useState<Meta>({ title: initial.title, slug: initial.slug, metaDescription: initial.metaDescription });
  // A Home or Reseller page with nothing saved yet opens with the design of today's coded page (owner request 2026-12-24
  // "display current home and reseller page design default here"); it is saved on the first Save draft or Publish.
  const [startBlocks] = useState(() => (initial.isSystem && initial.blocks.length === 0 ? cmsTemplate(initial.slug) : initial.blocks));
  const [serverEmpty, setServerEmpty] = useState(initial.blocks.length === 0);
  const [history, setHistory] = useState<History>({ past: [], present: startBlocks, future: [], key: '', at: 0 });
  const blocks = history.present;
  const [saved, setSaved] = useState(() => JSON.stringify({ meta: { title: initial.title, slug: initial.slug, metaDescription: initial.metaDescription }, blocks: startBlocks }));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [device, setDevice] = useState<Device>('desktop');
  const [leftTab, setLeftTab] = useState<'widgets' | 'layers' | 'page'>('widgets');
  const [rightTab, setRightTab] = useState<'content' | 'style'>('content');
  const [dropAt, setDropAt] = useState<number | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState<'save' | 'publish' | 'unpublish' | null>(null);
  const [confirm, setConfirm] = useState<'leave' | 'template' | 'unpublish' | null>(null);
  const dragging = useRef<{ from?: number; type?: CmsBlockType } | null>(null);
  const dirty = useMemo(() => JSON.stringify({ meta, blocks }) !== saved, [meta, blocks, saved]);
  const selectedIndex = blocks.findIndex((block) => block.id === selectedId);
  const selected = selectedIndex >= 0 ? blocks[selectedIndex]! : null;

  // Every change goes through here, so Undo can step back. Typing in one field counts as one step.
  const update = useCallback((change: (blocks: CmsBlock[]) => CmsBlock[], key = '') => {
    setHistory((current) => {
      const next = change(current.present);
      if (next === current.present) return current;
      const now = Date.now();
      const merge = key !== '' && key === current.key && now - current.at < 1500;
      return { past: merge ? current.past : [...current.past.slice(-99), current.present], present: next, future: [], key, at: now };
    });
  }, []);
  const undo = useCallback(() => setHistory((h) => (h.past.length === 0 ? h : { past: h.past.slice(0, -1), present: h.past[h.past.length - 1]!, future: [h.present, ...h.future], key: '', at: 0 })), []);
  const redo = useCallback(() => setHistory((h) => (h.future.length === 0 ? h : { past: [...h.past, h.present], present: h.future[0]!, future: h.future.slice(1), key: '', at: 0 })), []);

  function insert(type: CmsBlockType, at?: number) {
    if (blocks.length >= CMS_LIMITS.maxBlocks) return setErrors([`A page can have at most ${CMS_LIMITS.maxBlocks} blocks.`]);
    const block = newCmsBlock(type, newId());
    const index = at ?? (selectedIndex >= 0 ? selectedIndex + 1 : blocks.length);
    update((list) => [...list.slice(0, index), block, ...list.slice(index)]);
    setSelectedId(block.id);
    setRightTab('content');
  }
  function move(from: number, to: number) {
    if (to < 0 || to >= blocks.length || from === to) return;
    update((list) => {
      const next = [...list];
      const [block] = next.splice(from, 1);
      next.splice(to, 0, block!);
      return next;
    });
  }
  function duplicate(index: number) {
    if (blocks.length >= CMS_LIMITS.maxBlocks) return setErrors([`A page can have at most ${CMS_LIMITS.maxBlocks} blocks.`]);
    const copy = { ...clone(blocks[index]!), id: newId() } as CmsBlock;
    update((list) => [...list.slice(0, index + 1), copy, ...list.slice(index + 1)]);
    setSelectedId(copy.id);
  }
  function remove(index: number) {
    const id = blocks[index]?.id;
    update((list) => list.filter((_, i) => i !== index));
    if (id === selectedId) setSelectedId(null);
  }
  const setProp = (key: string, value: unknown) => selected && update((list) => list.map((block) => (block.id === selected.id ? ({ ...block, props: { ...block.props, [key]: value } } as CmsBlock) : block)), `${selected.id}:p:${key}`);
  const setStyle = (patch: Partial<CmsBlockStyle>, key: string) => selected && update((list) => list.map((block) => (block.id === selected.id ? ({ ...block, style: { ...block.style, ...patch } } as CmsBlock) : block)), `${selected.id}:s:${key}`);

  // Drag and drop: a widget from the panel, or a block of the page to a new place.
  function dropIndex(event: DragEvent<HTMLElement>, index: number): number {
    const box = event.currentTarget.getBoundingClientRect();
    return event.clientY < box.top + box.height / 2 ? index : index + 1;
  }
  function drop(at: number) {
    const drag = dragging.current;
    dragging.current = null;
    setDropAt(null);
    if (!drag) return;
    if (drag.type) insert(drag.type, at);
    else if (drag.from !== undefined) {
      const from = drag.from;
      const to = at > from ? at - 1 : at;
      move(from, to);
    }
  }

  const body = (): SaveCmsPageBody => ({ title: meta.title.trim(), slug: meta.slug.trim().toLowerCase(), metaDescription: meta.metaDescription.trim(), blocks });
  async function save(quiet = false): Promise<CmsPageDetail | null> {
    setErrors([]);
    const draft = body();
    if (draft.title.length < 2) return setErrors(['Enter the page title (at least 2 characters) in Page settings.']), setLeftTab('page'), null;
    if (!CMS_SLUG_PATTERN.test(draft.slug)) return setErrors(['Page address: use small letters, digits and dashes (for example about-us).']), setLeftTab('page'), null;
    setBusy('save');
    try {
      const result = await apiRequest<CmsPageDetail>('PUT', `/super-admin/cms/pages/${page.id}`, { body: draft });
      setPage(result);
      setSaved(JSON.stringify({ meta, blocks }));
      setServerEmpty(result.blocks.length === 0);
      if (!quiet) notify('Draft saved. Publish to show it on the site.', 'success');
      return result;
    } catch (error) {
      setErrors(errorMessages(error));
      return null;
    } finally {
      setBusy(null);
    }
  }
  async function publish() {
    if (blocks.length === 0) return setErrors(['Add at least one block before publishing.']);
    if ((dirty || serverEmpty) && !(await save(true))) return;
    setBusy('publish');
    setErrors([]);
    try {
      const result = await apiRequest<CmsPageDetail>('POST', `/super-admin/cms/pages/${page.id}/publish`);
      setPage(result);
      notify(`Published. ${result.path} now shows this page.`, 'success');
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setBusy(null);
    }
  }
  async function unpublish() {
    const result = await apiRequest<CmsPageDetail>('POST', `/super-admin/cms/pages/${page.id}/unpublish`);
    setPage(result);
    notify(page.isSystem ? `Unpublished. ${result.path} shows the standard page again.` : 'Unpublished. The page is no longer on the site.', 'success');
  }

  // Keyboard: Ctrl+S saves; Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z) undo and redo when not typing in a field.
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === 's') {
        event.preventDefault();
        void saveRef.current();
      } else if (!isTyping(event.target) && (key === 'z' || key === 'y')) {
        event.preventDefault();
        if (key === 'y' || event.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  // The browser asks before closing or reloading with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const frameWidth = DEVICES.find((d) => d.value === device)!.width;
  const hiddenHere = (block: CmsBlock) => (block.style.hideOn === 'mobile' && device === 'mobile') || (block.style.hideOn === 'desktop' && device !== 'mobile');
  const published = page.status !== 'DRAFT';

  return (
    <section aria-label="Page builder" className="fixed inset-0 z-[60] flex flex-col bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top bar */}
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
        <button type="button" onClick={() => (dirty ? setConfirm('leave') : router.push('/super-admin/cms-pages'))} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
          <Icon name="arrowLeft" className="h-5 w-5" />
          CMS Pages
        </button>
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="m-0 truncate text-base font-bold">{meta.title || 'Untitled page'}</h1>
          <CmsStatusBadge status={page.status} />
          {dirty && <span className="text-xs font-semibold text-amber-600">Unsaved changes</span>}
        </div>
        <div role="group" aria-label="Preview size" className="mx-auto flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          {DEVICES.map((option) => (
            <button key={option.value} type="button" aria-label={option.label} title={option.label} aria-pressed={device === option.value} onClick={() => setDevice(option.value)} className={`inline-flex h-8 w-9 items-center justify-center rounded-md ${device === option.value ? 'bg-white text-brand-700 shadow-sm dark:bg-slate-700 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'}`}>
              <Icon name={option.icon} className="h-5 w-5" />
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={history.past.length === 0} onClick={undo} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800">
            <Icon name="undo" className="h-5 w-5" />
          </button>
          <button type="button" aria-label="Redo" title="Redo (Ctrl+Y)" disabled={history.future.length === 0} onClick={redo} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800">
            <Icon name="redo" className="h-5 w-5" />
          </button>
        </div>
        <div className="flex items-center gap-2">
          {published && (
            <a href={page.path} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-semibold text-slate-600 no-underline hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
              <Icon name="eye" className="h-4 w-4" />
              View live
            </a>
          )}
          {published && (
            <Button variant="softDanger" disabled={busy !== null} onClick={() => setConfirm('unpublish')}>
              Unpublish
            </Button>
          )}
          <Button variant="secondary" busy={busy === 'save'} disabled={busy !== null && busy !== 'save'} onClick={() => void save()}>
            Save draft
          </Button>
          <Button busy={busy === 'publish'} disabled={busy !== null && busy !== 'publish'} onClick={() => void publish()}>
            <Icon name="rocket" className="h-4 w-4" />
            {page.status === 'PUBLISHED' && !dirty ? 'Published' : 'Publish'}
          </Button>
        </div>
      </header>
      {errors.length > 0 && (
        <div className="shrink-0 border-b border-red-100 bg-white px-4 py-2 dark:border-red-900 dark:bg-slate-900">
          <FormErrors messages={errors} />
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {/* Left panel */}
        <aside aria-label="Widgets and page settings" className="ui-scroll flex w-72 shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div role="tablist" aria-label="Left panel" className="grid shrink-0 grid-cols-3 border-b border-slate-200 dark:border-slate-800">
            {(
              [
                ['widgets', 'Widgets', 'widgets'],
                ['layers', 'Layers', 'layers'],
                ['page', 'Page', 'settings'],
              ] as const
            ).map(([value, label, icon]) => (
              <button key={value} type="button" role="tab" aria-selected={leftTab === value} onClick={() => setLeftTab(value)} className={`flex flex-col items-center gap-0.5 py-2.5 text-xs font-semibold ${leftTab === value ? 'border-b-2 border-brand-500 text-brand-700 dark:text-brand-300' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'}`}>
                <Icon name={icon} className="h-5 w-5" />
                {label}
              </button>
            ))}
          </div>
          {leftTab === 'widgets' && (
            <div className="p-3">
              <p className="m-0 mb-3 text-xs text-slate-500 dark:text-slate-400">Click a widget to add it below the selected block, or drag it onto the page.</p>
              <ul aria-label="Widgets" className="m-0 grid list-none grid-cols-2 gap-2 p-0">
                {CMS_BLOCK_TYPES.map((type) => (
                  <li key={type}>
                    <button
                      type="button"
                      draggable
                      onDragStart={(event) => {
                        dragging.current = { type };
                        event.dataTransfer.effectAllowed = 'copy';
                        event.dataTransfer.setData(DRAG_TYPE, type);
                      }}
                      onDragEnd={() => {
                        dragging.current = null;
                        setDropAt(null);
                      }}
                      onClick={() => insert(type)}
                      className="flex h-20 w-full cursor-grab flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 text-center text-xs font-semibold text-slate-700 hover:border-brand-400 hover:text-brand-700 hover:shadow-sm active:cursor-grabbing dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Icon name={WIDGET_ICONS[type]} className="h-6 w-6" />
                      {CMS_BLOCK_LABELS[type]}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {leftTab === 'layers' && (
            <div className="p-3">
              {blocks.length === 0 ? (
                <p className="m-0 text-sm text-slate-500">No blocks yet.</p>
              ) : (
                <ol aria-label="Blocks" className="m-0 flex list-none flex-col gap-1 p-0">
                  {blocks.map((block, index) => (
                    <li key={block.id} className={`flex items-center gap-1 rounded-lg border px-2 py-1 ${block.id === selectedId ? 'border-brand-400 bg-brand-50 dark:bg-brand-950' : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
                      <button type="button" onClick={() => (setSelectedId(block.id), document.getElementById(`cms-block-${block.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))} className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left text-sm">
                        <Icon name={WIDGET_ICONS[block.type]} className="h-4 w-4 shrink-0 text-slate-400" />
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{blockName(block)}</span>
                          <span className="block text-[11px] text-slate-400">{CMS_BLOCK_LABELS[block.type]}</span>
                        </span>
                      </button>
                      <button type="button" aria-label={`Move ${blockName(block)} up`} disabled={index === 0} onClick={() => move(index, index - 1)} className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-white disabled:opacity-30 dark:hover:bg-slate-700">
                        <Icon name="arrowUp" className="h-4 w-4" />
                      </button>
                      <button type="button" aria-label={`Move ${blockName(block)} down`} disabled={index === blocks.length - 1} onClick={() => move(index, index + 1)} className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-white disabled:opacity-30 dark:hover:bg-slate-700">
                        <Icon name="arrowDown" className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
          {leftTab === 'page' && (
            <PageSettings
              meta={meta}
              page={page}
              onChange={setMeta}
              onTemplate={() => setConfirm('template')}
            />
          )}
        </aside>

        {/* Canvas */}
        <div
          className="ui-scroll min-w-0 flex-1 overflow-auto p-4"
          onClick={() => setSelectedId(null)}
          onDragOver={(event) => {
            if (!dragging.current) return;
            event.preventDefault();
            if (blocks.length === 0) setDropAt(0);
          }}
          onDrop={(event) => {
            event.preventDefault();
            drop(dropAt ?? blocks.length);
          }}
        >
          <div
            aria-label="Page preview"
            className="light-surface @container mx-auto min-h-full overflow-x-clip bg-white font-sans text-slate-800 shadow-lg transition-[width] duration-200"
            style={{ width: frameWidth, maxWidth: '100%' }}
            // Links and buttons of the page do nothing in the builder; a click selects the block.
            onClickCapture={(event) => {
              if ((event.target as HTMLElement).closest('a')) event.preventDefault();
            }}
          >
            {blocks.length === 0 ? (
              <div className={`m-6 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-6 py-24 text-center ${dropAt === 0 ? 'border-sky-500 bg-sky-50' : 'border-slate-300'}`}>
                <Icon name="widgets" className="h-10 w-10 text-slate-300" />
                <p className="m-0 text-base font-semibold text-slate-600">This page is empty</p>
                <p className="m-0 text-sm text-slate-500">Drag a widget here, or click one on the left.{page.isSystem ? ' Or open Page settings and start from the current page.' : ''}</p>
              </div>
            ) : (
              blocks.map((block, index) => (
                <CanvasBlock
                  key={block.id}
                  block={block}
                  slug={meta.slug}
                  index={index}
                  count={blocks.length}
                  selected={block.id === selectedId}
                  dimmed={hiddenHere(block)}
                  dropBefore={dropAt === index}
                  dropAfter={index === blocks.length - 1 && dropAt === blocks.length}
                  onSelect={() => {
                    setSelectedId(block.id);
                    setRightTab('content');
                  }}
                  onMove={(to) => move(index, to)}
                  onDuplicate={() => duplicate(index)}
                  onRemove={() => remove(index)}
                  onDragStart={(event) => {
                    dragging.current = { from: index };
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData(DRAG_TYPE, block.id);
                  }}
                  onDragOver={(event) => {
                    if (!dragging.current) return;
                    event.preventDefault();
                    event.stopPropagation();
                    const at = dropIndex(event, index);
                    if (at !== dropAt) setDropAt(at);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    drop(dropIndex(event, index));
                  }}
                  onDragEnd={() => {
                    dragging.current = null;
                    setDropAt(null);
                  }}
                />
              ))
            )}
          </div>
        </div>

        {/* Right panel */}
        <aside aria-label="Block settings" className="ui-scroll w-80 shrink-0 overflow-y-auto border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {!selected ? (
            <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
              <Icon name="edit" className="h-8 w-8 text-slate-300" />
              <p className="m-0 text-sm font-semibold text-slate-600 dark:text-slate-300">Click a block on the page to edit it</p>
              <p className="m-0 text-xs text-slate-400">Its content and style settings show here.</p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                <h2 className="m-0 flex items-center gap-2 text-sm font-bold">
                  <Icon name={WIDGET_ICONS[selected.type]} className="h-5 w-5 text-brand-600" />
                  {CMS_BLOCK_LABELS[selected.type]}
                </h2>
                <button type="button" aria-label="Close block settings" onClick={() => setSelectedId(null)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
                  <Icon name="close" className="h-5 w-5" />
                </button>
              </div>
              <div role="tablist" aria-label="Block settings" className="grid grid-cols-2 border-b border-slate-200 dark:border-slate-800">
                {(
                  [
                    ['content', 'Content'],
                    ['style', 'Style'],
                  ] as const
                ).map(([value, label]) => (
                  <button key={value} type="button" role="tab" aria-selected={rightTab === value} onClick={() => setRightTab(value)} className={`py-2.5 text-sm font-semibold ${rightTab === value ? 'border-b-2 border-brand-500 text-brand-700 dark:text-brand-300' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'}`}>
                    {label}
                  </button>
                ))}
              </div>
              <div className="p-4">
                {rightTab === 'content' ? <ContentFields key={selected.id} block={selected} onChange={setProp} /> : <StyleFields key={`${selected.id}${selected.style.background}`} style={selected.style} onChange={setStyle} />}
              </div>
            </>
          )}
        </aside>
      </div>

      <ConfirmDialog open={confirm === 'leave'} tone="danger" title="Leave without saving?" description="Your changes since the last save will be lost." confirmLabel="Leave" onClose={() => setConfirm(null)} onConfirm={async () => router.push('/super-admin/cms-pages')} />
      <ConfirmDialog
        open={confirm === 'template'}
        title="Start from the current page?"
        description={`The blocks of the current ${page.title} page replace what is on the canvas. You can undo this, and nothing changes on the site until you publish.`}
        confirmLabel="Use current page"
        icon="copy"
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          update(() => cmsTemplate(page.slug));
          setSelectedId(null);
        }}
      />
      <ConfirmDialog
        open={confirm === 'unpublish'}
        tone="danger"
        title="Unpublish this page?"
        description={page.isSystem ? `${page.path} will show the standard page again. Your draft is kept.` : `${page.path} will no longer be on the site. Your draft is kept.`}
        confirmLabel="Unpublish"
        onClose={() => setConfirm(null)}
        onConfirm={unpublish}
      />
    </section>
  );
}

// One block on the canvas, with its outline, name tag and toolbar.
function CanvasBlock(props: {
  block: CmsBlock;
  slug: string;
  index: number;
  count: number;
  selected: boolean;
  dimmed: boolean;
  dropBefore: boolean;
  dropAfter: boolean;
  onSelect: () => void;
  onMove: (to: number) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onDragStart: (event: DragEvent<HTMLDivElement>) => void;
  onDragOver: (event: DragEvent<HTMLDivElement>) => void;
  onDrop: (event: DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
}) {
  const { block, index, count, selected } = props;
  const name = CMS_BLOCK_LABELS[block.type];
  const tool = (label: string, icon: IconName, action: () => void, disabled = false): ReactNode => (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        action();
      }}
      className="inline-flex h-7 w-7 items-center justify-center text-white hover:bg-white/20 disabled:opacity-40"
    >
      <Icon name={icon} className="h-4 w-4" />
    </button>
  );
  return (
    <div
      id={`cms-block-${block.id}`}
      data-testid="cms-canvas-block"
      data-type={block.type}
      draggable
      onDragStart={props.onDragStart}
      onDragOver={props.onDragOver}
      onDrop={props.onDrop}
      onDragEnd={props.onDragEnd}
      onClick={(event) => {
        event.stopPropagation();
        props.onSelect();
      }}
      className={`group relative cursor-pointer outline-offset-[-2px] ${selected ? 'outline-2 outline-sky-500 outline' : 'hover:outline-2 hover:outline-dashed hover:outline-sky-400'} ${props.dimmed ? 'opacity-40' : ''} [&_img]:[-webkit-user-drag:none]`}
    >
      {props.dropBefore && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-0.5 z-30 h-1 rounded bg-sky-500" />}
      <div className={`absolute left-0 top-0 z-30 items-center gap-1 rounded-br-md bg-sky-500 px-2 py-0.5 text-[11px] font-semibold text-white ${selected ? 'flex' : 'hidden group-hover:flex'}`}>
        <Icon name="dragIndicator" className="h-3.5 w-3.5" />
        {name}
        {block.style.hideOn !== 'none' && <span className="ml-1 rounded bg-white/25 px-1">{block.style.hideOn === 'mobile' ? 'Not on phones' : 'Phones only'}</span>}
      </div>
      <div role="toolbar" aria-label={`${name} ${index + 1} actions`} className={`absolute right-0 top-0 z-30 items-center overflow-hidden rounded-bl-md bg-sky-500 ${selected ? 'flex' : 'hidden group-hover:flex'}`}>
        {tool('Move up', 'arrowUp', () => props.onMove(index - 1), index === 0)}
        {tool('Move down', 'arrowDown', () => props.onMove(index + 1), index === count - 1)}
        {tool('Duplicate', 'copy', props.onDuplicate)}
        {tool('Delete', 'trash', props.onRemove)}
      </div>
      <CmsBlockView block={block} slug={props.slug} editing />
      {block.type === 'footer' && block.props.mobileContact && <p className="m-0 bg-slate-50 py-1 text-center text-[11px] text-slate-400">Call and WhatsApp buttons show at the bottom on phones.</p>}
      {block.type === 'spacer' && <div aria-hidden="true" className="pointer-events-none absolute inset-0 border border-dashed border-slate-200" />}
      {props.dropAfter && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -bottom-0.5 z-30 h-1 rounded bg-sky-500" />}
    </div>
  );
}

function PageSettings({ meta, page, onChange, onTemplate }: { meta: Meta; page: CmsPageDetail; onChange: (meta: Meta) => void; onTemplate: () => void }) {
  const field = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500 disabled:bg-slate-50 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';
  const label = 'text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400';
  return (
    <div className="flex flex-col gap-4 p-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="cms-page-title" className={label}>
          Page title
        </label>
        <input id="cms-page-title" value={meta.title} maxLength={120} onChange={(event) => onChange({ ...meta, title: event.target.value })} className={field} />
        <p className="m-0 text-[11px] text-slate-400">Shown in the browser tab and in search results.</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="cms-page-slug" className={label}>
          Page address
        </label>
        <div className="flex items-center gap-1 text-sm">
          <span className="shrink-0 text-slate-400">{page.isSystem ? '' : '/pages/'}</span>
          <input id="cms-page-slug" value={page.isSystem ? page.path : meta.slug} disabled={page.isSystem} onChange={(event) => onChange({ ...meta, slug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} className={field} />
        </div>
        {page.isSystem && <p className="m-0 text-[11px] text-slate-400">The address of a standard page cannot change.</p>}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="cms-page-description" className={label}>
          Description for search engines
        </label>
        <textarea id="cms-page-description" rows={4} value={meta.metaDescription} maxLength={300} onChange={(event) => onChange({ ...meta, metaDescription: event.target.value })} className={`${field} resize-y`} />
        <p className="m-0 text-[11px] text-slate-400">{meta.metaDescription.length}/300</p>
      </div>
      {page.isSystem && (
        <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
          <p className="m-0 text-sm font-semibold">Start from the current page</p>
          <p className="m-0 mt-1 text-xs text-slate-500">Puts the blocks of today’s {page.path} page on the canvas, so you can change them instead of starting empty.</p>
          <Button variant="soft" size="sm" className="mt-2" onClick={onTemplate}>
            <Icon name="copy" className="h-4 w-4" />
            Use current page
          </Button>
        </div>
      )}
      <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400">
        <p className="m-0">
          Address on the site:{' '}
          <Link href={page.path} target="_blank" className="font-semibold text-brand-700">
            {page.isSystem ? page.path : `/pages/${meta.slug}`}
          </Link>
        </p>
        <p className="m-0 mt-1">{page.status === 'DRAFT' ? (page.isSystem ? 'Not published: visitors see the standard page.' : 'Not published: visitors cannot open it yet.') : page.publishedAt ? `Last published ${new Date(page.publishedAt).toLocaleString('en-IN')}.` : ''}</p>
      </div>
    </div>
  );
}
