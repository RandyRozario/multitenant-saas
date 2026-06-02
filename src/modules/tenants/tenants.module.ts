// =============================================================================
// Multi-Tenant SaaS — Tenants Module
// File: src/modules/tenants/tenants.module.ts
// =============================================================================

import { IsString, IsEnum, IsOptional, MinLength, Matches } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class RegisterTenantDto {
  @ApiProperty({ example: 'Acme Corporation' })
  @IsString()
  @MinLength(2)
  name: string;

  @ApiProperty({ example: 'acme-corp', description: 'URL-safe slug (lowercase, hyphens)' })
  @IsString()
  @Matches(/^[a-z0-9-]+$/, { message: 'Slug must be lowercase alphanumeric with hyphens only' })
  slug: string;

  @ApiPropertyOptional({ enum: ['STARTER', 'GROWTH', 'ENTERPRISE'], default: 'STARTER' })
  @IsOptional()
  @IsEnum(['STARTER', 'GROWTH', 'ENTERPRISE'])
  plan?: string;
}

import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class TenantsService {
  private readonly logger = new Logger(TenantsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async register(dto: RegisterTenantDto) {
    return this.prisma.withAdmin(async (tx) => {
      const existing = await tx.tenant.findFirst({
        where: { OR: [{ name: dto.name }, { slug: dto.slug }] },
      });

      if (existing) {
        throw new ConflictException(
          `Tenant name "${dto.name}" or slug "${dto.slug}" is already registered.`,
        );
      }

      const tenant = await tx.tenant.create({
        data: {
          name: dto.name,
          slug: dto.slug,
          plan: (dto.plan as any) || 'STARTER',
        },
      });

      this.logger.log(`New tenant registered: ${tenant.name} (${tenant.id})`);

      return {
        id:        tenant.id,
        name:      tenant.name,
        slug:      tenant.slug,
        plan:      tenant.plan,
        apiKey:    tenant.apiKey,
        createdAt: tenant.createdAt,
        message:
          'Tenant registered successfully. Store your X-Tenant-ID securely — it is required for all API requests.',
        xTenantId: tenant.id,
      };
    });
  }

  async findAll() {
    return this.prisma.withAdmin(async (tx) => {
      return tx.tenant.findMany({
        select: {
          id:        true,
          name:      true,
          slug:      true,
          plan:      true,
          isActive:  true,
          createdAt: true,
          _count: {
            select: { users: true, products: true, orders: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      });
    });
  }

  async findOne(id: string) {
    return this.prisma.withAdmin(async (tx) => {
      const tenant = await tx.tenant.findUnique({
        where: { id },
        select: {
          id:        true,
          name:      true,
          slug:      true,
          plan:      true,
          isActive:  true,
          createdAt: true,
          _count: {
            select: { users: true, products: true, orders: true },
          },
        },
      });

      if (!tenant) throw new NotFoundException(`Tenant ${id} not found.`);
      return tenant;
    });
  }
}

import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';

@ApiTags('Tenants')
@Controller('api/tenants')
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Post('register')
  @ApiOperation({
    summary:     'Register a new tenant',
    description: 'Public endpoint — no X-Tenant-ID required. Returns the tenant ID to use in future requests.',
  })
  @ApiResponse({ status: 201, description: 'Tenant registered — returns X-Tenant-ID' })
  @ApiResponse({ status: 409, description: 'Tenant name/slug already exists' })
  register(@Body() dto: RegisterTenantDto) {
    return this.tenantsService.register(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List all tenants (admin endpoint)' })
  findAll() {
    return this.tenantsService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get tenant by ID (admin endpoint)' })
  findOne(@Param('id') id: string) {
    return this.tenantsService.findOne(id);
  }
}

import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';

@Module({
  imports:     [DatabaseModule],
  controllers: [TenantsController],
  providers:   [TenantsService],
  exports:     [TenantsService],
})
export class TenantsModule {}
