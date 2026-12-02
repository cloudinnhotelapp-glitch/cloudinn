// Customer enquiries with a follow-up reminder and WhatsApp follow-up (owner request 2026-11-30).
import { Module } from '@nestjs/common';
import { EnquiriesController } from './enquiries.controller.js';
import { EnquiriesService } from './enquiries.service.js';

// Registers the enquiry service and controller.
@Module({
  controllers: [EnquiriesController],
  providers: [EnquiriesService],
})
export class EnquiriesModule {}
