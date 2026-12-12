// All-in-One QR pages (owner request 2026-12-10): the Admin's builder and the public pages.
import { Module } from '@nestjs/common';
import { AllInOneController, PublicAllInOneController } from './all-in-one.controller.js';
import { AllInOneService } from './all-in-one.service.js';

@Module({
  controllers: [AllInOneController, PublicAllInOneController],
  providers: [AllInOneService],
})
export class AllInOneModule {}
