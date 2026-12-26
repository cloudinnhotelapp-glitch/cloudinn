// Root NestJS module: loads validated configuration and wires together every feature module.
import { fileURLToPath } from 'node:url';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AssistantModule } from './ai-assistant/assistant.module.js';
import { AuditLogsModule } from './audit-logs/audit-logs.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BusinessesModule } from './businesses/businesses.module.js';
import { SubscriptionsModule } from './subscriptions/subscriptions.module.js';
import { ResellersModule } from './resellers/resellers.module.js';
import { GoogleBusinessModule } from './google-business/google-business.module.js';
import { AppFeedbackModule } from './app-feedback/app-feedback.controllers.js';
import { SalesLeadsModule } from './sales-leads/sales-leads.module.js';
import { ReferralsModule } from './referrals/referrals.module.js';
import { DemosModule } from './demos/demos.controllers.js';
import { PartnerExpensesModule } from './partner-expenses/partner-expenses.module.js';
import { VideoTutorialsModule } from './video-tutorials/video-tutorials.module.js';
import { HelpArticlesModule } from './help-articles/help-articles.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { FloorsModule } from './floors/floors.module.js';
import { RoomTypesModule } from './room-types/room-types.module.js';
import { RoomsModule } from './rooms/rooms.module.js';
import { GuestsModule } from './guests/guests.module.js';
import { ReservationsModule } from './reservations/reservations.module.js';
import { AvailabilityModule } from './availability/availability.module.js';
import { StaysModule } from './stays/stays.module.js';
import { BillingModule } from './billing/billing.module.js';
import { HousekeepingModule } from './housekeeping/housekeeping.module.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { StayServicesModule } from './stay-services/stay-services.module.js';
import { ConferenceHallsModule } from './conference-halls/conference-halls.module.js';
import { ArchiveModule } from './archive/archive.module.js';
import { PayoutsModule } from './payouts/payouts.module.js';
import { GuestEngagementModule } from './guest-engagement/guest-engagement.module.js';
import { OffersModule } from './offers/offers.module.js';
import { WebsiteModule } from './website/website.module.js';
import { AllInOneModule } from './all-in-one/all-in-one.module.js';
import { MaintenanceModule } from './maintenance/maintenance.module.js';
import { AssetsModule } from './assets/assets.module.js';
import { ArrivalRemindersModule } from './arrival-reminders/arrival-reminders.module.js';
import { BusinessFeaturesModule } from './business-features/business-features.js';
import { BusinessLogoModule } from './business-logo/business-logo.js';
import { LoginAppearanceModule } from './login-appearance/login-appearance.js';
import { BusinessOnboardingModule } from './business-onboarding/business-onboarding.module.js';
import { ChannelManagerModule } from './channel-manager/channel-manager.module.js';
import { GrcNumberingModule } from './grc-numbering/grc-numbering.js';
import { DocumentNumberingModule } from './grc-numbering/document-numbering.js';
import { CmsModule } from './cms/cms.js';
import { RoomServiceModule } from './room-service/room-service.module.js';
import { BusinessInvoicesModule } from './business-invoices/business-invoices.js';
import { EnquiriesModule } from './enquiries/enquiries.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { DataTransferModule } from './data-transfer/data-transfer.module.js';
import { CalendarModule } from './calendar/calendar.module.js';
import { StaffModule } from './staff/staff.module.js';
import { FileStorageModule } from './file-storage/file-storage.module.js';
import { LocationsModule } from './locations/locations.module.js';
import { UsersModule } from './users/users.module.js';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { type Env, validateEnv } from './config/env.validation.js';
import { HealthModule } from './health/health.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { SuperAdminModule } from './super-admin/super-admin.module.js';

// Path to the single .env file at the repository root (three levels up from src/ or dist/).
const ROOT_ENV_FILE = fileURLToPath(new URL('../../../.env', import.meta.url));

// Application root module; later phases add businesses, locations, rooms, reservations, and so on.
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: ROOT_ENV_FILE,
      validate: validateEnv,
    }),
    // Per-IP request limit for the login endpoints (they opt in with ThrottlerGuard).
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => [
        { name: 'login', ttl: 60_000, limit: config.get('LOGIN_RATE_LIMIT_PER_MINUTE', { infer: true }) },
      ],
    }),
    PrismaModule,
    AuditLogsModule,
    FileStorageModule,
    AuthModule,
    SuperAdminModule,
    DashboardModule,
    BusinessesModule,
    SubscriptionsModule,
    ResellersModule,
    GoogleBusinessModule,
    // CloudMyHotel rating popup and account-menu feedback (owner request 2026-12-11).
    AppFeedbackModule,
    SalesLeadsModule,
    // Business Referral & Cashback Program (owner request 2026-12-12).
    ReferralsModule,
    DemosModule,
    PartnerExpensesModule,
    VideoTutorialsModule,
    HelpArticlesModule,
    LocationsModule,
    UsersModule,
    FloorsModule,
    RoomTypesModule,
    RoomsModule,
    GuestsModule,
    ReservationsModule,
    AvailabilityModule,
    StaysModule,
    BillingModule,
    HousekeepingModule,
    InventoryModule,
    StayServicesModule,
    ConferenceHallsModule,
    ArchiveModule,
    PayoutsModule,
    GuestEngagementModule,
    OffersModule,
    WebsiteModule,
    // All-in-One QR pages (owner request 2026-12-10).
    AllInOneModule,
    MaintenanceModule,
    AssetsModule,
    EnquiriesModule,
    ArrivalRemindersModule,
    BusinessFeaturesModule,
    GrcNumberingModule,
    DocumentNumberingModule,
    CmsModule,
    RoomServiceModule,
    BusinessLogoModule,
    LoginAppearanceModule,
    BusinessOnboardingModule,
    ChannelManagerModule,
    BusinessInvoicesModule,
    ReportsModule,
    DataTransferModule,
    CalendarModule,
    StaffModule,
    AssistantModule,
    HealthModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
})
export class AppModule {}
