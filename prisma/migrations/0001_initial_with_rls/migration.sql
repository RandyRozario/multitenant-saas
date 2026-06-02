-- =============================================================================
-- Multi-Tenant SaaS — Initial Migration with Row-Level Security
-- File: prisma/migrations/0001_initial_with_rls/migration.sql
-- =============================================================================
-- This migration:
--   1. Creates all tables with tenant_id isolation columns
--   2. Enables PostgreSQL Row-Level Security on all tenant-scoped tables
--   3. Defines RLS policies enforcing tenant_id = current_setting('app.tenant_id')
--   4. Creates a dedicated 'app_user' role with restricted permissions
-- =============================================================================

-- CreateEnum
CREATE TYPE "Plan" AS ENUM ('STARTER', 'GROWTH', 'ENTERPRISE');
CREATE TYPE "UserRole" AS ENUM ('OWNER', 'ADMIN', 'MEMBER', 'READONLY');
CREATE TYPE "OrderStatus" AS ENUM ('PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED');

-- =============================================================================
-- CREATE TABLES
-- =============================================================================

CREATE TABLE "tenants" (
    "id"        UUID NOT NULL DEFAULT gen_random_uuid(),
    "name"      TEXT NOT NULL,
    "slug"      TEXT NOT NULL,
    "plan"      "Plan" NOT NULL DEFAULT 'STARTER',
    "isActive"  BOOLEAN NOT NULL DEFAULT true,
    "apiKey"    UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "users" (
    "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenantId"     UUID NOT NULL,
    "email"        TEXT NOT NULL,
    "name"         TEXT NOT NULL,
    "role"         "UserRole" NOT NULL DEFAULT 'MEMBER',
    "passwordHash" TEXT NOT NULL,
    "isActive"     BOOLEAN NOT NULL DEFAULT true,
    "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"    TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "products" (
    "id"          UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenantId"    UUID NOT NULL,
    "name"        TEXT NOT NULL,
    "description" TEXT,
    "price"       DECIMAL(10,2) NOT NULL,
    "sku"         TEXT NOT NULL,
    "stock"       INTEGER NOT NULL DEFAULT 0,
    "isActive"    BOOLEAN NOT NULL DEFAULT true,
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"   TIMESTAMP(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "orders" (
    "id"          UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenantId"    UUID NOT NULL,
    "userId"      UUID NOT NULL,
    "status"      "OrderStatus" NOT NULL DEFAULT 'PENDING',
    "totalAmount" DECIMAL(10,2) NOT NULL,
    "notes"       TEXT,
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"   TIMESTAMP(3) NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "order_items" (
    "id"         UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenantId"   UUID NOT NULL,
    "orderId"    UUID NOT NULL,
    "productId"  UUID NOT NULL,
    "quantity"   INTEGER NOT NULL,
    "unitPrice"  DECIMAL(10,2) NOT NULL,
    "totalPrice" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "audit_logs" (
    "id"         UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenantId"   UUID NOT NULL,
    "action"     TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId"   TEXT,
    "actorId"    TEXT,
    "ipAddress"  TEXT,
    "userAgent"  TEXT,
    "metadata"   JSONB,
    "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- =============================================================================
-- UNIQUE CONSTRAINTS
-- =============================================================================

CREATE UNIQUE INDEX "tenants_name_key"   ON "tenants"("name");
CREATE UNIQUE INDEX "tenants_slug_key"   ON "tenants"("slug");
CREATE UNIQUE INDEX "tenants_apiKey_key" ON "tenants"("apiKey");
CREATE UNIQUE INDEX "users_tenantId_email_key" ON "users"("tenantId", "email");
CREATE UNIQUE INDEX "products_tenantId_sku_key" ON "products"("tenantId", "sku");

-- =============================================================================
-- INDEXES FOR QUERY PERFORMANCE ON tenant_id
-- =============================================================================

CREATE INDEX "users_tenantId_idx"      ON "users"("tenantId");
CREATE INDEX "products_tenantId_idx"   ON "products"("tenantId");
CREATE INDEX "orders_tenantId_idx"     ON "orders"("tenantId");
CREATE INDEX "orders_tenantId_userId_idx" ON "orders"("tenantId", "userId");
CREATE INDEX "order_items_tenantId_idx" ON "order_items"("tenantId");
CREATE INDEX "order_items_orderId_idx" ON "order_items"("orderId");
CREATE INDEX "audit_logs_tenantId_idx" ON "audit_logs"("tenantId");
CREATE INDEX "audit_logs_tenantId_entityType_idx" ON "audit_logs"("tenantId", "entityType");

-- =============================================================================
-- FOREIGN KEY CONSTRAINTS
-- =============================================================================

ALTER TABLE "users"       ADD CONSTRAINT "users_tenantId_fkey"      FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "products"    ADD CONSTRAINT "products_tenantId_fkey"    FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "orders"      ADD CONSTRAINT "orders_tenantId_fkey"      FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "orders"      ADD CONSTRAINT "orders_userId_fkey"        FOREIGN KEY ("userId")   REFERENCES "users"("id")   ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_orderId_fkey"  FOREIGN KEY ("orderId")  REFERENCES "orders"("id")  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "audit_logs"  ADD CONSTRAINT "audit_logs_tenantId_fkey"  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- =============================================================================
-- POSTGRESQL ROW-LEVEL SECURITY (RLS)
-- =============================================================================
-- RLS is the database-enforced second layer of isolation.
-- Even if application middleware is bypassed, the database itself
-- will refuse to return rows where tenant_id does not match
-- the session-level setting app.tenant_id.
--
-- The app sets: SET LOCAL app.tenant_id = '<uuid>';
-- before every query in a transaction.
-- =============================================================================

-- Enable RLS on all tenant-scoped tables
ALTER TABLE "users"       ENABLE ROW LEVEL SECURITY;
ALTER TABLE "products"    ENABLE ROW LEVEL SECURITY;
ALTER TABLE "orders"      ENABLE ROW LEVEL SECURITY;
ALTER TABLE "order_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_logs"  ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- RLS POLICIES — users table
-- =============================================================================
-- SELECT: only return rows where tenant_id matches session setting
CREATE POLICY "users_tenant_isolation_select" ON "users"
    FOR SELECT
    USING ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE));

-- INSERT: only allow inserting rows for the current tenant
CREATE POLICY "users_tenant_isolation_insert" ON "users"
    FOR INSERT
    WITH CHECK ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE));

