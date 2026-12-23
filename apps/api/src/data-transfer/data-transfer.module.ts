// Data transfer module: CSV import and export of guests, rooms, and stays (check-ins and check-outs) (owner requests 2026-11-19).
import { Module } from '@nestjs/common';
import { DataTransferController } from './data-transfer.controller.js';
import { DataTransferService } from './data-transfer.service.js';
import { AvailabilityModule } from '../availability/availability.module.js';
import { InHouseTransferService } from './in-house-transfer.service.js';
import { ReservationTransferService } from './reservation-transfer.service.js';
import { StayTransferService } from './stay-transfer.service.js';

// Registers the import and export service and its controller.
@Module({
  imports: [AvailabilityModule],
  controllers: [DataTransferController],
  providers: [DataTransferService, StayTransferService, ReservationTransferService, InHouseTransferService],
})
export class DataTransferModule {}
