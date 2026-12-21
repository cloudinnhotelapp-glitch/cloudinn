// Inventory endpoints for business users, always for the active location from the session (owner request 2026-11-20).
// Permissions (docs/permissions.md): the list and stock history need "inventory.view" (Admin, Manager, Receptionist);
// adding, editing, and adjusting stock need "inventory.manage" (Admin, Manager); recording what a guest used during a
// stay needs "stays.checkInOut" (the front desk), like the rest of checkout.
import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { SESSION_COOKIES, type InventoryItemHistory, type InventoryItemView, type InventoryOutOfStock, type StayConsumptionPanel } from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { businessPropertyScope, businessUserActor } from '../common/tenancy/property-scope.js';
import { AdjustStockDto, CreateInventoryItemDto, InventoryListQueryDto, RecordConsumptionDto, UpdateInventoryItemDto } from './dto/inventory.dto.js';
import { InventoryService } from './inventory.service.js';

// Items, stock adjustments, and stock history.
@ApiTags('inventory')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  // The location's items with their stock status.
  @Get('items')
  @RequirePermissions('inventory.view')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Inventory items of the active location' })
  list(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: InventoryListQueryDto): Promise<InventoryItemView[]> {
    return this.inventory.list(businessPropertyScope(auth), query);
  }

  // The number of items out of stock, shown on the Inventory menu.
  @Get('out-of-stock')
  @RequirePermissions('inventory.view')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Number of inventory items out of stock at the active location' })
  outOfStock(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<InventoryOutOfStock> {
    return this.inventory.outOfStock(businessPropertyScope(auth));
  }

  // Adds an item.
  @Post('items')
  @RequirePermissions('inventory.view', 'inventory.manage')
  @ApiOperation({ summary: 'Add an inventory item' })
  create(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: CreateInventoryItemDto, @Req() req: Request): Promise<InventoryItemView> {
    return this.inventory.create(businessPropertyScope(auth), body, businessUserActor(auth, getClientMeta(req)));
  }

  // Edits an item.
  @Patch('items/:itemId')
  @RequirePermissions('inventory.view', 'inventory.manage')
  @ApiOperation({ summary: 'Edit an inventory item' })
  update(
    @CurrentBusinessUser() auth: BusinessAuthContext,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() body: UpdateInventoryItemDto,
    @Req() req: Request,
  ): Promise<InventoryItemView> {
    return this.inventory.update(businessPropertyScope(auth), itemId, body, businessUserActor(auth, getClientMeta(req)));
  }

  // Deletes an item (its stock history stays).
  @Delete('items/:itemId')
  @HttpCode(204)
  @RequirePermissions('inventory.view', 'inventory.manage')
  @ApiOperation({ summary: 'Delete an inventory item' })
  remove(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('itemId', ParseUUIDPipe) itemId: string, @Req() req: Request): Promise<void> {
    return this.inventory.remove(businessPropertyScope(auth), itemId, businessUserActor(auth, getClientMeta(req)));
  }

  // Adjusts an item's stock by hand, with a reason.
  @Post('items/:itemId/adjustments')
  @RequirePermissions('inventory.view', 'inventory.manage')
  @ApiOperation({ summary: 'Adjust the stock of an inventory item' })
  adjust(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('itemId', ParseUUIDPipe) itemId: string, @Body() body: AdjustStockDto, @Req() req: Request): Promise<InventoryItemView> {
    return this.inventory.adjust(businessPropertyScope(auth), itemId, body, businessUserActor(auth, getClientMeta(req)));
  }

  // An item's stock history.
  @Get('items/:itemId/history')
  @RequirePermissions('inventory.view')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Stock history of an inventory item' })
  history(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('itemId', ParseUUIDPipe) itemId: string): Promise<InventoryItemHistory> {
    return this.inventory.history(businessPropertyScope(auth), itemId);
  }
}

// Consumable items a guest used during a stay, shown and recorded on the checkout page.
@ApiTags('inventory')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@Controller('check-out/stays/:stayId/consumption')
export class StayConsumptionController {
  constructor(private readonly inventory: InventoryService) {}

  // The stay's consumption records and the consumable items.
  @Get()
  @RequirePermissions('stays.checkInOut')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Consumable items used during a stay' })
  panel(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('stayId', ParseUUIDPipe) stayId: string): Promise<StayConsumptionPanel> {
    return this.inventory.consumptionPanel(businessPropertyScope(auth), stayId);
  }

  // Records a quantity used; it is taken out of stock at once.
  @Post()
  @RequirePermissions('stays.checkInOut')
  @ApiOperation({ summary: 'Record a consumable item used during a stay' })
  record(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('stayId', ParseUUIDPipe) stayId: string, @Body() body: RecordConsumptionDto, @Req() req: Request): Promise<StayConsumptionPanel> {
    return this.inventory.recordConsumption(businessPropertyScope(auth), stayId, body, businessUserActor(auth, getClientMeta(req)));
  }

  // Removes a record made by mistake while the guest is in house; the quantity goes back into stock.
  @Delete(':consumptionId')
  @RequirePermissions('stays.checkInOut')
  @ApiOperation({ summary: 'Remove a consumption record of a guest in house' })
  remove(
    @CurrentBusinessUser() auth: BusinessAuthContext,
    @Param('stayId', ParseUUIDPipe) stayId: string,
    @Param('consumptionId', ParseUUIDPipe) consumptionId: string,
    @Req() req: Request,
  ): Promise<StayConsumptionPanel> {
    return this.inventory.removeConsumption(businessPropertyScope(auth), stayId, consumptionId, businessUserActor(auth, getClientMeta(req)));
  }
}
