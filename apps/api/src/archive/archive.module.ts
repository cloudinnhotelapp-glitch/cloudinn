// Archived lists and "Delete permanently" (owner request 2026-11-27).
import { Module } from '@nestjs/common';
import { ArchiveController, SuperAdminArchiveController } from './archive.controller.js';
import { ArchivedListService } from './archived-list.service.js';
import { PurgeService } from './purge.service.js';

// Registers the Archived list and purge services and controllers.
@Module({
  controllers: [SuperAdminArchiveController, ArchiveController],
  providers: [ArchivedListService, PurgeService],
  exports: [PurgeService],
})
export class ArchiveModule {}
