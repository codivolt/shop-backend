import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { WarehousesService } from './warehouses.service';
import { Warehouse } from './warehouse.entity';
import { WarehouseProduct } from './warehouse-product.entity';
import { CreateWarehouseDto, UpdateWarehouseDto } from './dto/warehouse.dto';
import { WarehouseQueryDto } from './dto/warehouse-query.dto';
import {
  AddWarehouseProductsDto,
  UpdateWarehouseProductDto,
} from './dto/warehouse-product.dto';
import { PaginatedResponse } from '../../common/dto/pagination.dto';
import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { UserRole } from '../users/users.entity';
import { PERMISSIONS } from '../auth/constants';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/users.entity';
import { resolveStoreScope } from '../../common/utils/store.util';

@ApiTags('انبارها')
@ApiBearerAuth('access-token')
@Controller('warehouses')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Roles(UserRole.ADMIN)
export class WarehousesController {
  constructor(private readonly warehousesService: WarehousesService) {}

  @Post()
  @ApiOperation({ summary: 'ایجاد انبار جدید' })
  @ApiBody({ type: CreateWarehouseDto })
  @ApiResponse({ status: 201, description: 'انبار ایجاد شد', type: Warehouse })
  @Permissions(PERMISSIONS.PRODUCTS_CREATE)
  async create(
    @Body() dto: CreateWarehouseDto,
    @CurrentUser() user: User,
    @Headers('x-store-id') storeHeader?: string,
  ): Promise<Warehouse> {
    return this.warehousesService.create(
      dto,
      resolveStoreScope(user, storeHeader),
    );
  }

  @Get()
  @ApiOperation({ summary: 'لیست انبارها' })
  @ApiPaginatedResponse(Warehouse)
  @Permissions(PERMISSIONS.PRODUCTS_VIEW)
  async findAll(
    @Query() query: WarehouseQueryDto,
    @CurrentUser() user: User,
    @Headers('x-store-id') storeHeader?: string,
  ): Promise<PaginatedResponse<Warehouse>> {
    return this.warehousesService.findAll(
      query,
      resolveStoreScope(user, storeHeader),
    );
  }

  @Get(':id/products')
  @ApiOperation({ summary: 'محصولات یک انبار' })
  @ApiParam({ name: 'id', description: 'شناسه انبار' })
  @ApiPaginatedResponse(WarehouseProduct)
  @Permissions(PERMISSIONS.PRODUCTS_VIEW)
  async getProducts(
    @Param('id') id: string,
    @Query() query: WarehouseQueryDto,
    @CurrentUser() user: User,
    @Headers('x-store-id') storeHeader?: string,
  ): Promise<PaginatedResponse<WarehouseProduct>> {
    return this.warehousesService.getProducts(
      id,
      query,
      resolveStoreScope(user, storeHeader),
    );
  }

  @Post(':id/products')
  @ApiOperation({ summary: 'افزودن محصولات به انبار' })
  @ApiParam({ name: 'id', description: 'شناسه انبار' })
  @ApiBody({ type: AddWarehouseProductsDto })
  @ApiResponse({ status: 201, description: 'محصولات به انبار اضافه شدند' })
  @Permissions(PERMISSIONS.PRODUCTS_UPDATE)
  async addProducts(
    @Param('id') id: string,
    @Body() dto: AddWarehouseProductsDto,
    @CurrentUser() user: User,
    @Headers('x-store-id') storeHeader?: string,
  ): Promise<WarehouseProduct[]> {
    return this.warehousesService.addProducts(
      id,
      dto,
      resolveStoreScope(user, storeHeader),
    );
  }

  @Put(':id/products/:productId')
  @ApiOperation({ summary: 'بروزرسانی تعداد محصول در انبار' })
  @ApiParam({ name: 'id', description: 'شناسه انبار' })
  @ApiParam({ name: 'productId', description: 'شناسه محصول' })
  @ApiBody({ type: UpdateWarehouseProductDto })
  @Permissions(PERMISSIONS.PRODUCTS_UPDATE)
  async updateProduct(
    @Param('id') id: string,
    @Param('productId') productId: string,
    @Body() dto: UpdateWarehouseProductDto,
    @CurrentUser() user: User,
    @Headers('x-store-id') storeHeader?: string,
  ): Promise<WarehouseProduct> {
    return this.warehousesService.updateProductQuantity(
      id,
      productId,
      dto,
      resolveStoreScope(user, storeHeader),
    );
  }

  @Delete(':id/products/:productId')
  @ApiOperation({ summary: 'حذف محصول از انبار' })
  @ApiParam({ name: 'id', description: 'شناسه انبار' })
  @ApiParam({ name: 'productId', description: 'شناسه محصول' })
  @Permissions(PERMISSIONS.PRODUCTS_UPDATE)
  async removeProduct(
    @Param('id') id: string,
    @Param('productId') productId: string,
    @CurrentUser() user: User,
    @Headers('x-store-id') storeHeader?: string,
  ): Promise<void> {
    return this.warehousesService.removeProduct(
      id,
      productId,
      resolveStoreScope(user, storeHeader),
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'جزئیات یک انبار' })
  @ApiParam({ name: 'id', description: 'شناسه انبار' })
  @ApiResponse({ status: 200, description: 'جزئیات انبار', type: Warehouse })
  @Permissions(PERMISSIONS.PRODUCTS_VIEW)
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user: User,
    @Headers('x-store-id') storeHeader?: string,
  ): Promise<Warehouse> {
    return this.warehousesService.findOne(
      id,
      resolveStoreScope(user, storeHeader),
    );
  }

  @Put(':id')
  @ApiOperation({ summary: 'بروزرسانی انبار' })
  @ApiParam({ name: 'id', description: 'شناسه انبار' })
  @ApiBody({ type: UpdateWarehouseDto })
  @ApiResponse({ status: 200, description: 'انبار بروزرسانی شد', type: Warehouse })
  @Permissions(PERMISSIONS.PRODUCTS_UPDATE)
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateWarehouseDto,
    @CurrentUser() user: User,
    @Headers('x-store-id') storeHeader?: string,
  ): Promise<Warehouse> {
    return this.warehousesService.update(
      id,
      dto,
      resolveStoreScope(user, storeHeader),
    );
  }

  @Delete(':id')
  @ApiOperation({ summary: 'حذف انبار' })
  @ApiParam({ name: 'id', description: 'شناسه انبار' })
  @ApiResponse({ status: 200, description: 'انبار حذف شد' })
  @Permissions(PERMISSIONS.PRODUCTS_DELETE)
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: User,
    @Headers('x-store-id') storeHeader?: string,
  ): Promise<void> {
    return this.warehousesService.remove(
      id,
      resolveStoreScope(user, storeHeader),
    );
  }
}
