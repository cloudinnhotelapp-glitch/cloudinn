// Video Tutorials (owner request 2026-12-05). Business users (Admin, Manager, Receptionist with "tutorials.view") list and
// play published tutorials only; the Super Admin manages the library: details, thumbnail, one video per spoken language
// (English, Malayalam: an uploaded MP4/WebM file or an https link), WebVTT subtitles, order, and publishing. A tutorial can
// be published once it has at least one language version. Files live in the private file storage under random keys and
// are streamed by the API (with byte ranges, so playback starts without downloading the whole video); they are never in
// PostgreSQL. Every change is audited.
import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import type { Readable } from 'node:stream';
import {
  TUTORIAL_THUMBNAIL_MAX_BYTES,
  type TutorialLanguage,
  type VideoTutorialCategory,
  type VideoTutorialLanguageVersion,
  type VideoTutorialSummary,
} from '@hms/shared';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { FILE_STORAGE, type ByteRange, type FileStorage } from '../file-storage/file-storage.js';
import { DISPLAY_WEBP, toWebp } from '../common/files/webp.js';
import { displayFileName, verifyUploadedFile, type UploadedFileInput } from '../guests/documents/file-checks.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SuperAdminActor } from '../super-admin/super-admin-audit.js';
import { parseRange, subtitlesToWebVtt, verifyVideoFile, type DiskUploadedFile } from './tutorial-files.js';
import type { AdminListTutorialsQueryDto, ListTutorialsQueryDto, SaveLanguageDto, SaveTutorialDto } from './video-tutorials.dto.js';

// Who is looking: business users see published tutorials only, through their own addresses.
// "landing": the feature videos the Super Admin chose for the public reseller landing page (owner request 2026-12-10);
// published tutorials only, like business users, played from the public feature-video routes.
export type TutorialAudience = 'business' | 'super-admin' | 'landing';

// A tutorial row with its category and language versions.
const WITH_DETAILS = {
  category: { select: { id: true, name: true, nameMl: true, slug: true } },
  languages: { orderBy: { languageCode: 'asc' } },
} as const satisfies Prisma.VideoTutorialInclude;
type TutorialRow = Prisma.VideoTutorialGetPayload<{ include: typeof WITH_DETAILS }>;
type LanguageRow = TutorialRow['languages'][number];

// A stored file ready to stream.
export interface TutorialStream {
  contentType: string;
  size: number;
  range: ByteRange | null;
  stream: Readable;
}

// Message for an image that is not a JPG or PNG.
const IMAGES_ONLY = 'Thumbnails must be JPG or PNG images.';

@Injectable()
export class VideoTutorialsService {
  private readonly logger = new Logger(VideoTutorialsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  // ---- Reading ----

  // The active categories with the number of tutorials each holds (published ones for business users).
  async categories(audience: TutorialAudience): Promise<VideoTutorialCategory[]> {
    const rows = await this.prisma.videoTutorialCategory.findMany({
      where: { isActive: true },
      orderBy: { displayOrder: 'asc' },
      include: { _count: { select: { tutorials: { where: visibleTo(audience) } } } },
    });
    return rows.map((row) => ({ id: row.id, name: row.name, nameMl: row.nameMl, slug: row.slug, displayOrder: row.displayOrder, tutorialCount: row._count.tutorials }));
  }

  // The tutorials matching the filters, in category order and then the Super Admin's order.
  async list(audience: TutorialAudience, query: ListTutorialsQueryDto & Partial<Pick<AdminListTutorialsQueryDto, 'status'>>): Promise<VideoTutorialSummary[]> {
    const search = query.search ?? undefined;
    const where: Prisma.VideoTutorialWhereInput = {
      ...visibleTo(audience),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.language ? { languages: { some: { languageCode: query.language } } } : {}),
      ...(audience === 'super-admin' && query.status ? { isPublished: query.status === 'published' } : {}),
      ...(search
        ? {
            OR: (['title', 'titleMl', 'description', 'descriptionMl'] as const).map((field) => ({ [field]: { contains: search, mode: 'insensitive' as const } })),
          }
        : {}),
    };
    const rows = await this.prisma.videoTutorial.findMany({
      where,
      include: WITH_DETAILS,
      orderBy: [{ category: { displayOrder: 'asc' } }, { displayOrder: 'asc' }, { title: 'asc' }, { id: 'asc' }],
    });
    return rows.map((row) => toSummary(row, audience));
  }

  // One tutorial (published only, for business users).
  async get(audience: TutorialAudience, id: string): Promise<VideoTutorialSummary> {
    return toSummary(await this.findOrThrow(audience, id), audience);
  }

