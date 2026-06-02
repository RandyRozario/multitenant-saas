// =============================================================================
// Multi-Tenant SaaS — Database Module
// File: src/database/database.module.ts
// =============================================================================

import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { TenantContextService } from '../middleware/tenant-context.service';

@Global()
@Module({
  providers: [TenantContextService, PrismaService],
  exports:   [TenantContextService, PrismaService],
})
export class DatabaseModule {}
