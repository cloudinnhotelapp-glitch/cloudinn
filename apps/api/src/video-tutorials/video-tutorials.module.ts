// Video Tutorials module (owner request 2026-12-05): business read routes and the Super Admin's library management.
import { Module } from '@nestjs/common';
import { SuperAdminVideoTutorialsController, VideoTutorialsController } from './video-tutorials.controller.js';
import { VideoTutorialsService } from './video-tutorials.service.js';

// Registers the service and both controllers.
@Module({
  controllers: [VideoTutorialsController, SuperAdminVideoTutorialsController],
  providers: [VideoTutorialsService],
})
export class VideoTutorialsModule {}
