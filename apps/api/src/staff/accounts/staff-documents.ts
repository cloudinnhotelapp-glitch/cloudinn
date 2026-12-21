// Staff ID proofs (/api/v1/staff-accounts/:accountId/documents): upload, list, view, and delete the identity documents
// of a Staff, Receptionist, or (for Admins) Manager account. Registering an employee requires one proof (owner request 2026-12-19), so the last
// proof of an employee cannot be deleted: upload a replacement first. Needs "staff.manage", and the employee must be
// assigned to the caller's active location (the same scope as Staff Management). Files never get a public URL.
//
// Consistency between the database and the files follows the guest documents: the file is stored first under a new
// random key, then the row and its audit entry are written in one transaction (the file is removed again if that
// fails); deleting marks the row deleted with its audit entry, then removes the file. Audit entries never hold file names.
import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import {
  GUEST_DOCUMENT_MAX_BYTES,
  GUEST_DOCUMENT_TYPES,
  MANAGED_ACCOUNT_ROLES,
  managedAccountRoles,
  type ManagedAccountRole,
  SESSION_COOKIES,
  STAFF_DOCUMENT_MAX_PER_STAFF,
  type GuestDocumentStoredType,
  type GuestDocumentType,
  type StaffDocumentSummary,
} from '@hms/shared';
import { AuditLogService } from '../../audit-logs/audit-log.service.js';
import type { BusinessAuthContext } from '../../auth/auth-context.js';
import { BusinessSessionGuard } from '../../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../../auth/decorators/auth.decorators.js';
import { compressUpload, DOCUMENT_WEBP } from '../../common/files/webp.js';
import { getClientMeta } from '../../common/http/client-meta.js';
import { sendPrivateFile, singleFileUpload, type PrivateFile } from '../../common/http/private-file.js';
import { businessUserActor, type AuditActor } from '../../common/tenancy/property-scope.js';
import { locationScope } from '../../common/tenancy/tenant-scope.js';
import { FILE_STORAGE, type FileStorage } from '../../file-storage/file-storage.js';
import { displayFileName, verifyUploadedFile, type UploadedFileInput } from '../../guests/documents/file-checks.js';
import { UploadGuestDocumentDto } from '../../guests/documents/guest-document.dto.js';
import { PrismaService } from '../../prisma/prisma.service.js';

// The business and active location of the caller (from the session).
interface Access {
  businessId: string;
  locationId: string;
}

// The uploader's name loaded with every proof.
const WITH_UPLOADER = { uploadedBy: { select: { id: true, name: true } } } as const;