-- UPDATE: only allow updating rows owned by current tenant
CREATE POLICY "users_tenant_isolation_update" ON "users"
    FOR UPDATE
    USING ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE))
    WITH CHECK ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE));

-- DELETE: only allow deleting rows owned by current tenant
CREATE POLICY "users_tenant_isolation_delete" ON "users"
    FOR DELETE
    USING ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE));

-- =============================================================================
-- RLS POLICIES — products table
-- =============================================================================
CREATE POLICY "products_tenant_isolation_select" ON "products"
    FOR SELECT
    USING ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE));

CREATE POLICY "products_tenant_isolation_insert" ON "products"
    FOR INSERT
    WITH CHECK ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE));

CREATE POLICY "products_tenant_isolation_update" ON "products"
    FOR UPDATE
    USING ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE))
    WITH CHECK ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE));

CREATE POLICY "products_tenant_isolation_delete" ON "products"
    FOR DELETE
    USING ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE));

-- =============================================================================
-- RLS POLICIES — orders table
-- =============================================================================
CREATE POLICY "orders_tenant_isolation_select" ON "orders"
    FOR SELECT
    USING ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE));

CREATE POLICY "orders_tenant_isolation_insert" ON "orders"
    FOR INSERT
    WITH CHECK ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE));

CREATE POLICY "orders_tenant_isolation_update" ON "orders"
    FOR UPDATE
    USING ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE))
    WITH CHECK ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE));

CREATE POLICY "orders_tenant_isolation_delete" ON "orders"
    FOR DELETE
    USING ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE));

-- =============================================================================
-- RLS POLICIES — order_items table
-- =============================================================================
CREATE POLICY "order_items_tenant_isolation_select" ON "order_items"
    FOR SELECT
    USING ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE));

CREATE POLICY "order_items_tenant_isolation_insert" ON "order_items"
    FOR INSERT
    WITH CHECK ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE));

CREATE POLICY "order_items_tenant_isolation_update" ON "order_items"
    FOR UPDATE
    USING ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE))
    WITH CHECK ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE));

CREATE POLICY "order_items_tenant_isolation_delete" ON "order_items"
    FOR DELETE
    USING ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE));

-- =============================================================================
-- RLS POLICIES — audit_logs table
-- =============================================================================
CREATE POLICY "audit_logs_tenant_isolation_select" ON "audit_logs"
    FOR SELECT
    USING ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE));

CREATE POLICY "audit_logs_tenant_isolation_insert" ON "audit_logs"
    FOR INSERT
    WITH CHECK ("tenantId"::TEXT = current_setting('app.tenant_id', TRUE));

-- Audit logs are append-only — no UPDATE or DELETE policies

-- =============================================================================
-- APPLICATION DATABASE ROLE
-- =============================================================================
-- The application connects as 'app_user' which has DML rights but not
-- DDL rights. This role is subject to RLS policies.
-- The 'saas_admin' role is used by Prisma migrations only and BYPASSES RLS.
-- =============================================================================

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_user') THEN
        CREATE ROLE app_user WITH LOGIN PASSWORD 'app_password_secure_2024';
    END IF;
END
$$;

-- Grant table permissions to app_user
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO app_user;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO app_user;

-- app_user CANNOT bypass RLS (no BYPASSRLS privilege)
-- This is the critical security constraint

-- The migration owner (postgres / saas_admin) BYPASSES RLS for migrations
-- Application runtime uses app_user which is subject to all RLS policies
