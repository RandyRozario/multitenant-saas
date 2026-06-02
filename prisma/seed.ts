// =============================================================================
// Multi-Tenant SaaS — Database Seed
// File: prisma/seed.ts
// =============================================================================
// Creates two demo tenants (Acme Corp + Globex Inc) with users, products,
// and orders for testing tenant isolation.
// =============================================================================

import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('=== Multi-Tenant SaaS Database Seed ===\n');

  // ==========================================================================
  // TENANT A — Acme Corp
  // ==========================================================================
  const tenantA = await prisma.tenant.upsert({
    where: { slug: 'acme-corp' },
    update: {},
    create: {
      name:     'Acme Corporation',
      slug:     'acme-corp',
      plan:     'ENTERPRISE',
      isActive: true,
    },
  });
  console.log(`✅ Tenant A: ${tenantA.name} (${tenantA.id})`);

  // Users for Tenant A
  const userA1 = await prisma.user.upsert({
    where:  { tenantId_email: { tenantId: tenantA.id, email: 'alice@acme.com' } },
    update: {},
    create: {
      tenantId:     tenantA.id,
      email:        'alice@acme.com',
      name:         'Alice Johnson',
      role:         'OWNER',
      passwordHash: await bcrypt.hash('AlicePass123!', 12),
    },
  });
  console.log(`   👤 User A1: ${userA1.name} (${userA1.id})`);

  const userA2 = await prisma.user.upsert({
    where:  { tenantId_email: { tenantId: tenantA.id, email: 'bob@acme.com' } },
    update: {},
    create: {
      tenantId:     tenantA.id,
      email:        'bob@acme.com',
      name:         'Bob Smith',
      role:         'MEMBER',
      passwordHash: await bcrypt.hash('BobPass123!', 12),
    },
  });
  console.log(`   👤 User A2: ${userA2.name} (${userA2.id})`);

  // Products for Tenant A
  const productA1 = await prisma.product.upsert({
    where:  { tenantId_sku: { tenantId: tenantA.id, sku: 'ACME-001' } },
    update: {},
    create: {
      tenantId:    tenantA.id,
      name:        'Acme Widget Pro',
      description: 'Premium widget for enterprise use',
      price:       299.99,
      sku:         'ACME-001',
      stock:       500,
    },
  });
  console.log(`   📦 Product A1: ${productA1.name} (${productA1.id})`);

  const productA2 = await prisma.product.upsert({
    where:  { tenantId_sku: { tenantId: tenantA.id, sku: 'ACME-002' } },
    update: {},
    create: {
      tenantId:    tenantA.id,
      name:        'Acme Gadget Elite',
      description: 'Top-tier gadget solution',
      price:       599.99,
      sku:         'ACME-002',
      stock:       200,
    },
  });
  console.log(`   📦 Product A2: ${productA2.name} (${productA2.id})`);

  // Order for Tenant A
  const orderA = await prisma.order.create({
    data: {
      tenantId:    tenantA.id,
      userId:      userA1.id,
      status:      'CONFIRMED',
      totalAmount: 899.98,
      notes:       'Rush order for Q4',
      items: {
        create: [
          {
            tenantId:   tenantA.id,
            productId:  productA1.id,
            quantity:   2,
            unitPrice:  299.99,
            totalPrice: 599.98,
          },
          {
            tenantId:   tenantA.id,
            productId:  productA2.id,
            quantity:   1,
            unitPrice:  599.99,
            totalPrice: 599.99,
          },
        ],
      },
    },
  });
  console.log(`   🛒 Order A: ${orderA.id} ($${orderA.totalAmount})`);

  // ==========================================================================
  // TENANT B — Globex Inc
  // ==========================================================================
  const tenantB = await prisma.tenant.upsert({
    where: { slug: 'globex-inc' },
    update: {},
    create: {
      name:     'Globex Inc',
      slug:     'globex-inc',
      plan:     'GROWTH',
      isActive: true,
    },
  });
  console.log(`\n✅ Tenant B: ${tenantB.name} (${tenantB.id})`);

  // Users for Tenant B
  const userB1 = await prisma.user.upsert({
    where:  { tenantId_email: { tenantId: tenantB.id, email: 'carol@globex.com' } },
    update: {},
    create: {
      tenantId:     tenantB.id,
      email:        'carol@globex.com',
      name:         'Carol Williams',
      role:         'OWNER',
      passwordHash: await bcrypt.hash('CarolPass123!', 12),
    },
  });
  console.log(`   👤 User B1: ${userB1.name} (${userB1.id})`);

  const userB2 = await prisma.user.upsert({
    where:  { tenantId_email: { tenantId: tenantB.id, email: 'dave@globex.com' } },
    update: {},
    create: {
      tenantId:     tenantB.id,
      email:        'dave@globex.com',
      name:         'Dave Martinez',
      role:         'ADMIN',
      passwordHash: await bcrypt.hash('DavePass123!', 12),
    },
  });
  console.log(`   👤 User B2: ${userB2.name} (${userB2.id})`);

  // Products for Tenant B
  const productB1 = await prisma.product.upsert({
    where:  { tenantId_sku: { tenantId: tenantB.id, sku: 'GLOB-001' } },
    update: {},
    create: {
      tenantId:    tenantB.id,
      name:        'Globex System X',
      description: 'Advanced system for global operations',
      price:       1299.99,
      sku:         'GLOB-001',
      stock:       100,
    },
  });
  console.log(`   📦 Product B1: ${productB1.name} (${productB1.id})`);

  // Order for Tenant B
  const orderB = await prisma.order.create({
    data: {
      tenantId:    tenantB.id,
      userId:      userB1.id,
      status:      'PENDING',
      totalAmount: 1299.99,
      items: {
        create: [
          {
            tenantId:   tenantB.id,
            productId:  productB1.id,
            quantity:   1,
            unitPrice:  1299.99,
            totalPrice: 1299.99,
          },
        ],
      },
    },
  });
  console.log(`   🛒 Order B: ${orderB.id} ($${orderB.totalAmount})`);

  // ==========================================================================
  // SUMMARY
  // ==========================================================================
  console.log('\n=== Seed Complete ===\n');
  console.log('TENANT A — Acme Corporation:');
  console.log(`  Tenant ID:   ${tenantA.id}`);
  console.log(`  User A1 ID:  ${userA1.id}  (alice@acme.com)`);
  console.log(`  User A2 ID:  ${userA2.id}  (bob@acme.com)`);
  console.log(`  Product A1:  ${productA1.id}`);
  console.log(`  Product A2:  ${productA2.id}`);
  console.log(`  Order A:     ${orderA.id}`);

  console.log('\nTENANT B — Globex Inc:');
  console.log(`  Tenant ID:   ${tenantB.id}`);
  console.log(`  User B1 ID:  ${userB1.id}  (carol@globex.com)`);
  console.log(`  User B2 ID:  ${userB2.id}  (dave@globex.com)`);
  console.log(`  Product B1:  ${productB1.id}`);
  console.log(`  Order B:     ${orderB.id}`);

  console.log('\n⚠  Use these IDs in tenant_test.js to verify cross-tenant isolation');
}

main()
  .catch((e) => { console.error('Seed failed:', e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
