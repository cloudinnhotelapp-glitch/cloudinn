// Routes of QR room service (owner request 2026-12-24).
// /api/v1/restaurant: the menu and the QR code of the active location ("restaurant.manage": Admins and Managers).
// /api/v1/food-orders: orders of the active location, their actions, and the live stream ("foodOrders.manage": Admins,
//   Managers, and Receptionists).
// /api/v1/public/room-service/:token: the guest menu, room verification, placing orders, and tracking (no sign-in). The
//   token is the QR code's random token; the guest's ordering session travels in the X-Room-Service-Session header.
// Both staff permissions belong to the "QR Room Service" feature, so they are off until the Super Admin allows it, and
// the public routes answer 404 while it is off.
import { Body, Controller, Delete, Get, Header, Headers, HttpCode, MessageEvent, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, Res, Sse, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { Observable } from 'rxjs';
import {
  SESSION_COOKIES,
  WEBSITE_IMAGE_MAX_BYTES,
  type FoodCategoryView,
  type FoodImageUpload,
  type FoodItemView,
  type FoodOrdersPage,
  type FoodOrderTracking,
  type FoodOrderView,
  type PlacedFoodOrder,
  type PublicRoomServiceMenu,
  type RestaurantMenuAdmin,
  type RestaurantOutletView,
  type RoomServiceQrView,
  type RoomServiceSession,
} from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { sendPrivateFile, singleFileUpload } from '../common/http/private-file.js';
import { businessPropertyScope, businessUserActor } from '../common/tenancy/property-scope.js';
import type { UploadedFileInput } from '../guests/documents/file-checks.js';
import { FoodOrderEvents } from './food-order-events.js';
import { FoodOrdersService, type StaffActor } from './food-orders.service.js';
import { RestaurantMenuService } from './restaurant-menu.service.js';
import {
  FoodOrderActionDto,
  FoodOrdersQueryDto,
  PlaceOrderDto,
  SaveCategoryDto,
  SaveFoodItemDto,
  SaveOutletDto,
  SaveRoomServiceQrDto,
  SetAvailabilityDto,
  VerifyRoomDto,
} from './room-service.dto.js';

const SESSION_HEADER = 'x-room-service-session';

function staffActor(auth: BusinessAuthContext, req: Request): StaffActor {
  return { ...businessUserActor(auth, getClientMeta(req)), name: auth.name };
}

@ApiTags('restaurant menu')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@RequirePermissions('restaurant.manage')
@Controller('restaurant')
export class RestaurantMenuController {
  constructor(private readonly menu: RestaurantMenuService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Outlets, categories, items, and the QR code of the active location' })
  admin(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<RestaurantMenuAdmin> {
    return this.menu.admin(businessPropertyScope(auth));
  }

  @Post('outlets')
  @ApiOperation({ summary: 'Add a restaurant outlet' })
  createOutlet(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: SaveOutletDto, @Req() req: Request): Promise<RestaurantOutletView> {
    return this.menu.createOutlet(businessPropertyScope(auth), body, businessUserActor(auth, getClientMeta(req)));
  }

  @Put('outlets/:id')
  @ApiOperation({ summary: 'Edit a restaurant outlet' })
  updateOutlet(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: SaveOutletDto, @Req() req: Request): Promise<RestaurantOutletView> {
    return this.menu.updateOutlet(businessPropertyScope(auth), id, body, businessUserActor(auth, getClientMeta(req)));
  }

  @Delete('outlets/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a restaurant outlet and its menu' })
  deleteOutlet(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request): Promise<void> {
    return this.menu.deleteOutlet(businessPropertyScope(auth), id, businessUserActor(auth, getClientMeta(req)));
  }

  @Post('categories')
  @ApiOperation({ summary: 'Add a food category' })
  createCategory(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: SaveCategoryDto, @Req() req: Request): Promise<FoodCategoryView> {
    return this.menu.createCategory(businessPropertyScope(auth), body, businessUserActor(auth, getClientMeta(req)));
  }

  @Put('categories/:id')
  @ApiOperation({ summary: 'Edit a food category' })
  updateCategory(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: SaveCategoryDto, @Req() req: Request): Promise<FoodCategoryView> {
    return this.menu.updateCategory(businessPropertyScope(auth), id, body, businessUserActor(auth, getClientMeta(req)));
  }

  @Delete('categories/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a food category and its items' })
  deleteCategory(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request): Promise<void> {
    return this.menu.deleteCategory(businessPropertyScope(auth), id, businessUserActor(auth, getClientMeta(req)));
  }

  @Post('items')
  @ApiOperation({ summary: 'Add a food item' })
  createItem(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: SaveFoodItemDto, @Req() req: Request): Promise<FoodItemView> {
    return this.menu.createItem(businessPropertyScope(auth), body, businessUserActor(auth, getClientMeta(req)));
  }

  @Put('items/:id')
  @ApiOperation({ summary: 'Edit a food item' })
  updateItem(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: SaveFoodItemDto, @Req() req: Request): Promise<FoodItemView> {
    return this.menu.updateItem(businessPropertyScope(auth), id, body, businessUserActor(auth, getClientMeta(req)));
  }

  @Patch('items/:id/availability')
  @ApiOperation({ summary: 'Mark a food item available or temporarily unavailable' })
  setAvailability(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: SetAvailabilityDto, @Req() req: Request): Promise<FoodItemView> {
    return this.menu.setAvailability(businessPropertyScope(auth), id, body.isAvailable, businessUserActor(auth, getClientMeta(req)));
  }

  @Delete('items/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a food item' })
  deleteItem(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request): Promise<void> {
    return this.menu.deleteItem(businessPropertyScope(auth), id, businessUserActor(auth, getClientMeta(req)));
  }

  // Uploads a menu picture (multipart field "image").
  @Post('images')
  @UseInterceptors(singleFileUpload('image', WEBSITE_IMAGE_MAX_BYTES))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a menu picture' })
  upload(@CurrentBusinessUser() auth: BusinessAuthContext, @UploadedFile() file: UploadedFileInput | undefined): Promise<FoodImageUpload> {
    return this.menu.uploadImage(businessPropertyScope(auth), file);
  }

  @Get('images/:imageId')
  @ApiOperation({ summary: 'View a menu picture' })
  async image(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('imageId', ParseUUIDPipe) imageId: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return sendPrivateFile(res, await this.menu.image(businessPropertyScope(auth), imageId), 'inline');
  }

  @Put('qr')
  @ApiOperation({ summary: 'Change the room service QR code (name, outlet, active)' })
  saveQr(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: SaveRoomServiceQrDto, @Req() req: Request): Promise<RoomServiceQrView> {
    return this.menu.saveQr(businessPropertyScope(auth), body, businessUserActor(auth, getClientMeta(req)));
  }
}

