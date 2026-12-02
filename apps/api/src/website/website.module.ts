// Hotel website builder and the public hotel websites (owner request 2026-11-29 "Create Website").
import { Module } from '@nestjs/common';
import { PublicWebsiteController, WebsiteController } from './website.controller.js';
import { WebsiteService } from './website.service.js';

// Registers the website service and its two controllers (the Admin's builder and the public websites).
@Module({
  controllers: [WebsiteController, PublicWebsiteController],
  providers: [WebsiteService],
})
export class WebsiteModule {}
