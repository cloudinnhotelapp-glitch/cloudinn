// Hotel website builder and the public hotel websites (owner request 2026-11-29 "Create Website").
import { Module } from '@nestjs/common';
import { AvailabilityModule } from '../availability/availability.module.js';
import { PublicWebsiteController, WebsiteController } from './website.controller.js';
import { WebsiteBookingAlertsController } from './website-booking-alerts.controller.js';
import { WebsiteBookingAlertsService } from './website-booking-alerts.service.js';
import { WebsiteBookingService } from './website-booking.service.js';
import { WebsiteService } from './website.service.js';

// Registers the website service and its controllers (the Admin's builder, the public websites, and the staff alert for new website bookings).
@Module({
  imports: [AvailabilityModule],
  controllers: [WebsiteController, PublicWebsiteController, WebsiteBookingAlertsController],
  providers: [WebsiteService, WebsiteBookingService, WebsiteBookingAlertsService],
})
export class WebsiteModule {}
