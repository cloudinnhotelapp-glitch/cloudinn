// Conference halls module (owner request 2026-11-27): halls per location and their bookings with their own hall bill.
import { Module } from '@nestjs/common';
import { ConferenceHallsController, HallBookingsController, SuperAdminConferenceHallsController } from './conference-halls.controller.js';
import { ConferenceHallsService } from './conference-halls.service.js';

// Registers the conference hall service and controllers.
@Module({
  controllers: [ConferenceHallsController, HallBookingsController, SuperAdminConferenceHallsController],
  providers: [ConferenceHallsService],
})
export class ConferenceHallsModule {}
