// Expires pending referrals past their deadline and credited cashback past its expiry date (owner request 2026-12-12),
// every 30 minutes. Off in tests (they call ReferralProgramService.expireDue themselves).
import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.validation.js';
import { ReferralProgramService } from './referral-program.service.js';

const TICK_MS = 30 * 60_000;

@Injectable()
export class ReferralExpiryService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ReferralExpiryService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly referrals: ReferralProgramService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const done = await this.referrals.expireDue();
      if (done.referrals + done.cashback > 0) this.logger.log(`Expired ${done.referrals} referral(s) and ${done.cashback} cashback credit(s).`);
    } catch (error) {
      this.logger.error(`Referral expiry failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.running = false;
    }
  }
}
