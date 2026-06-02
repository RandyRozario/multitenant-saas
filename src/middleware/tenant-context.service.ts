// =============================================================================
// Multi-Tenant SaaS — Tenant Context Service
// File: src/middleware/tenant-context.service.ts
// =============================================================================
// Uses Node.js AsyncLocalStorage to propagate tenant context through
// the entire async call chain without passing it explicitly.
// This is the thread-local equivalent for Node.js async code.
// =============================================================================

import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';

export interface TenantContext {
  id:       string;
  name:     string;
  slug:     string;
  plan:     string;
  isActive: boolean;
}

@Injectable()
export class TenantContextService {
  private readonly storage = new AsyncLocalStorage<TenantContext>();

  setTenant(tenant: TenantContext): void {
    // Run the rest of the request inside the async context with tenant data
    this.storage.enterWith(tenant);
  }

  getTenant(): TenantContext {
    const tenant = this.storage.getStore();
    if (!tenant) {
      throw new Error(
        'Tenant context not initialized. ' +
          'Ensure TenantMiddleware runs before this service is called.',
      );
    }
    return tenant;
  }

  getTenantId(): string {
    return this.getTenant().id;
  }

  getTenantOrNull(): TenantContext | null {
    return this.storage.getStore() || null;
  }
}
