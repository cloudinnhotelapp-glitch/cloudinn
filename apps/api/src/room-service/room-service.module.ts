// QR room service module (owner request 2026-12-24): restaurant menu, the room service QR code, and food orders.
import { Module } from '@nestjs/common';
import { FoodOrderEvents } from './food-order-events.js';
import { FoodOrdersService } from './food-orders.service.js';
import { RestaurantMenuService } from './restaurant-menu.service.js';
import { FoodOrdersController, PublicRoomServiceController, RestaurantMenuController } from './room-service.controller.js';

@Module({
  controllers: [RestaurantMenuController, FoodOrdersController, PublicRoomServiceController],
  providers: [RestaurantMenuService, FoodOrdersService, FoodOrderEvents],
})
export class RoomServiceModule {}