  // The thumbnail image.
  async thumbnail(audience: TutorialAudience, id: string): Promise<TutorialStream> {
    const tutorial = await this.findOrThrow(audience, id);
    if (!tutorial.thumbnailStorageKey) throw new NotFoundException('This tutorial has no thumbnail.');
    return this.openWhole(tutorial.thumbnailStorageKey, tutorial.thumbnailContentType ?? 'application/octet-stream');
  }

  // The uploaded video of one language, or one byte range of it.
  async video(audience: TutorialAudience, id: string, language: TutorialLanguage, rangeHeader: string | undefined): Promise<TutorialStream | 'unsatisfiable'> {
    const version = await this.versionOrThrow(audience, id, language);
    if (!version.videoStorageKey) throw new NotFoundException('This video is played from its own link.');
    return this.openRanged(version.videoStorageKey, version.videoContentType ?? 'video/mp4', rangeHeader);
  }

  // The WebVTT subtitles of one language.
  async subtitles(audience: TutorialAudience, id: string, language: TutorialLanguage): Promise<TutorialStream> {
    const version = await this.versionOrThrow(audience, id, language);
    if (!version.subtitleStorageKey) throw new NotFoundException('This video has no subtitles.');
    return this.openWhole(version.subtitleStorageKey, 'text/vtt; charset=utf-8');
  }

  // ---- Super Admin changes ----

