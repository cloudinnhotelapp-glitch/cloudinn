// Guest Engagement module (owner request 2026-12-06): the discount spin wheel (offers, segments, chances, rewards, report),
// the guest's spin wheel link, and the guest's public spin page. Guest feedback and its verification were removed (owner
// request 2026-12-06).
import { Module } from '@nestjs/common';
import { GuestFeedbackWhatsAppController, PublicFeedbackController, SpinWheelController } from './guest-engagement.controller.js';
import { GuestFeedbackService } from './guest-feedback.service.js';
import { PublicFeedbackService } from './public-feedback.service.js';
import { SpinWheelService } from './spin-wheel.service.js';

// Registers the Guest Engagement services and controllers.
@Module({
  controllers: [SpinWheelController, GuestFeedbackWhatsAppController, PublicFeedbackController],
  providers: [SpinWheelService, GuestFeedbackService, PublicFeedbackService],
  exports: [GuestFeedbackService],
})
export class GuestEngagementModule {}
