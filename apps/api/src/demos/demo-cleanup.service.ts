// Removes ended 1-Day Demos for good (owner request 2026-12-11): every 15 minutes, each demo business whose demo ended at
// least an hour ago is deleted with everything in it, and its demo request is kept as history (marked as removed). Only
// businesses marked as demos are ever touched. Off in tests (they call cleanUp themselves).
import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PurgeService } from '../archive/purge.service.js';
import type { Env } from '../config/env.validation.js';
import { PrismaService } from '../prisma/prisma.service.js';

const TICK_MS = 15 * 60_000;
/** How long after its end a demo is kept (so a visitor still sees "ended" instead of a broken page right away). */
export const DEMO_KEEP_AFTER_END_MS = 60 * 60_000;
const BATCH = 20;

@Injectable()
export class DemoCleanupService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(DemoCleanupService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly purge: PurgeService,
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
      const removed = await this.cleanUp();
      if (removed > 0) this.logger.log(`Removed ${removed} ended demo${removed === 1 ? '' : 's'}.`);
    } catch {
      this.logger.warn('Ended demos could not be removed this time.');
    } finally {
      this.running = false;
    }
  }

  // Removes up to one batch of ended demos; returns how many were removed.
  async cleanUp(now: Date = new Date()): Promise<number> {
    const endedBefore = new Date(now.getTime() - DEMO_KEEP_AFTER_END_MS);
    const ended = await this.prisma.business.findMany({ where: { demoExpiresAt: { not: null, lte: endedBefore } }, select: { id: true }, orderBy: { demoExpiresAt: 'asc' }, take: BATCH });
    let removed = 0;
    for (const business of ended) {
      // Marked first: the business link is cleared by the database when the business goes.
      await this.prisma.demoAccess.updateMany({ where: { businessId: business.id, purgedAt: null }, data: { purgedAt: now } });
      if (await this.purge.removeEndedDemo(business.id, endedBefore).catch(() => false)) removed += 1;
    }
    return removed;
  }
}
