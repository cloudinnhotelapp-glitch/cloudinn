// Shared Prisma database client for the whole API, connected to PostgreSQL through the pg driver adapter.
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import type { Env } from '../config/env.validation.js';

// Prisma client wrapper; it connects lazily on the first query and disconnects when the app shuts down.
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  // Creates the client from the validated (required) DATABASE_URL setting.
  constructor(config: ConfigService<Env, true>) {
    const slowMs = config.get('SLOW_QUERY_MS', { infer: true });
    const poolMax = config.get('DATABASE_POOL_MAX', { infer: true });
    super({ adapter: new PrismaPg({ connectionString: config.get('DATABASE_URL', { infer: true }), ...(poolMax !== undefined ? { max: poolMax } : {}) }), ...(slowMs !== undefined ? { log: [{ emit: 'event' as const, level: 'query' as const }] } : {}) });
    // Optional slow-query log (SLOW_QUERY_MS): the SQL text and its time only; the bound values (guest details, passwords)
    // are never written.
    if (slowMs !== undefined) {
      const logger = new Logger('SlowQuery');
      (this as unknown as { $on: (event: 'query', listener: (e: { query: string; duration: number }) => void) => void }).$on('query', (e) => {
        if (e.duration >= slowMs) logger.warn(`${e.duration} ms | ${e.query}`);
      });
    }
  }

  // Closes database connections cleanly when the API stops.
  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