  // Adds an unpublished tutorial.
  async create(dto: SaveTutorialDto, actor: SuperAdminActor): Promise<VideoTutorialSummary> {
    await this.assertCategory(dto.categoryId);
    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.videoTutorial.create({ data: detailsData(dto), include: WITH_DETAILS });
      await this.audit.record({ ...actor, action: 'video_tutorial.created', entityType: 'VideoTutorial', entityId: row.id, metadata: { title: row.title } }, tx);
      return row;
    });
    return toSummary(created, 'super-admin');
  }

  // Changes the details.
  async update(id: string, dto: SaveTutorialDto, actor: SuperAdminActor): Promise<VideoTutorialSummary> {
    const existing = await this.findOrThrow('super-admin', id);
    await this.assertCategory(dto.categoryId);
    const data = detailsData(dto);
    const changed = (Object.keys(data) as (keyof typeof data)[]).filter((key) => data[key] !== undefined && data[key] !== existing[key]);
    if (changed.length === 0) return toSummary(existing, 'super-admin');
    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.videoTutorial.update({ where: { id }, data, include: WITH_DETAILS });
      await this.audit.record({ ...actor, action: 'video_tutorial.updated', entityType: 'VideoTutorial', entityId: id, metadata: { changedFields: changed } }, tx);
      return updated;
    });
    return toSummary(row, 'super-admin');
  }

  // Deletes a tutorial: hidden everywhere at once, its files removed; the record stays for the audit trail.
  async remove(id: string, actor: SuperAdminActor): Promise<void> {
    const existing = await this.findOrThrow('super-admin', id);
    await this.prisma.$transaction(async (tx) => {
      await tx.videoTutorial.update({ where: { id }, data: { deletedAt: new Date(), isPublished: false } });
      await this.audit.record({ ...actor, action: 'video_tutorial.deleted', entityType: 'VideoTutorial', entityId: id, metadata: { title: existing.title } }, tx);
    });
    await this.discard([existing.thumbnailStorageKey, ...existing.languages.flatMap((version) => [version.videoStorageKey, version.subtitleStorageKey])]);
  }

  // Publishes or unpublishes; publishing needs at least one language version.
  async setPublished(id: string, published: boolean, actor: SuperAdminActor): Promise<VideoTutorialSummary> {
    const existing = await this.findOrThrow('super-admin', id);
    if (existing.isPublished === published) return toSummary(existing, 'super-admin');
    if (published && existing.languages.length === 0) throw new ConflictException('Add an English or Malayalam video before publishing.');
    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.videoTutorial.update({ where: { id }, data: { isPublished: published, publishedAt: published ? new Date() : existing.publishedAt }, include: WITH_DETAILS });
      await this.audit.record({ ...actor, action: published ? 'video_tutorial.published' : 'video_tutorial.unpublished', entityType: 'VideoTutorial', entityId: id }, tx);
      return updated;
    });
    return toSummary(row, 'super-admin');
  }

  // Stores a new thumbnail (JPG or PNG) and removes the old one.
  async setThumbnail(id: string, file: UploadedFileInput | undefined, actor: SuperAdminActor): Promise<VideoTutorialSummary> {
    const existing = await this.findOrThrow('super-admin', id);
    verifyUploadedFile(file, { allowed: ['image/jpeg', 'image/png'], maxBytes: TUTORIAL_THUMBNAIL_MAX_BYTES, unsupported: IMAGES_ONLY });
    // Stored as compressed WebP (owner request 2026-12-08).
    const content = await toWebp(file!.buffer, DISPLAY_WEBP);
    const contentType = 'image/webp';
    const key = `video-tutorials/thumbnails/${randomUUID()}`;
    await this.storage.put(key, content);
    const row = await this.saveOrDiscard([key], () =>
      this.prisma.$transaction(async (tx) => {
        const updated = await tx.videoTutorial.update({ where: { id }, data: { thumbnailStorageKey: key, thumbnailContentType: contentType }, include: WITH_DETAILS });
        await this.audit.record({ ...actor, action: 'video_tutorial.thumbnail_set', entityType: 'VideoTutorial', entityId: id, metadata: { contentType, sizeBytes: content.length, sha256: sha256(content) } }, tx);
        return updated;
      }),
    );
    await this.discard([existing.thumbnailStorageKey]);
    return toSummary(row, 'super-admin');
  }

  // Removes the thumbnail.
  async removeThumbnail(id: string, actor: SuperAdminActor): Promise<VideoTutorialSummary> {
    const existing = await this.findOrThrow('super-admin', id);
    if (!existing.thumbnailStorageKey) return toSummary(existing, 'super-admin');
    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.videoTutorial.update({ where: { id }, data: { thumbnailStorageKey: null, thumbnailContentType: null }, include: WITH_DETAILS });
      await this.audit.record({ ...actor, action: 'video_tutorial.thumbnail_removed', entityType: 'VideoTutorial', entityId: id }, tx);
      return updated;
    });
    await this.discard([existing.thumbnailStorageKey]);
    return toSummary(row, 'super-admin');
  }

  // Adds or replaces one language version: an uploaded video, or an https link, and/or its duration. Without a new video,
  // an existing version keeps its video and only the duration changes.
  async saveLanguage(id: string, language: TutorialLanguage, dto: SaveLanguageDto, file: DiskUploadedFile | undefined, actor: SuperAdminActor): Promise<VideoTutorialSummary> {
    try {
      const existing = await this.findOrThrow('super-admin', id);
      const current = existing.languages.find((version) => version.languageCode === language);
      let data: Prisma.VideoTutorialLanguageUncheckedUpdateInput;
      let newKey: string | null = null;
      if (file) {
        const contentType = await verifyVideoFile(file);
        newKey = `video-tutorials/videos/${randomUUID()}`;
        await this.storage.putFile(newKey, file.path);
        data = { videoStorageKey: newKey, videoContentType: contentType, videoSizeBytes: BigInt(file.size), videoFileName: displayFileName(file.originalname), videoUrl: null };
      } else if (dto.videoUrl) {
        if (!/\.(mp4|m4v|webm)$/i.test(new URL(dto.videoUrl).pathname)) {
          throw new BadRequestException(['The link must point to an MP4 or WebM video file (ending in .mp4 or .webm).']);
        }
        data = { videoStorageKey: null, videoContentType: null, videoSizeBytes: null, videoFileName: null, videoUrl: dto.videoUrl };
      } else if (current) {
        data = {};
      } else {
        throw new BadRequestException(['Upload a video file or enter a link to one.']);
      }
      if (dto.durationSeconds !== undefined) data.durationSeconds = dto.durationSeconds;
      const row = await this.saveOrDiscard(newKey ? [newKey] : [], () =>
        this.prisma.$transaction(async (tx) => {
          if (current) await tx.videoTutorialLanguage.update({ where: { id: current.id }, data });
          else await tx.videoTutorialLanguage.create({ data: { ...(data as Prisma.VideoTutorialLanguageUncheckedCreateInput), tutorialId: id, languageCode: language } });
          await tx.videoTutorial.update({ where: { id }, data: { updatedAt: new Date() } });
          await this.audit.record(
            {
              ...actor,
              action: 'video_tutorial.language_saved',
              entityType: 'VideoTutorial',
              entityId: id,
              metadata: { language, source: file ? 'UPLOAD' : dto.videoUrl ? 'URL' : 'UNCHANGED', sizeBytes: file?.size ?? null, durationSeconds: dto.durationSeconds ?? null },
            },
            tx,
          );
          return tx.videoTutorial.findUniqueOrThrow({ where: { id }, include: WITH_DETAILS });
        }),
      );
      if (current && (file || dto.videoUrl)) await this.discard([current.videoStorageKey]);
      return toSummary(row, 'super-admin');
    } finally {
      if (file?.path) await rm(file.path, { force: true });
    }
  }

  // Removes one language version with its files; a published tutorial keeps at least one.
  async removeLanguage(id: string, language: TutorialLanguage, actor: SuperAdminActor): Promise<VideoTutorialSummary> {
    const existing = await this.findOrThrow('super-admin', id);
    const current = existing.languages.find((version) => version.languageCode === language);
    if (!current) throw new NotFoundException('This tutorial has no video in that language.');
    if (existing.isPublished && existing.languages.length === 1) throw new ConflictException('A published tutorial needs at least one video. Unpublish it first, or add the other language.');
    const row = await this.prisma.$transaction(async (tx) => {
      await tx.videoTutorialLanguage.delete({ where: { id: current.id } });
      const updated = await tx.videoTutorial.update({ where: { id }, data: { updatedAt: new Date() }, include: WITH_DETAILS });
      await this.audit.record({ ...actor, action: 'video_tutorial.language_removed', entityType: 'VideoTutorial', entityId: id, metadata: { language } }, tx);
      return updated;
    });
    await this.discard([current.videoStorageKey, current.subtitleStorageKey]);
    return toSummary(row, 'super-admin');
  }

  // Stores subtitles (WebVTT, or SubRip converted to WebVTT) for one language version.
  async setSubtitles(id: string, language: TutorialLanguage, file: UploadedFileInput | undefined, actor: SuperAdminActor): Promise<VideoTutorialSummary> {
    const existing = await this.findOrThrow('super-admin', id);
    const current = existing.languages.find((version) => version.languageCode === language);
    if (!current) throw new ConflictException('Add the video for this language before its subtitles.');
    const text = subtitlesToWebVtt(file);
    const key = `video-tutorials/subtitles/${randomUUID()}`;
    await this.storage.put(key, Buffer.from(text, 'utf8'));
    const row = await this.saveOrDiscard([key], () =>
      this.prisma.$transaction(async (tx) => {
        await tx.videoTutorialLanguage.update({ where: { id: current.id }, data: { subtitleStorageKey: key, subtitleFileName: displayFileName(file!.originalname) } });
        const updated = await tx.videoTutorial.update({ where: { id }, data: { updatedAt: new Date() }, include: WITH_DETAILS });
        await this.audit.record({ ...actor, action: 'video_tutorial.subtitles_set', entityType: 'VideoTutorial', entityId: id, metadata: { language } }, tx);
        return updated;
      }),
    );
    await this.discard([current.subtitleStorageKey]);
    return toSummary(row, 'super-admin');
  }

  // Removes the subtitles of one language version.
  async removeSubtitles(id: string, language: TutorialLanguage, actor: SuperAdminActor): Promise<VideoTutorialSummary> {
    const existing = await this.findOrThrow('super-admin', id);
    const current = existing.languages.find((version) => version.languageCode === language);
    if (!current?.subtitleStorageKey) return toSummary(existing, 'super-admin');
    const row = await this.prisma.$transaction(async (tx) => {
      await tx.videoTutorialLanguage.update({ where: { id: current.id }, data: { subtitleStorageKey: null, subtitleFileName: null } });
      const updated = await tx.videoTutorial.update({ where: { id }, data: { updatedAt: new Date() }, include: WITH_DETAILS });
      await this.audit.record({ ...actor, action: 'video_tutorial.subtitles_removed', entityType: 'VideoTutorial', entityId: id, metadata: { language } }, tx);
      return updated;
    });
    await this.discard([current.subtitleStorageKey]);
    return toSummary(row, 'super-admin');
  }

  // ---- Helpers ----

  // A tutorial the audience may see, or a 404 (unpublished and deleted tutorials do not exist for business users).
  private async findOrThrow(audience: TutorialAudience, id: string): Promise<TutorialRow> {
    const row = await this.prisma.videoTutorial.findFirst({ where: { id, ...visibleTo(audience) }, include: WITH_DETAILS });
    if (!row) throw new NotFoundException('Tutorial not found.');
    return row;
  }

  // One language version of a tutorial the audience may see, or a 404.
  private async versionOrThrow(audience: TutorialAudience, id: string, language: TutorialLanguage): Promise<LanguageRow> {
    const tutorial = await this.findOrThrow(audience, id);
    const version = tutorial.languages.find((entry) => entry.languageCode === language);
    if (!version) throw new NotFoundException('This tutorial has no video in that language.');
    return version;
  }

  // Refuses a category that does not exist or is switched off.
  private async assertCategory(categoryId: string): Promise<void> {
    const category = await this.prisma.videoTutorialCategory.findFirst({ where: { id: categoryId, isActive: true }, select: { id: true } });
    if (!category) throw new BadRequestException(['Choose a category.']);
  }

  // Opens a whole stored file.
  private async openWhole(key: string, contentType: string): Promise<TutorialStream> {
    const opened = await this.openRanged(key, contentType, undefined);
    if (opened === 'unsatisfiable') throw new NotFoundException('This file is no longer available.');
    return opened;
  }

  // Opens a stored file, or the byte range the Range header asks for.
  private async openRanged(key: string, contentType: string, rangeHeader: string | undefined): Promise<TutorialStream | 'unsatisfiable'> {
    const size = await this.storage.size(key);
    if (size === null) throw new NotFoundException('This file is no longer available.');
    const range = parseRange(rangeHeader, size);
    if (range === 'unsatisfiable') return 'unsatisfiable';
    const stream = await this.storage.openRead(key, range ?? undefined);
    if (!stream) throw new NotFoundException('This file is no longer available.');
    return { contentType, size, range, stream };
  }

  // Runs the save; when it fails, removes the files stored for it.
  private async saveOrDiscard<T>(keys: string[], save: () => Promise<T>): Promise<T> {
    try {
      return await save();
    } catch (error) {
      await this.discard(keys);
      throw error;
    }
  }

  // Removes stored files that are no longer used (failures are only logged).
  private async discard(keys: (string | null | undefined)[]): Promise<void> {
    for (const key of keys) {
      if (!key) continue;
      await this.storage.delete(key).catch(() => this.logger.warn('Could not remove a tutorial file that is no longer used.'));
    }
  }
}