// Service holding the staff ID proof rules.
@Injectable()
export class StaffDocumentsService {
  private readonly logger = new Logger(StaffDocumentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  // Answers 404 unless this person may manage the employee (a Manager's proofs are for Admins only).
  async assertManagedBy(auth: BusinessAuthContext, accountId: string): Promise<void> {
    await this.assertAccount(locationScope(auth), accountId, managedAccountRoles(auth.role));
  }

  // Lists the employee's current proofs, newest first.
  async list(access: Access, accountId: string): Promise<StaffDocumentSummary[]> {
    await this.assertAccount(access, accountId);
    const rows = await this.prisma.staffDocument.findMany({
      where: { staffUserId: accountId, businessId: access.businessId, deletedAt: null },
      include: WITH_UPLOADER,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toSummary);
  }

  // Verifies and stores one file for the employee, then records it.
  async upload(
    access: Access,
    accountId: string,
    documentType: GuestDocumentType,
    file: UploadedFileInput | undefined,
    actor: AuditActor & { businessUserId?: string | null },
  ): Promise<StaffDocumentSummary> {
    await this.assertAccount(access, accountId);
    const checkedType = verifyUploadedFile(file);
    if ((await this.countCurrent(access, accountId)) >= STAFF_DOCUMENT_MAX_PER_STAFF) throw tooMany();
    const { content, contentType, fileName } = await compressUpload(file!.buffer, checkedType, displayFileName(file!.originalname), DOCUMENT_WEBP);

    const storageKey = `staff-documents/${access.businessId}/${randomUUID()}`;
    await this.storage.put(storageKey, content);
    try {
      const document = await this.prisma.$transaction(async (tx) => {
        // Checked again inside the transaction so two simultaneous uploads cannot pass the limit together unnoticed.
        const count = await tx.staffDocument.count({ where: { staffUserId: accountId, businessId: access.businessId, deletedAt: null } });
        if (count >= STAFF_DOCUMENT_MAX_PER_STAFF) throw tooMany();
        const created = await tx.staffDocument.create({
          data: {
            businessId: access.businessId,
            staffUserId: accountId,
            documentType,
            storageKey,
            originalFileName: fileName,
            contentType,
            sizeBytes: content.length,
            sha256: createHash('sha256').update(content).digest('hex'),
            uploadedByUserId: actor.businessUserId!,
          },
          include: WITH_UPLOADER,
        });
        await this.audit.record(
          {
            ...actor,
            ...access,
            action: 'staff_document.uploaded',
            entityType: 'StaffDocument',
            entityId: created.id,
            metadata: { staffUserId: accountId, documentType, contentType, sizeBytes: content.length },
          },
          tx,
        );
        return created;
      });
      return toSummary(document);
    } catch (error) {
      await this.storage.delete(storageKey).catch(() => this.logger.warn('Could not remove a stored file after a failed upload.'));
      throw error;
    }
  }

  // Returns a proof's file for viewing, and audits the access.
  async read(access: Access, accountId: string, documentId: string, actor: AuditActor): Promise<PrivateFile> {
    const document = await this.findOrThrow(access, accountId, documentId);
    const content = await this.storage.read(document.storageKey);
    if (!content) {
      this.logger.warn(`The stored file of staff document ${document.id} is missing.`);
      throw new NotFoundException('The file of this document is no longer available.');
    }
    await this.audit.record({
      ...actor,
      ...access,
      action: 'staff_document.viewed',
      entityType: 'StaffDocument',
      entityId: document.id,
      metadata: { staffUserId: accountId, documentType: document.documentType },
    });
    return { fileName: document.originalFileName, contentType: document.contentType as GuestDocumentStoredType, content };
  }

  // Marks a proof deleted (kept for the audit trail) and removes its file; the employee's last proof is kept.
  async remove(access: Access, accountId: string, documentId: string, actor: AuditActor): Promise<void> {
    const document = await this.findOrThrow(access, accountId, documentId);
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.staffDocument.count({ where: { staffUserId: accountId, businessId: access.businessId, deletedAt: null } });
      if (current <= 1) throw new ConflictException('An ID proof is required. Upload another proof before deleting this one.');
      const { count } = await tx.staffDocument.updateMany({ where: { id: document.id, deletedAt: null }, data: { deletedAt: new Date() } });
      if (count === 0) throw new NotFoundException('Document not found.');
      await this.audit.record(
        {
          ...actor,
          ...access,
          action: 'staff_document.deleted',
          entityType: 'StaffDocument',
          entityId: document.id,
          metadata: { staffUserId: accountId, documentType: document.documentType },
        },
        tx,
      );
    });
    try {
      await this.storage.delete(document.storageKey);
    } catch {
      this.logger.warn(`Could not remove the stored file of deleted staff document ${document.id}.`);
    }
  }

  // Answers 404 unless the account is one of Staff Management's, assigned to the caller's active location.
  private async assertAccount(access: Access, accountId: string, roles: readonly ManagedAccountRole[] = MANAGED_ACCOUNT_ROLES): Promise<void> {
    const found = await this.prisma.businessUser.count({
      where: { id: accountId, businessId: access.businessId, role: { in: [...roles] }, archivedAt: null, locationAssignments: { some: { locationId: access.locationId } } },
    });
    if (!found) throw new NotFoundException('Account not found.');
  }

  // The number of current proofs of the employee.
  private countCurrent(access: Access, accountId: string): Promise<number> {
    return this.prisma.staffDocument.count({ where: { staffUserId: accountId, businessId: access.businessId, deletedAt: null } });
  }

