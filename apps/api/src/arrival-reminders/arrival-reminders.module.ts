// WhatsApp arrival reminders for advance bookings, 2 days before check-in (owner request 2026-12-09).
import { Module } from '@nestjs/common';
import { ArrivalRemindersController } from './arrival-reminders.controller.js';
import { ArrivalRemindersService } from './arrival-reminders.service.js';

// Registers the arrival reminder service and controller.
@Module({
  controllers: [ArrivalRemindersController],
  providers: [ArrivalRemindersService],
})
export class ArrivalRemindersModule {}
