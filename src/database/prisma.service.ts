// =============================================================================
// Multi-Tenant SaaS — Prisma Service with RLS Context
// File: src/database/prisma.service.ts
// =============================================================================
// Wraps PrismaClient with tenant-aware transaction management.
// Sets PostgreSQL session variable app.tenant_id before every query
// to activate Row-Level Security policies.
// =============================================================================

import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { PrismaClient, Prisma } from '@prisma/client';
import { TenantContextService } from '../middleware/tenant-context.service';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor(private readonly tenantContext: TenantContextService) {
    super({
      log: [
        { emit: 'event', level: 'query' },
        { emit: 'stdout', level: 'error' },
        { emit: 'stdout', level: 'warn' },
      ],
      datasources: {
        db: {
          url: process.env.DATABASE_URL,
        },
      },
    });

    // Log queries in development for debugging
    if (process.env.NODE_ENV === 'development') {
      (this as any).$on('query', (e: Prisma.QueryEvent) => {
        this.logger.debug(`Query: ${e.query} — ${e.duration}ms`);
      });
    }
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('PostgreSQL connected via Prisma');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('PostgreSQL disconnected');
  }

  // ===========================================================================
  // TENANT-SCOPED TRANSACTION
  // ===========================================================================
  // This is the CORE isolation mechanism at the application layer.
  //
  // Every database operation that touches tenant-scoped tables MUST go through
  // this method. It:
  //   1. Opens a PostgreSQL transaction
  //   2. Sets LOCAL app.tenant_id = '<uuid>' for the transaction scope
  //   3. Executes the callback with the scoped client
  //   4. Commits or rolls back automatically
  //
  // The SET LOCAL ensures the RLS policy variable is automatically cleared
  // when the transaction ends — preventing context leakage between requests.
  // ===========================================================================

  async withTenant<T>(
    callback: (tx: Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>) => Promise<T>,
    tenantIdOverride?: string,
  ): Promise<T> {
    const tenantId = tenantIdOverride || this.tenantContext.getTenantId();

    return this.$transaction(async (tx) => {
      // Set PostgreSQL session variable for RLS activation
      // SET LOCAL only applies within this transaction — cleared on commit/rollback
      await tx.$executeRawUnsafe(`SET LOCAL app.tenant_id = '${tenantId}'`);

      this.logger.debug(`RLS activated for tenant: ${tenantId}`);

      return callback(tx);
    });
  }

  // ===========================================================================
  // ADMIN TRANSACTION (bypasses RLS)
  // ===========================================================================
  // For administrative operations like tenant CRUD, health checks, etc.
  // MUST only be used for non-tenant-scoped operations.
  // ===========================================================================

  async withAdmin<T>(
    callback: (tx: Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>) => Promise<T>,
  ): Promise<T> {
    return this.$transaction(async (tx) => {
      this.logger.debug('Admin transaction — RLS bypassed');
      return callback(tx);
    });
  }
}