  // Loads a current proof of the employee, or answers 404.
  private async findOrThrow(access: Access, accountId: string, documentId: string) {
    await this.assertAccount(access, accountId);
    const document = await this.prisma.staffDocument.findFirst({ where: { id: documentId, staffUserId: accountId, businessId: access.businessId, deletedAt: null } });
    if (!document) throw new NotFoundException('Document not found.');
    return document;
  }
}

// Error for an employee who already has the maximum number of proofs.
function tooMany(): ConflictException {
  return new ConflictException(`This employee already has ${STAFF_DOCUMENT_MAX_PER_STAFF} ID proofs. Delete one before uploading another.`);
}

// Converts a row into the API response (never the storage key or checksum).
function toSummary(document: {
  id: string;
  documentType: GuestDocumentType;
  originalFileName: string;
  contentType: string;
  sizeBytes: number;
  createdAt: Date;
  uploadedBy: { id: string; name: string };
}): StaffDocumentSummary {
  return {
    id: document.id,
    documentType: document.documentType,
    fileName: document.originalFileName,
    contentType: document.contentType as GuestDocumentStoredType,
    sizeBytes: document.sizeBytes,
    uploadedBy: document.uploadedBy,
    uploadedAt: document.createdAt.toISOString(),
  };
}

// ID proof routes of one employee.
@ApiTags('staff accounts')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@RequirePermissions('staff.manage')
@Controller('staff-accounts/:accountId/documents')
export class StaffDocumentsController {
  constructor(private readonly documents: StaffDocumentsService) {}

  // Lists the employee's ID proofs (metadata only).
  @Get()
  @ApiOperation({ summary: 'List an employee’s ID proofs' })
  async list(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('accountId', ParseUUIDPipe) accountId: string): Promise<StaffDocumentSummary[]> {
    await this.documents.assertManagedBy(auth, accountId);
    return this.documents.list(locationScope(auth), accountId);
  }

  // Uploads one JPG, PNG, or PDF file (multipart form field "file") with its document type.
  @Post()
  @UseInterceptors(singleFileUpload('file', GUEST_DOCUMENT_MAX_BYTES))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file', 'documentType'], properties: { file: { type: 'string', format: 'binary' }, documentType: { type: 'string', enum: [...GUEST_DOCUMENT_TYPES] } } } })
  @ApiOperation({ summary: 'Upload an ID proof (JPG, PNG, or PDF, up to 5 MB)' })
  async upload(
    @CurrentBusinessUser() auth: BusinessAuthContext,
    @Param('accountId', ParseUUIDPipe) accountId: string,
    @Body() body: UploadGuestDocumentDto,
    @UploadedFile() file: UploadedFileInput | undefined,
    @Req() req: Request,
  ): Promise<StaffDocumentSummary> {
    await this.documents.assertManagedBy(auth, accountId);
    return this.documents.upload(locationScope(auth), accountId, body.documentType, file, businessUserActor(auth, getClientMeta(req)));
  }

  // Streams the file for viewing in the browser.
  @Get(':documentId/content')
  @ApiOperation({ summary: 'View an ID proof' })
  async view(
    @CurrentBusinessUser() auth: BusinessAuthContext,
    @Param('accountId', ParseUUIDPipe) accountId: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    await this.documents.assertManagedBy(auth, accountId);
    const file = await this.documents.read(locationScope(auth), accountId, documentId, businessUserActor(auth, getClientMeta(req)));
    return sendPrivateFile(res, file, 'inline');
  }

  // Deletes a proof (not the last one): the record is kept for the audit trail, the file is removed.
  @Delete(':documentId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an ID proof' })
  async remove(
    @CurrentBusinessUser() auth: BusinessAuthContext,
    @Param('accountId', ParseUUIDPipe) accountId: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.documents.assertManagedBy(auth, accountId);
    await this.documents.remove(locationScope(auth), accountId, documentId, businessUserActor(auth, getClientMeta(req)));
  }
}
