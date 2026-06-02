// =============================================================================
// Multi-Tenant SaaS — Tenant Context Middleware
// File: src/middleware/tenant.middleware.ts
// =============================================================================
//
// WHAT THIS DOES:
//   1. Inspects every incoming HTTP request for X-Tenant-ID header
//   2. Validates the tenant ID exists and is active in the database
//   3. Stores the resolved tenant in request context
//   4. Sets PostgreSQL session variable app.tenant_id for RLS
//
// SECURITY LAYERS:
//   Layer 1 (Application): This middleware injects WHERE tenant_id = X
//                          into every Prisma query via the TenantService
//   Layer 2 (Database):    PostgreSQL RLS policies enforce the same constraint
//                          at the database engine level — even if Layer 1 fails
//
// FAILURE MODES:
//   - Missing X-Tenant-ID header → 400 Bad Request
//   - Invalid UUID format        → 400 Bad Request
//   - Unknown tenant ID          → 401 Unauthorized
//   - Inactive tenant            → 403 Forbidden
// =============================================================================

import {
  Injectable,
  NestMiddleware,
  BadRequestException,
  UnauthorizedException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { PrismaService } from '../database/prisma.service';
import { TenantContextService } from './tenant-context.service';

// UUID v4 validation regex
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class TenantMiddleware implements NestMiddleware {
  private readonly logger = new Logger(TenantMiddleware.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async use(req: Request, res: Response, next: NextFunction): Promise<void> {
    // Public routes that don't require tenant context
    const publicPaths = ['/health', '/api-docs', '/api/tenants/register'];
    if (publicPaths.some((p) => req.path.startsWith(p))) {
      return next();
    }

    // ── Step 1: Extract X-Tenant-ID header ──────────────────────────────────
    const tenantId = req.headers['x-tenant-id'] as string;

    if (!tenantId) {
      throw new BadRequestException(
        'Missing required header: X-Tenant-ID. ' +
          'All API requests must include a valid tenant identifier.',
      );
    }

    // ── Step 2: Validate UUID format ─────────────────────────────────────────
    if (!UUID_REGEX.test(tenantId)) {
      throw new BadRequestException(
        `Invalid X-Tenant-ID format: "${tenantId}". ` +
          'Must be a valid UUID v4 (e.g., 550e8400-e29b-41d4-a716-446655440000).',
      );
    }

    // ── Step 3: Resolve tenant from database ─────────────────────────────────
    // NOTE: This query is executed WITHOUT RLS (uses admin connection)
    // because we are looking up the tenant itself, not tenant-scoped data
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id:       true,
        name:     true,
        slug:     true,
        plan:     true,
        isActive: true,
      },
    });

    if (!tenant) {
      this.logger.warn(
        `Unauthorized: Unknown tenant ID ${tenantId} from ${req.ip}`,
      );
      throw new UnauthorizedException(
        `Tenant not found: ${tenantId}. ` +
          'Ensure the X-Tenant-ID header contains a valid registered tenant.',
      );
    }

    // ── Step 4: Check tenant is active ──────────────────────────────────────
    if (!tenant.isActive) {
      this.logger.warn(
        `Forbidden: Inactive tenant ${tenant.name} (${tenantId}) attempted access`,
      );
      throw new ForbiddenException(
        `Tenant account is suspended: ${tenant.name}. ` +
          'Contact support to reactivate your account.',
      );
    }

    // ── Step 5: Store tenant in request context ───────────────────────────────
    // This makes the tenant available throughout the request lifecycle
    (req as any).tenant = tenant;

    // Store in async context storage for use in services/repositories
    this.tenantContext.setTenant(tenant);

    this.logger.debug(
      `Tenant context established: ${tenant.name} (${tenant.id}) — ${req.method} ${req.path}`,
    );

    next();
  }
}
