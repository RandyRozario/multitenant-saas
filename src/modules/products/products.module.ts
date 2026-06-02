// =============================================================================
// Multi-Tenant SaaS — Products Module
// File: src/modules/products/products.controller.ts + service + dto
// =============================================================================

// ── DTOs ──────────────────────────────────────────────────────────────────────

import {
  IsString,
  IsNumber,
  IsOptional,
  IsBoolean,
  MinLength,
  Min,
  IsPositive,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class CreateProductDto {
  @ApiProperty({ example: 'Enterprise Widget Pro' })
  @IsString()
  @MinLength(1)
  name: string;

  @ApiPropertyOptional({ example: 'Premium widget for enterprise deployments' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ example: 299.99 })
  @IsNumber()
  @IsPositive()
  @Type(() => Number)
  price: number;

  @ApiProperty({ example: 'WIDGET-PRO-001' })
  @IsString()
  @MinLength(1)
  sku: string;

  @ApiPropertyOptional({ example: 500 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  stock?: number;
}

export class UpdateProductDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @IsPositive()
  @Type(() => Number)
  price?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  stock?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// ── Service ───────────────────────────────────────────────────────────────────

import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { TenantContextService } from '../../middleware/tenant-context.service';

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  // ===========================================================================
  // LIST PRODUCTS
  // All queries go through withTenant() which sets RLS before execution.
  // Even if a malicious actor crafts a different tenantId in the query,
  // the RLS policy at the database level will block it.
  // ===========================================================================
  async findAll(page = 1, limit = 20) {
    const tenantId = this.tenantContext.getTenantId();
    const skip = (page - 1) * limit;

    return this.prisma.withTenant(async (tx) => {
      const [products, total] = await Promise.all([
        tx.product.findMany({
          where: { tenantId, isActive: true },
          skip,
          take: limit,
          orderBy: { createdAt: 'desc' },
        }),
        tx.product.count({ where: { tenantId, isActive: true } }),
      ]);

      return {
        data: products,
        meta: { page, limit, total, pages: Math.ceil(total / limit) },
      };
    });
  }

  // ===========================================================================
  // GET SINGLE PRODUCT BY ID
  // Critical: tenant_id is ALWAYS included in the where clause.
  // A request for product ID "xyz" from Tenant A will NOT find Tenant B's
  // product with the same ID — the WHERE clause enforces this at ORM level,
  // and RLS enforces it at database level.
  // ===========================================================================
  async findOne(id: string) {
    const tenantId = this.tenantContext.getTenantId();

    return this.prisma.withTenant(async (tx) => {
      const product = await tx.product.findFirst({
        where: {
          id,
          tenantId, // MANDATORY — never find by ID alone
        },
      });

      if (!product) {
        throw new NotFoundException(
          `Product ${id} not found. ` +
            'The requested resource does not exist or does not belong to your tenant.',
        );
      }

      return product;
    });
  }

  async create(dto: CreateProductDto) {
    const tenantId = this.tenantContext.getTenantId();

    return this.prisma.withTenant(async (tx) => {
      // Check SKU uniqueness within this tenant
      const existing = await tx.product.findFirst({
        where: { tenantId, sku: dto.sku },
      });

      if (existing) {
        throw new ConflictException(
          `SKU "${dto.sku}" already exists in your product catalog.`,
        );
      }

      const product = await tx.product.create({
        data: {
          tenantId,
          name:        dto.name,
          description: dto.description,
          price:       dto.price,
          sku:         dto.sku,
          stock:       dto.stock ?? 0,
        },
      });

      this.logger.log(
        `Product created: ${product.id} (${product.name}) for tenant ${tenantId}`,
      );
      return product;
    });
  }

  async update(id: string, dto: UpdateProductDto) {
    const tenantId = this.tenantContext.getTenantId();

    return this.prisma.withTenant(async (tx) => {
      // Verify product belongs to this tenant before updating
      const existing = await tx.product.findFirst({
        where: { id, tenantId },
      });

      if (!existing) {
        throw new NotFoundException(
          `Product ${id} not found or does not belong to your tenant.`,
        );
      }

      return tx.product.update({
        where: { id },
        data:  dto,
      });
    });
  }

  async remove(id: string) {
    const tenantId = this.tenantContext.getTenantId();

    return this.prisma.withTenant(async (tx) => {
      const existing = await tx.product.findFirst({
        where: { id, tenantId },
      });

      if (!existing) {
        throw new NotFoundException(
          `Product ${id} not found or does not belong to your tenant.`,
        );
      }

      // Soft delete — preserve audit trail
      return tx.product.update({
        where: { id },
        data:  { isActive: false },
      });
    });
  }
}

// ── Controller ────────────────────────────────────────────────────────────────

import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  ParseIntPipe,
  DefaultValuePipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiHeader,
  ApiParam,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';

@ApiTags('Products')
@ApiHeader({
  name:        'X-Tenant-ID',
  description: 'Tenant UUID — required for all requests',
  required:    true,
})
@Controller('api/products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  @ApiOperation({ summary: 'List all products for the authenticated tenant' })
  @ApiQuery({ name: 'page',  type: Number, required: false })
  @ApiQuery({ name: 'limit', type: Number, required: false })
  @ApiResponse({ status: 200, description: 'Tenant-scoped product list' })
  @ApiResponse({ status: 400, description: 'Missing X-Tenant-ID header' })
  @ApiResponse({ status: 401, description: 'Unknown tenant' })
  findAll(
    @Query('page',  new DefaultValuePipe(1),  ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ) {
    return this.productsService.findAll(page, limit);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single product by ID (tenant-scoped)' })
  @ApiParam({ name: 'id', description: 'Product UUID' })
  @ApiResponse({ status: 200, description: 'Product found' })
  @ApiResponse({ status: 404, description: 'Product not found (wrong tenant or missing)' })
  findOne(@Param('id') id: string) {
    return this.productsService.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new product for the authenticated tenant' })
  @ApiResponse({ status: 201, description: 'Product created' })
  @ApiResponse({ status: 409, description: 'SKU already exists' })
  create(@Body() dto: CreateProductDto) {
    return this.productsService.create(dto);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a product (tenant-scoped)' })
  update(@Param('id') id: string, @Body() dto: UpdateProductDto) {
    return this.productsService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft-delete a product (tenant-scoped)' })
  remove(@Param('id') id: string) {
    return this.productsService.remove(id);
  }
}

// ── Module ────────────────────────────────────────────────────────────────────

import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';

@Module({
  imports:     [DatabaseModule],
  controllers: [ProductsController],
  providers:   [ProductsService],
  exports:     [ProductsService],
})
export class ProductsModule {}
