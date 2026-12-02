// Hotel asset endpoints (owner request 2026-11-30), always for the session's active location; Admins and Managers
// ("assets.manage"). Document files never get a public URL: viewing and downloading stream the bytes through these
// authorized endpoints with headers that stop caching and content sniffing.
import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ASSET_DOCUMENT_KINDS, GUEST_DOCUMENT_MAX_BYTES, SESSION_COOKIES, type AssetDocumentView, type AssetList, type AssetRoomOption, type AssetView } from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { sendPrivateFile, singleFileUpload } from '../common/http/private-file.js';
import { businessPropertyScope, businessUserActor } from '../common/tenancy/property-scope.js';
import type { UploadedFileInput } from '../guests/documents/file-checks.js';
import { AssetsService } from './assets.service.js';
import { AssetDto, AssetListQueryDto, UploadAssetDocumentDto } from './dto/asset.dto.js';

@ApiTags('assets')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@RequirePermissions('assets.manage')
@Controller('assets')
export class AssetsController {
  constructor(private readonly assets: AssetsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Assets of the active location, with counters' })
  list(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: AssetListQueryDto): Promise<AssetList> {
    return this.assets.list(businessPropertyScope(auth), query);
  }

  @Get('rooms')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Rooms an asset can be placed in' })
  rooms(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<AssetRoomOption[]> {
    return this.assets.rooms(businessPropertyScope(auth));
  }

  @Get(':assetId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'One asset' })
  get(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('assetId', ParseUUIDPipe) assetId: string): Promise<AssetView> {
    return this.assets.get(businessPropertyScope(auth), assetId);
  }

  @Post()
  @ApiOperation({ summary: 'Record an asset' })
  create(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: AssetDto, @Req() req: Request): Promise<AssetView> {
    return this.assets.create(businessPropertyScope(auth), body, auth.userId, businessUserActor(auth, getClientMeta(req)));
  }

  @Put(':assetId')
  @ApiOperation({ summary: 'Save all the values of an asset' })
  update(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('assetId', ParseUUIDPipe) assetId: string, @Body() body: AssetDto, @Req() req: Request): Promise<AssetView> {
    return this.assets.update(businessPropertyScope(auth), assetId, body, auth.userId, businessUserActor(auth, getClientMeta(req)));
  }

  @Delete(':assetId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an asset from the register (kept for the audit trail)' })
  async archive(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('assetId', ParseUUIDPipe) assetId: string, @Req() req: Request): Promise<void> {
    await this.assets.archive(businessPropertyScope(auth), assetId, businessUserActor(auth, getClientMeta(req)));
  }

  @Get(':assetId/documents')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Documents of an asset (warranty card, invoice, photos)' })
  documents(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('assetId', ParseUUIDPipe) assetId: string): Promise<AssetDocumentView[]> {
    return this.assets.documents(businessPropertyScope(auth), assetId);
  }

  @Post(':assetId/documents')
  @UseInterceptors(singleFileUpload('file', GUEST_DOCUMENT_MAX_BYTES))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file', 'kind'], properties: { file: { type: 'string', format: 'binary' }, kind: { type: 'string', enum: [...ASSET_DOCUMENT_KINDS] } } } })
  @ApiOperation({ summary: 'Upload a document scan (JPG, PNG, or PDF, up to 5 MB)' })
  upload(
    @CurrentBusinessUser() auth: BusinessAuthContext,
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @Body() body: UploadAssetDocumentDto,
    @UploadedFile() file: UploadedFileInput | undefined,
    @Req() req: Request,
  ): Promise<AssetDocumentView> {
    return this.assets.upload(businessPropertyScope(auth), assetId, body.kind, file, auth.userId, businessUserActor(auth, getClientMeta(req)));
  }

  @Get(':assetId/documents/:documentId/content')
  @ApiOperation({ summary: 'View a document' })
  async preview(
    @CurrentBusinessUser() auth: BusinessAuthContext,
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return sendPrivateFile(res, await this.assets.readDocument(businessPropertyScope(auth), assetId, documentId, 'preview', businessUserActor(auth, getClientMeta(req))), 'inline');
  }

  @Get(':assetId/documents/:documentId/download')
  @ApiOperation({ summary: 'Download a document' })
  async download(
    @CurrentBusinessUser() auth: BusinessAuthContext,
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return sendPrivateFile(res, await this.assets.readDocument(businessPropertyScope(auth), assetId, documentId, 'download', businessUserActor(auth, getClientMeta(req))), 'attachment');
  }

  @Delete(':assetId/documents/:documentId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a document (the record is kept for the audit trail, the file is removed)' })
  async removeDocument(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('assetId', ParseUUIDPipe) assetId: string, @Param('documentId', ParseUUIDPipe) documentId: string, @Req() req: Request): Promise<void> {
    await this.assets.removeDocument(businessPropertyScope(auth), assetId, documentId, businessUserActor(auth, getClientMeta(req)));
  }
}
