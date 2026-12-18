// Reviews, Photos & Videos, and Google Posts of the mapped Google location (owner request 2026-12-11). Google is the
// source of truth: CloudMyHotel keeps a copy for listing, filtering, and paging, refreshed by synchronization. Replies,
// uploads, and posts are sent only when an Admin confirms them; nothing is ever posted automatically. Every reply change
// is kept in CloudMyHotel's reply history, and posts stay in CloudMyHotel's post history after deletion.
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  GOOGLE_PHOTO_MAX_BYTES,
  GOOGLE_PHOTO_MIN_BYTES,
  GOOGLE_PHOTO_MIN_SIDE,
  GOOGLE_REVIEW_REPLY_MAX_BYTES,
  utf8Bytes,
  type GoogleMediaRow,
  type GooglePhotoCategory,
  type GooglePostAction,
  type GooglePostRow,
  type GooglePostType,
  type GoogleReviewFilter,
  type GoogleReviewHistoryRow,
  type GoogleReviewList,
  type GoogleReviewRow,
  type SaveGooglePostBody,
} from '@hms/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import type { AuditActor } from '../common/tenancy/property-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { asHttp, GoogleBusinessCore, type MappingRow } from './google-business-core.service.js';
import { imageSize, postFromGoogle, postToGoogle, starRating, type GLocalPost, type GMedia, type GReview } from './google-mappers.js';

const REVIEW_PAGES_PER_SYNC = 20; // 50 per page: up to 1,000 reviews per synchronization
const MEDIA_PAGES_PER_SYNC = 5;
const POST_PAGES_PER_SYNC = 5;

function reviewRow(r: { id: string; reviewerName: string | null; reviewerIsAnonymous: boolean; rating: number | null; comment: string | null; createTime: Date; updateTime: Date | null; replyComment: string | null; replyUpdateTime: Date | null; replyState: string | null }): GoogleReviewRow {
  return {
    id: r.id,
    reviewerName: r.reviewerName,
    reviewerIsAnonymous: r.reviewerIsAnonymous,
    rating: r.rating,
    comment: r.comment,
    createTime: r.createTime.toISOString(),
    updateTime: r.updateTime?.toISOString() ?? null,
    reply: r.replyComment ? { comment: r.replyComment, updateTime: r.replyUpdateTime?.toISOString() ?? null, state: r.replyState } : null,
  };
}

type PostRecord = Awaited<ReturnType<PrismaService['googleBusinessPost']['findFirstOrThrow']>>;

function postRow(p: PostRecord): GooglePostRow {
  const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
  return {
    id: p.id,
    googlePostName: p.googlePostName,
    topicType: (p.topicType === 'OFFER' || p.topicType === 'EVENT' ? p.topicType : 'STANDARD') as GooglePostType,
    title: p.title,
    summary: p.summary,
    startDate: day(p.startDate),
    endDate: day(p.endDate),
    startTime: p.startTime,
    endTime: p.endTime,
    actionType: p.actionType as GooglePostAction | null,
    actionUrl: p.actionUrl,
    imageUrl: p.imageUrl,
    couponCode: p.couponCode,
    redeemOnlineUrl: p.redeemOnlineUrl,
    termsConditions: p.termsConditions,
    state: p.deletedAt ? 'DELETED' : p.state,
    searchUrl: p.searchUrl,
    createTime: p.createTime?.toISOString() ?? null,
    createdByName: p.createdByName,
  };
}

