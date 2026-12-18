// Google Business Profile integration (owner request 2026-12-11): connecting a Google account (OAuth 2.0, encrypted
// tokens), linking Google locations to CloudMyHotel locations, profile, maps, hours, hotel information, reviews and replies,
// photos, posts, performance, Pub/Sub notifications, scheduled synchronization, and Super Admin monitoring.
import { Module } from '@nestjs/common';
import { GoogleApiClient } from './google-api.client.js';
import { GoogleBusinessCore } from './google-business-core.service.js';
import { GoogleBusinessController, PublicGoogleBusinessController, SuperAdminGoogleBusinessController } from './google-business.controllers.js';
import { GoogleConnectionService } from './google-connection.service.js';
import { GoogleContentService } from './google-content.service.js';
import { GoogleProfileService } from './google-profile.service.js';
import { GooglePubSubVerifier } from './google-pubsub-verifier.js';
import { GoogleSyncService } from './google-sync.service.js';

@Module({
  controllers: [GoogleBusinessController, PublicGoogleBusinessController, SuperAdminGoogleBusinessController],
  providers: [GoogleApiClient, GoogleBusinessCore, GooglePubSubVerifier, GoogleConnectionService, GoogleProfileService, GoogleContentService, GoogleSyncService],
})
export class GoogleBusinessModule {}
