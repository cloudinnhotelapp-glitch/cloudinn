// Video Tutorials module (owner request 2026-12-05): business read routes and the Super Admin's library management.
import { Module } from '@nestjs/common';
import { SuperAdminVideoTutorialsController, VideoTutorialsController } from './video-tutorials.controller.js';
import { VideoTutorialsService } from './video-tutorials.service.js';
import { FeatureVideosService, PublicFeatureVideosController, SuperAdminFeatureVideosController } from './feature-videos.js';

// Registers the service and both controllers.
@Module({
  // Feature videos of the reseller landing page (owner request 2026-12-10).
  controllers: [VideoTutorialsController, SuperAdminVideoTutorialsController, PublicFeatureVideosController, SuperAdminFeatureVideosController],
  providers: [VideoTutorialsService, FeatureVideosService],
})
export class VideoTutorialsModule {}
