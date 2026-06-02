// =============================================================================
// Multi-Tenant SaaS — Users Module
// File: src/modules/users/users.module.ts
// =============================================================================

import { IsString, IsEmail, IsOptional, IsEnum, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateUserDto {
  @ApiProperty({ example: 'jane@company.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'Jane Doe' })
  @IsString()
  @MinLength(2)
  name: string;

  @ApiProperty({ example: 'SecurePass123!' })
  @IsString()
  @MinLength(8)
  password: string;

  @ApiPropertyOptional({ enum: ['OWNER', 'ADMIN', 'MEMBER', 'READONLY'], default: 'MEMBER' })
  @IsOptional()
  @IsEnum(['OWNER', 'ADMIN', 'MEMBER', 'READONLY'])
  role?: string;
}

export class UpdateUserDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ enum: ['OWNER', 'ADMIN', 'MEMBER', 'READONLY'] })
  @IsOptional()
  @IsEnum(['OWNER', 'ADMIN', 'MEMBER', 'READONLY'])
  role?: string;
}

import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { TenantContextService } from '../../middleware/tenant-context.service';
import * as bcrypt from 'bcryptjs';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async findAll(page = 1, limit = 20) {
    const tenantId = this.tenantContext.getTenantId();
    const skip = (page - 1) * limit;

    return this.prisma.withTenant(async (tx) => {
      const [users, total] = await Promise.all([
        tx.user.findMany({
          where:   { tenantId },
          skip,
          take:    limit,
          select: {
            id:        true,
            tenantId:  true,
            email:     true,
            name:      true,
            role:      true,
            isActive:  true,
            createdAt: true,
            updatedAt: true,
            // Never return passwordHash
          },
          orderBy: { createdAt: 'desc' },
        }),
        tx.user.count({ where: { tenantId } }),
      ]);

      return {
        data: users,
        meta: { page, limit, total, pages: Math.ceil(total / limit) },
      };
    });
  }

  async findOne(id: string) {
    const tenantId = this.tenantContext.getTenantId();

    return this.prisma.withTenant(async (tx) => {
      const user = await tx.user.findFirst({
        where: { id, tenantId },
        select: {
          id:        true,
          tenantId:  true,
          email:     true,
          name:      true,
          role:      true,
          isActive:  true,
          createdAt: true,
          updatedAt: true,
        },
      });

      if (!user) {
        throw new NotFoundException(
          `User ${id} not found or does not belong to your tenant.`,
        );
      }

      return user;
    });
  }

  async create(dto: CreateUserDto) {
    const tenantId = this.tenantContext.getTenantId();

    return this.prisma.withTenant(async (tx) => {
      const existing = await tx.user.findFirst({
        where: { tenantId, email: dto.email },
      });

      if (existing) {
        throw new ConflictException(
          `Email "${dto.email}" is already registered in your organization.`,
        );
      }

      const passwordHash = await bcrypt.hash(dto.password, 12);

      const user = await tx.user.create({
        data: {
          tenantId,
          email:        dto.email,
          name:         dto.name,
          role:         (dto.role as any) || 'MEMBER',
          passwordHash,
        },
        select: {
          id:        true,
          tenantId:  true,
          email:     true,
          name:      true,
          role:      true,
          isActive:  true,
          createdAt: true,
        },
      });

      this.logger.log(`User created: ${user.id} (${user.email}) for tenant ${tenantId}`);
      return user;
    });
  }

  async update(id: string, dto: UpdateUserDto) {
    const tenantId = this.tenantContext.getTenantId();

    return this.prisma.withTenant(async (tx) => {
      const existing = await tx.user.findFirst({ where: { id, tenantId } });

      if (!existing) {
        throw new NotFoundException(
          `User ${id} not found or does not belong to your tenant.`,
        );
      }

      return tx.user.update({
        where: { id },
        data:  dto,
        select: { id: true, email: true, name: true, role: true, updatedAt: true },
      });
    });
  }

  async remove(id: string) {
    const tenantId = this.tenantContext.getTenantId();

    return this.prisma.withTenant(async (tx) => {
      const existing = await tx.user.findFirst({ where: { id, tenantId } });
      if (!existing) {
        throw new NotFoundException(`User ${id} not found or does not belong to your tenant.`);
      }
      return tx.user.update({
        where: { id },
        data:  { isActive: false },
        select: { id: true, isActive: true },
      });
    });
  }
}

import {
  Controller, Get, Post, Put, Delete, Body, Param,
  Query, HttpCode, HttpStatus, ParseIntPipe, DefaultValuePipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiHeader, ApiParam, ApiResponse } from '@nestjs/swagger';

@ApiTags('Users')
@ApiHeader({ name: 'X-Tenant-ID', description: 'Tenant UUID', required: true })
@Controller('api/users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'List all users for the authenticated tenant' })
  findAll(
    @Query('page',  new DefaultValuePipe(1),  ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ) {
    return this.usersService.findAll(page, limit);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get user by ID (tenant-scoped — cross-tenant access blocked)' })
  @ApiParam({ name: 'id', description: 'User UUID' })
  @ApiResponse({ status: 404, description: 'User not found (cross-tenant breach attempt returns 404)' })
  findOne(@Param('id') id: string) {
    return this.usersService.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create user within tenant scope' })
  create(@Body() dto: CreateUserDto) {
    return this.usersService.create(dto);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update user (tenant-scoped)' })
  update(@Param('id') id: string, @Body() dto: UpdateUserDto) {
    return this.usersService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Deactivate user (tenant-scoped)' })
  remove(@Param('id') id: string) {
    return this.usersService.remove(id);
  }
}

import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';

@Module({
  imports:     [DatabaseModule],
  controllers: [UsersController],
  providers:   [UsersService],
  exports:     [UsersService],
})
export class UsersModule {}
