// Inventory module (owner request 2026-11-20): items, stock adjustments, stock history, and guest consumption.
import { Module } from '@nestjs/common';
import { InventoryController, StayConsumptionController } from './inventory.controller.js';
import { InventoryService } from './inventory.service.js';

// Registers the inventory service and controllers.
@Module({
  controllers: [InventoryController, StayConsumptionController],
  providers: [InventoryService],
})
export class InventoryModule {}