@Injectable()
export class GoogleContentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly core: GoogleBusinessCore,
    private readonly audit: AuditLogService,
  ) {}

  // ───────────── Reviews ─────────────

  /** Copies the location's reviews from Google (newest first) and the average rating / total Google reports. */
  async syncReviews(token: string, mapping: MappingRow): Promise<number> {
    let pageToken: string | undefined;
    let count = 0;
    let summary: { averageRating?: number; totalReviewCount?: number } = {};
    const now = new Date();
    for (let page = 0; page < REVIEW_PAGES_PER_SYNC; page += 1) {
      const body = await this.core.client.call<{ reviews?: GReview[]; averageRating?: number; totalReviewCount?: number; nextPageToken?: string }>(token, 'GET', 'v4', `/v4/${mapping.googleAccountName}/${mapping.googleLocationName}/reviews`, {
        query: { pageSize: 50, pageToken, orderBy: 'updateTime desc' },
      });
      if (page === 0) summary = { averageRating: body.averageRating, totalReviewCount: body.totalReviewCount };
      for (const r of body.reviews ?? []) {
        if (!r.name || !r.createTime) continue;
        const data = {
          reviewerName: r.reviewer?.displayName?.slice(0, 200) ?? null,
          reviewerIsAnonymous: r.reviewer?.isAnonymous ?? false,
          rating: starRating(r.starRating),
          comment: r.comment ?? null,
          createTime: new Date(r.createTime),
          updateTime: r.updateTime ? new Date(r.updateTime) : null,
          replyComment: r.reviewReply?.comment ?? null,
          replyUpdateTime: r.reviewReply?.updateTime ? new Date(r.reviewReply.updateTime) : null,
          replyState: r.reviewReply?.reviewReplyState ?? null,
          lastSyncedAt: now,
        };
        await this.prisma.googleBusinessReview.upsert({ where: { googleReviewName: r.name }, create: { businessId: mapping.businessId, googleLocationId: mapping.id, googleReviewName: r.name, ...data }, update: data });
        count += 1;
      }
      pageToken = body.nextPageToken;
      if (!pageToken) break;
    }
    await this.prisma.googleBusinessLocation.update({
      where: { id: mapping.id },
      data: { averageRating: summary.averageRating ?? null, totalReviewCount: summary.totalReviewCount ?? null, reviewsSyncedAt: now },
    });
    return count;
  }

  async reviews(auth: BusinessAuthContext, query: { filter?: GoogleReviewFilter; search?: string; page?: number; pageSize?: number }): Promise<GoogleReviewList> {
    const mapping = await this.core.mappingFor(auth.businessId, auth.activeLocationId);
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(50, Math.max(5, query.pageSize ?? 10));
    const where: Prisma.GoogleBusinessReviewWhereInput = { businessId: auth.businessId, googleLocationId: mapping.id };
    const f = query.filter ?? 'ALL';
    if (['1', '2', '3', '4', '5'].includes(f)) where.rating = Number(f);
    if (f === 'REPLIED') where.replyComment = { not: null };
    if (f === 'NOT_REPLIED') where.replyComment = null;
    const search = query.search?.trim();
    if (search) where.OR = [{ comment: { contains: search, mode: 'insensitive' } }, { reviewerName: { contains: search, mode: 'insensitive' } }, { replyComment: { contains: search, mode: 'insensitive' } }];
    const [items, total] = await Promise.all([
      this.prisma.googleBusinessReview.findMany({ where, orderBy: [{ createTime: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.googleBusinessReview.count({ where }),
    ]);
    return {
      items: items.map(reviewRow),
      page,
      pageSize,
      total,
      averageRating: mapping.averageRating === null ? null : Number(mapping.averageRating),
      totalReviewCount: mapping.totalReviewCount,
      syncedAt: mapping.reviewsSyncedAt?.toISOString() ?? null,
    };
  }

  async refreshReviews(auth: BusinessAuthContext): Promise<GoogleReviewList> {
    const mapping = await this.core.mappingFor(auth.businessId, auth.activeLocationId);
    await this.core
      .logged({ businessId: auth.businessId, googleLocationId: mapping.id, operation: 'reviews', trigger: 'manual' }, () => this.core.withGoogle(auth.businessId, ({ token }) => this.syncReviews(token, mapping)))
      .catch(asHttp);
    return this.reviews(auth, {});
  }

  private async ownReview(auth: BusinessAuthContext, reviewId: string) {
    const mapping = await this.core.mappingFor(auth.businessId, auth.activeLocationId);
    const review = await this.prisma.googleBusinessReview.findFirst({ where: { id: reviewId, businessId: auth.businessId, googleLocationId: mapping.id } });
    if (!review) throw new NotFoundException('Review not found.');
    return { mapping, review };
  }

  /** Posts or changes the owner reply (Google's reviews.updateReply). */
  async reply(auth: BusinessAuthContext, reviewId: string, comment: string, actor: AuditActor): Promise<GoogleReviewRow> {
    if (utf8Bytes(comment) > GOOGLE_REVIEW_REPLY_MAX_BYTES) throw new BadRequestException(`Google allows replies of up to ${GOOGLE_REVIEW_REPLY_MAX_BYTES} bytes; shorten the reply.`);
    const { mapping, review } = await this.ownReview(auth, reviewId);
    const result = await this.core
      .withGoogle(auth.businessId, ({ token }) => this.core.client.call<{ comment?: string; updateTime?: string; reviewReplyState?: string }>(token, 'PUT', 'v4', `/v4/${review.googleReviewName}/reply`, { body: { comment } }))
      .catch(asHttp);
    const user = await this.prisma.businessUser.findUnique({ where: { id: auth.userId }, select: { name: true } });
    const action = review.replyComment ? 'REPLY_UPDATED' : 'REPLIED';
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.googleBusinessReview.update({
        where: { id: review.id },
        data: { replyComment: result.comment ?? comment, replyUpdateTime: result.updateTime ? new Date(result.updateTime) : new Date(), replyState: result.reviewReplyState ?? null },
      });
      await tx.googleBusinessReviewReplyHistory.create({ data: { businessId: auth.businessId, reviewId: review.id, googleReviewName: review.googleReviewName, action, comment, userId: auth.userId, userName: user?.name ?? null } });
      await this.audit.record({ ...actor, action: action === 'REPLIED' ? 'google_business.review_replied' : 'google_business.review_reply_updated', businessId: auth.businessId, locationId: mapping.locationId, entityType: 'GoogleBusinessReview', entityId: review.id, metadata: { rating: review.rating } }, tx);
      return row;
    });
    return reviewRow(updated);
  }

  async deleteReply(auth: BusinessAuthContext, reviewId: string, actor: AuditActor): Promise<GoogleReviewRow> {
    const { mapping, review } = await this.ownReview(auth, reviewId);
    if (!review.replyComment) throw new BadRequestException('This review has no owner reply.');
    await this.core.withGoogle(auth.businessId, ({ token }) => this.core.client.call(token, 'DELETE', 'v4', `/v4/${review.googleReviewName}/reply`)).catch(asHttp);
    const user = await this.prisma.businessUser.findUnique({ where: { id: auth.userId }, select: { name: true } });
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.googleBusinessReview.update({ where: { id: review.id }, data: { replyComment: null, replyUpdateTime: null, replyState: null } });
      await tx.googleBusinessReviewReplyHistory.create({ data: { businessId: auth.businessId, reviewId: review.id, googleReviewName: review.googleReviewName, action: 'REPLY_DELETED', comment: review.replyComment, userId: auth.userId, userName: user?.name ?? null } });
      await this.audit.record({ ...actor, action: 'google_business.review_reply_deleted', businessId: auth.businessId, locationId: mapping.locationId, entityType: 'GoogleBusinessReview', entityId: review.id, metadata: {} }, tx);
      return row;
    });
    return reviewRow(updated);
  }

  async replyHistory(auth: BusinessAuthContext, reviewId: string): Promise<GoogleReviewHistoryRow[]> {
    const { review } = await this.ownReview(auth, reviewId);
    const rows = await this.prisma.googleBusinessReviewReplyHistory.findMany({ where: { businessId: auth.businessId, googleReviewName: review.googleReviewName }, orderBy: { createdAt: 'desc' } });
    return rows.map((r) => ({ id: r.id, action: r.action as GoogleReviewHistoryRow['action'], comment: r.comment, userName: r.userName, createdAt: r.createdAt.toISOString() }));
  }

  // ───────────── Media ─────────────

  async syncMedia(token: string, mapping: MappingRow): Promise<number> {
    const seen: string[] = [];
    const now = new Date();
    let pageToken: string | undefined;
    for (let page = 0; page < MEDIA_PAGES_PER_SYNC; page += 1) {
      const body = await this.core.client.call<{ mediaItems?: GMedia[]; nextPageToken?: string }>(token, 'GET', 'v4', `/v4/${mapping.googleAccountName}/${mapping.googleLocationName}/media`, { query: { pageSize: 100, pageToken } });
      for (const m of body.mediaItems ?? []) {
        if (!m.name) continue;
        seen.push(m.name);
        const data = {
          mediaFormat: m.mediaFormat === 'VIDEO' ? 'VIDEO' : 'PHOTO',
          category: m.locationAssociation?.category ?? null,
          googleUrl: m.googleUrl ?? null,
          thumbnailUrl: m.thumbnailUrl ?? null,
          description: m.description?.slice(0, 1000) ?? null,
          width: m.dimensions?.widthPixels ?? null,
          height: m.dimensions?.heightPixels ?? null,
          createTime: m.createTime ? new Date(m.createTime) : null,
          removedAt: null,
          lastSyncedAt: now,
        };
        await this.prisma.googleBusinessMedia.upsert({ where: { googleMediaName: m.name }, create: { businessId: mapping.businessId, googleLocationId: mapping.id, googleMediaName: m.name, ...data }, update: data });
      }
      pageToken = body.nextPageToken;
      if (!pageToken) break;
    }
    // Items no longer on Google (only when the whole list was read) are marked removed, not deleted.
    if (!pageToken) await this.prisma.googleBusinessMedia.updateMany({ where: { googleLocationId: mapping.id, removedAt: null, googleMediaName: { notIn: seen } }, data: { removedAt: now } });
    await this.prisma.googleBusinessLocation.update({ where: { id: mapping.id }, data: { mediaSyncedAt: now } });
    return seen.length;
  }

  async media(auth: BusinessAuthContext): Promise<{ items: GoogleMediaRow[]; syncedAt: string | null }> {
    const mapping = await this.core.mappingFor(auth.businessId, auth.activeLocationId);
    const rows = await this.prisma.googleBusinessMedia.findMany({ where: { businessId: auth.businessId, googleLocationId: mapping.id, removedAt: null }, orderBy: [{ createTime: 'desc' }, { id: 'desc' }], take: 500 });
    return {
      items: rows.map((m) => ({
        id: m.id,
        mediaFormat: m.mediaFormat === 'VIDEO' ? 'VIDEO' : 'PHOTO',
        category: m.category,
        googleUrl: m.googleUrl,
        thumbnailUrl: m.thumbnailUrl,
        description: m.description,
        width: m.width,
        height: m.height,
        createTime: m.createTime?.toISOString() ?? null,
        uploadedByName: m.uploadedByName,
      })),
      syncedAt: mapping.mediaSyncedAt?.toISOString() ?? null,
    };
  }

  async refreshMedia(auth: BusinessAuthContext): Promise<{ items: GoogleMediaRow[]; syncedAt: string | null }> {
    const mapping = await this.core.mappingFor(auth.businessId, auth.activeLocationId);
    await this.core
      .logged({ businessId: auth.businessId, googleLocationId: mapping.id, operation: 'media', trigger: 'manual' }, () => this.core.withGoogle(auth.businessId, ({ token }) => this.syncMedia(token, mapping)))
      .catch(asHttp);
    return this.media(auth);
  }

  /** Uploads a photo: startUpload → bytes → media.create with the data reference (Google's documented upload flow). */
  async upload(auth: BusinessAuthContext, file: { buffer: Buffer; mimetype: string } | undefined, category: GooglePhotoCategory, description: string | null, actor: AuditActor): Promise<GoogleMediaRow> {
    if (!file) throw new BadRequestException('Choose a photo.');
    const size = imageSize(file.buffer);
    if (!size || (file.mimetype !== 'image/jpeg' && file.mimetype !== 'image/png') || size.type !== file.mimetype) throw new BadRequestException('Upload a JPG or PNG photo.');
    if (file.buffer.length < GOOGLE_PHOTO_MIN_BYTES || file.buffer.length > GOOGLE_PHOTO_MAX_BYTES) throw new BadRequestException('Google accepts photos from 10 KB to 5 MB.');
    if (size.width < GOOGLE_PHOTO_MIN_SIDE || size.height < GOOGLE_PHOTO_MIN_SIDE) throw new BadRequestException(`Google needs photos of at least ${GOOGLE_PHOTO_MIN_SIDE} × ${GOOGLE_PHOTO_MIN_SIDE} pixels.`);
    const mapping = await this.core.mappingFor(auth.businessId, auth.activeLocationId);
    const parent = `/v4/${mapping.googleAccountName}/${mapping.googleLocationName}`;
    const created = await this.core
      .withGoogle(auth.businessId, async ({ token }) => {
        const ref = await this.core.client.call<{ resourceName?: string }>(token, 'POST', 'v4', `${parent}/media:startUpload`, { body: {} });
        if (!ref.resourceName) throw new BadRequestException('Google did not start the upload.');
        await this.core.client.uploadBytes(token, ref.resourceName, file.buffer, file.mimetype);
        return this.core.client.call<GMedia>(token, 'POST', 'v4', `${parent}/media`, {
          body: { mediaFormat: 'PHOTO', locationAssociation: { category }, dataRef: { resourceName: ref.resourceName }, ...(description ? { description } : {}) },
        });
      })
      .catch(asHttp);
    if (!created.name) throw new BadRequestException('Google did not return the uploaded photo.');
    const user = await this.prisma.businessUser.findUnique({ where: { id: auth.userId }, select: { name: true } });
    const row = await this.prisma.$transaction(async (tx) => {
      const media = await tx.googleBusinessMedia.upsert({
        where: { googleMediaName: created.name! },
        create: {
          businessId: auth.businessId,
          googleLocationId: mapping.id,
          googleMediaName: created.name!,
          mediaFormat: 'PHOTO',
          category: created.locationAssociation?.category ?? category,
          googleUrl: created.googleUrl ?? null,
          thumbnailUrl: created.thumbnailUrl ?? null,
          description: created.description ?? description,
          width: created.dimensions?.widthPixels ?? size.width,
          height: created.dimensions?.heightPixels ?? size.height,
          createTime: created.createTime ? new Date(created.createTime) : new Date(),
          uploadedByUserId: auth.userId,
          uploadedByName: user?.name ?? null,
          lastSyncedAt: new Date(),
        },
        update: { uploadedByUserId: auth.userId, uploadedByName: user?.name ?? null },
      });
      await this.audit.record({ ...actor, action: 'google_business.media_uploaded', businessId: auth.businessId, locationId: mapping.locationId, entityType: 'GoogleBusinessMedia', entityId: media.id, metadata: { category, bytes: file.buffer.length } }, tx);
      return media;
    });
    return {
      id: row.id,
      mediaFormat: 'PHOTO',
      category: row.category,
      googleUrl: row.googleUrl,
      thumbnailUrl: row.thumbnailUrl,
      description: row.description,
      width: row.width,
      height: row.height,
      createTime: row.createTime?.toISOString() ?? null,
      uploadedByName: row.uploadedByName,
    };
  }

  // ───────────── Posts ─────────────

  async syncPosts(token: string, mapping: MappingRow): Promise<number> {
    let pageToken: string | undefined;
    let count = 0;
    for (let page = 0; page < POST_PAGES_PER_SYNC; page += 1) {
      const body = await this.core.client.call<{ localPosts?: GLocalPost[]; nextPageToken?: string }>(token, 'GET', 'v4', `/v4/${mapping.googleAccountName}/${mapping.googleLocationName}/localPosts`, { query: { pageSize: 100, pageToken } });
      for (const p of body.localPosts ?? []) {
        if (!p.name) continue;
        const data = postFromGoogle(p);
        const values = { ...data, title: data.title?.slice(0, 200) ?? null, startDate: data.startDate ? new Date(data.startDate) : null, endDate: data.endDate ? new Date(data.endDate) : null };
        await this.prisma.googleBusinessPost.upsert({
          where: { googlePostName: p.name },
          create: { businessId: mapping.businessId, googleLocationId: mapping.id, googleLocationName: mapping.googleLocationName, googlePostName: p.name, ...values },
          update: { state: values.state, searchUrl: values.searchUrl, summary: values.summary },
        });
        count += 1;
      }
      pageToken = body.nextPageToken;
      if (!pageToken) break;
    }
    await this.prisma.googleBusinessLocation.update({ where: { id: mapping.id }, data: { postsSyncedAt: new Date() } });
    return count;
  }

  async posts(auth: BusinessAuthContext): Promise<{ items: GooglePostRow[]; syncedAt: string | null }> {
    const mapping = await this.core.mappingFor(auth.businessId, auth.activeLocationId);
    const rows = await this.prisma.googleBusinessPost.findMany({ where: { businessId: auth.businessId, googleLocationName: mapping.googleLocationName }, orderBy: [{ createdAt: 'desc' }], take: 200 });
    return { items: rows.map(postRow), syncedAt: mapping.postsSyncedAt?.toISOString() ?? null };
  }

  async refreshPosts(auth: BusinessAuthContext): Promise<{ items: GooglePostRow[]; syncedAt: string | null }> {
    const mapping = await this.core.mappingFor(auth.businessId, auth.activeLocationId);
    await this.core
      .logged({ businessId: auth.businessId, googleLocationId: mapping.id, operation: 'posts', trigger: 'manual' }, () => this.core.withGoogle(auth.businessId, ({ token }) => this.syncPosts(token, mapping)))
      .catch(asHttp);
    return this.posts(auth);
  }

  private validatePost(body: SaveGooglePostBody): void {
    const problems: string[] = [];
    if (body.topicType === 'EVENT' || body.topicType === 'OFFER') {
      if (!body.title?.trim()) problems.push(`Enter the ${body.topicType === 'EVENT' ? 'event' : 'offer'} title.`);
      if (!body.startDate || !body.endDate) problems.push('Enter the start and end dates.');
      else if (body.endDate < body.startDate) problems.push('The end date must be on or after the start date.');
      else if (body.endDate === body.startDate && body.startTime && body.endTime && body.endTime <= body.startTime) problems.push('The end time must be after the start time.');
    }
    if (body.actionType && body.actionType !== 'CALL' && !body.actionUrl) problems.push('Enter the button link.');
    if (problems.length) throw new BadRequestException(problems);
  }

  async createPost(auth: BusinessAuthContext, body: SaveGooglePostBody, actor: AuditActor): Promise<GooglePostRow> {
    this.validatePost(body);
    const mapping = await this.core.mappingFor(auth.businessId, auth.activeLocationId);
    const { post } = postToGoogle(body);
    const created = await this.core
      .withGoogle(auth.businessId, ({ token }) => this.core.client.call<GLocalPost>(token, 'POST', 'v4', `/v4/${mapping.googleAccountName}/${mapping.googleLocationName}/localPosts`, { body: { languageCode: 'en', ...post } }))
      .catch(asHttp);
    const user = await this.prisma.businessUser.findUnique({ where: { id: auth.userId }, select: { name: true } });
    const row = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.googleBusinessPost.create({
        data: {
          businessId: auth.businessId,
          googleLocationId: mapping.id,
          googleLocationName: mapping.googleLocationName,
          googlePostName: created.name ?? null,
          topicType: body.topicType,
          title: body.title ?? null,
          summary: body.summary,
          startDate: body.startDate ? new Date(body.startDate) : null,
          endDate: body.endDate ? new Date(body.endDate) : null,
          startTime: body.startTime ?? null,
          endTime: body.endTime ?? null,
          actionType: body.actionType ?? null,
          actionUrl: body.actionType === 'CALL' ? null : (body.actionUrl ?? null),
          imageUrl: body.imageUrl ?? null,
          couponCode: body.couponCode ?? null,
          redeemOnlineUrl: body.redeemOnlineUrl ?? null,
          termsConditions: body.termsConditions ?? null,
          state: created.state ?? null,
          searchUrl: created.searchUrl ?? null,
          createTime: created.createTime ? new Date(created.createTime) : new Date(),
          createdByUserId: auth.userId,
          createdByName: user?.name ?? null,
        },
      });
      await this.audit.record({ ...actor, action: 'google_business.post_created', businessId: auth.businessId, locationId: mapping.locationId, entityType: 'GoogleBusinessPost', entityId: saved.id, metadata: { topicType: body.topicType } }, tx);
      return saved;
    });
    return postRow(row);
  }

  private async ownPost(auth: BusinessAuthContext, postId: string) {
    const mapping = await this.core.mappingFor(auth.businessId, auth.activeLocationId);
    const post = await this.prisma.googleBusinessPost.findFirst({ where: { id: postId, businessId: auth.businessId, googleLocationName: mapping.googleLocationName } });
    if (!post) throw new NotFoundException('Post not found.');
    if (post.deletedAt || !post.googlePostName) throw new BadRequestException('This post is no longer on Google.');
    return { mapping, post };
  }

  async updatePost(auth: BusinessAuthContext, postId: string, body: SaveGooglePostBody, actor: AuditActor): Promise<GooglePostRow> {
    this.validatePost(body);
    const { mapping, post } = await this.ownPost(auth, postId);
    if (body.topicType !== post.topicType) throw new BadRequestException('The post type cannot be changed; create a new post instead.');
    const { post: patch, mask } = postToGoogle(body);
    // topicType and media are not patched (Google keeps the original type; images are set when the post is created).
    delete patch.topicType;
    delete patch.media;
    const updated = await this.core
      .withGoogle(auth.businessId, ({ token }) => this.core.client.call<GLocalPost>(token, 'PATCH', 'v4', `/v4/${post.googlePostName}`, { query: { updateMask: mask.join(',') }, body: patch }))
      .catch(asHttp);
    const row = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.googleBusinessPost.update({
        where: { id: post.id },
        data: {
          title: body.title ?? null,
          summary: body.summary,
          startDate: body.startDate ? new Date(body.startDate) : null,
          endDate: body.endDate ? new Date(body.endDate) : null,
          startTime: body.startTime ?? null,
          endTime: body.endTime ?? null,
          actionType: body.actionType ?? null,
          actionUrl: body.actionType === 'CALL' ? null : (body.actionUrl ?? null),
          couponCode: body.couponCode ?? null,
          redeemOnlineUrl: body.redeemOnlineUrl ?? null,
          termsConditions: body.termsConditions ?? null,
          state: updated.state ?? post.state,
          searchUrl: updated.searchUrl ?? post.searchUrl,
        },
      });
      await this.audit.record({ ...actor, action: 'google_business.post_updated', businessId: auth.businessId, locationId: mapping.locationId, entityType: 'GoogleBusinessPost', entityId: post.id, metadata: { fields: mask } }, tx);
      return saved;
    });
    return postRow(row);
  }

  async deletePost(auth: BusinessAuthContext, postId: string, actor: AuditActor): Promise<GooglePostRow> {
    const { mapping, post } = await this.ownPost(auth, postId);
    await this.core.withGoogle(auth.businessId, ({ token }) => this.core.client.call(token, 'DELETE', 'v4', `/v4/${post.googlePostName}`)).catch(asHttp);
    const row = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.googleBusinessPost.update({ where: { id: post.id }, data: { deletedAt: new Date(), state: 'DELETED' } });
      await this.audit.record({ ...actor, action: 'google_business.post_deleted', businessId: auth.businessId, locationId: mapping.locationId, entityType: 'GoogleBusinessPost', entityId: post.id, metadata: {} }, tx);
      return saved;
    });
    return postRow(row);
  }
}
