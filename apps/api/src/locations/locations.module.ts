// Location management module (Super Admin console endpoints now; location selection for business users in Phase 5).
import { Module } from '@nestjs/common';
import { BusinessLocationController } from './business-location.controller.js';
import { LocationsService } from './locations.service.js';
import { SuperAdminLocationsController } from './super-admin-locations.controller.js';

// Registers the location service, its Super Admin controller, and the business Admin's Settings controller.
@Module({
  controllers: [SuperAdminLocationsController, BusinessLocationController],
  providers: [LocationsService],
  exports: [LocationsService],
})
export class LocationsModule {}
