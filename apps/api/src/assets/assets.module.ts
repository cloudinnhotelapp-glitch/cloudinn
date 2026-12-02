// Hotel assets / equipment register (owner request 2026-11-30): items with purchase, vendor, and warranty details, and
// private document scans.
import { Module } from '@nestjs/common';
import { AssetsController } from './assets.controller.js';
import { AssetsService } from './assets.service.js';

// Registers the asset service and controller.
@Module({
  controllers: [AssetsController],
  providers: [AssetsService],
})
export class AssetsModule {}
