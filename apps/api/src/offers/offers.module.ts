// Guest offers sent one by one on WhatsApp with click to chat, or straight through WhatsApp Business when set up (owner
// requests 2026-12-07).
import { Module } from '@nestjs/common';
import { OffersController, PublicOffersController } from './offers.controller.js';
import { WhatsAppModule } from '../whatsapp/whatsapp.module.js';
import { OffersService } from './offers.service.js';

@Module({
  imports: [WhatsAppModule],
  controllers: [OffersController, PublicOffersController],
  providers: [OffersService],
})
export class OffersModule {}