@ApiTags('food orders')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@RequirePermissions('foodOrders.manage')
@Controller('food-orders')
export class FoodOrdersController {
  constructor(
    private readonly orders: FoodOrdersService,
    private readonly events: FoodOrderEvents,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Food orders of a day at the active location, with the summary' })
  page(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: FoodOrdersQueryDto): Promise<FoodOrdersPage> {
    return this.orders.page(businessPropertyScope(auth), query);
  }

  @Get('waiting')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Number of new food orders waiting to be accepted' })
  waiting(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<{ count: number }> {
    return this.orders.waiting(businessPropertyScope(auth));
  }

  // Live order events of the active location (Server-Sent Events).
  @Sse('stream')
  @ApiOperation({ summary: 'Live food order events of the active location' })
  stream(@CurrentBusinessUser() auth: BusinessAuthContext, @Res({ passthrough: true }) res: Response): Observable<MessageEvent> {
    res.setHeader('Cache-Control', 'no-store, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    return this.events.stream(businessPropertyScope(auth).locationId) as Observable<MessageEvent>;
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'One food order with its history' })
  order(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('id', ParseUUIDPipe) id: string): Promise<FoodOrderView> {
    return this.orders.order(businessPropertyScope(auth), id);
  }

  @Post(':id/actions')
  @HttpCode(200)
  @ApiOperation({ summary: 'Accept, reject, move on, or cancel a food order' })
  act(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: FoodOrderActionDto, @Req() req: Request): Promise<FoodOrderView> {
    return this.orders.act(businessPropertyScope(auth), id, body, staffActor(auth, req));
  }
}

@ApiTags('public room service')
@UseGuards(ThrottlerGuard)
@Throttle({ default: { limit: 120, ttl: 60_000 } })
@Controller('public/room-service')
export class PublicRoomServiceController {
  constructor(private readonly orders: FoodOrdersService) {}

  @Get(':token')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'The room service menu of a QR code' })
  menu(@Param('token') token: string): Promise<PublicRoomServiceMenu> {
    return this.orders.publicMenu(token);
  }

  @Get(':token/logo')
  @ApiOperation({ summary: 'The hotel logo of a room service menu' })
  async logo(@Param('token') token: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return sendPrivateFile(res, await this.orders.publicLogo(token), 'inline');
  }

  @Get(':token/images/:imageId')
  @ApiOperation({ summary: 'A picture of a room service menu' })
  async image(@Param('token') token: string, @Param('imageId', ParseUUIDPipe) imageId: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return sendPrivateFile(res, await this.orders.publicImage(token, imageId), 'inline');
  }

  // Verifies the room; throttled hard, since it checks a guest's details.
  @Post(':token/verify')
  @HttpCode(200)
  @Throttle({ default: { limit: 8, ttl: 600_000 } })
  @ApiOperation({ summary: 'Verify the room (room number and last 4 digits of the mobile) and start an ordering session' })
  verify(@Param('token') token: string, @Body() body: VerifyRoomDto): Promise<RoomServiceSession> {
    return this.orders.verify(token, body);
  }

  @Get(':token/session')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Check the guest ordering session' })
  session(@Param('token') token: string, @Headers(SESSION_HEADER) sessionToken: string | undefined): Promise<RoomServiceSession> {
    return this.orders.sessionInfo(token, sessionToken);
  }

  // Places an order: no payment step; it is added to the room bill once the hotel accepts it.
  @Post(':token/orders')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Place a room service food order (added to the room bill, paid at checkout)' })
  place(@Param('token') token: string, @Headers(SESSION_HEADER) sessionToken: string | undefined, @Body() body: PlaceOrderDto): Promise<PlacedFoodOrder> {
    return this.orders.placeOrder(token, sessionToken, body);
  }

  @Get(':token/orders/:trackingToken')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Track a room service food order' })
  track(@Param('token') token: string, @Param('trackingToken') trackingToken: string): Promise<FoodOrderTracking> {
    return this.orders.tracking(token, trackingToken);
  }
}