// What each audience may see: business users published tutorials of active categories only.
function visibleTo(audience: TutorialAudience): Prisma.VideoTutorialWhereInput {
  return audience === 'super-admin' ? { deletedAt: null } : { deletedAt: null, isPublished: true, category: { isActive: true } };
}

// The stored detail fields from a request.
function detailsData(dto: SaveTutorialDto) {
  return {
    title: dto.title,
    titleMl: dto.titleMl ?? null,
    description: dto.description ?? null,
    descriptionMl: dto.descriptionMl ?? null,
    categoryId: dto.categoryId,
    ...(dto.displayOrder !== undefined ? { displayOrder: dto.displayOrder } : {}),
  };
}

// The SHA-256 of a file, for the audit trail.
function sha256(content: Buffer): string {
  return createHash('sha256').update(content).digest('hex');
}

// The API base for an audience's file addresses.
function basePath(audience: TutorialAudience, id: string): string {
  return `/api/v1/${audience === 'business' ? 'video-tutorials' : audience === 'landing' ? 'public/feature-videos' : 'super-admin/video-tutorials'}/${id}`;
}

// Converts a row into the API shape; storage keys are never returned.
function toSummary(row: TutorialRow, audience: TutorialAudience): VideoTutorialSummary {
  const base = basePath(audience, row.id);
  return {
    id: row.id,
    title: row.title,
    titleMl: row.titleMl,
    description: row.description,
    descriptionMl: row.descriptionMl,
    category: row.category,
    thumbnailUrl: row.thumbnailStorageKey ? `${base}/thumbnail?v=${encodeURIComponent(row.thumbnailStorageKey.slice(-12))}` : null,
    displayOrder: row.displayOrder,
    isPublished: row.isPublished,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    languages: row.languages.map((version) => toVersion(version, base, audience)),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// Converts one language version; the file names and sizes are for the Super Admin only.
function toVersion(version: LanguageRow, base: string, audience: TutorialAudience): VideoTutorialLanguageVersion {
  const language = version.languageCode as TutorialLanguage;
  const stamp = (key: string) => `?v=${encodeURIComponent(key.slice(-12))}`;
  return {
    id: version.id,
    language,
    source: version.videoStorageKey ? 'UPLOAD' : 'URL',
    videoUrl: version.videoStorageKey ? `${base}/languages/${language}/video${stamp(version.videoStorageKey)}` : (version.videoUrl ?? ''),
    subtitleUrl: version.subtitleStorageKey ? `${base}/languages/${language}/subtitles${stamp(version.subtitleStorageKey)}` : null,
    durationSeconds: version.durationSeconds,
    ...(audience === 'super-admin'
      ? { videoSizeBytes: version.videoSizeBytes === null ? null : Number(version.videoSizeBytes), videoFileName: version.videoFileName, subtitleFileName: version.subtitleFileName }
      : {}),
  };
}
