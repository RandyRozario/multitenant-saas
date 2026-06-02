// =============================================================================
// Multi-Tenant SaaS — App Module
// File: src/app.module.ts
// =============================================================================

import { Module, MiddlewareConsumer, NestModule, RequestMethod } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from './database/database.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { UsersModule } from './modules/users/users.module';
import { ProductsModule } from './modules/products/products.module';
import { TenantMiddleware } from './middleware/tenant.middleware';
import { PrismaService } from './database/prisma.service';
import { TenantContextService } from './middleware/tenant-context.service';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    TenantsModule,
    UsersModule,
    ProductsModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(TenantMiddleware)
      .exclude(
        { path: 'health',              method: RequestMethod.GET },
        { path: 'api/tenants/register', method: RequestMethod.POST },
        { path: 'api/tenants',         method: RequestMethod.GET },
        { path: 'api/tenants/:id',     method: RequestMethod.GET },
        { path: 'api-docs',            method: RequestMethod.ALL },
        { path: 'api-docs/(.*)',       method: RequestMethod.ALL },
      )
      .forRoutes('*');
  }
}
