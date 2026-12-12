import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Brackets,
  DataSource,
  In,
  Repository,
} from 'typeorm';
import { Product } from '../products/product.entity';
import { WarehouseProduct } from './warehouse-product.entity';
import { Warehouse } from './warehouse.entity';
import { Store } from '../stores/store.entity';
import { CreateWarehouseDto, UpdateWarehouseDto } from './dto/warehouse.dto';
import { WarehouseQueryDto } from './dto/warehouse-query.dto';
import {
  AddWarehouseProductsDto,
  UpdateWarehouseProductDto,
} from './dto/warehouse-product.dto';
import { PaginatedResponse } from '../../common/dto/pagination.dto';
import {
  buildPaginatedResponse,
  resolvePagination,
} from '../../common/utils/pagination.util';

export interface WarehouseStats {
  productCount: number;
  totalQuantity: number;
}

export type WarehouseWithStats = Warehouse & WarehouseStats;

@Injectable()
export class WarehousesService {
  constructor(
    @InjectRepository(Warehouse)
    private readonly warehousesRepository: Repository<Warehouse>,
    @InjectRepository(WarehouseProduct)
    private readonly warehouseProductsRepository: Repository<WarehouseProduct>,
    @InjectRepository(Product)
    private readonly productsRepository: Repository<Product>,
    @InjectRepository(Store)
    private readonly storesRepository: Repository<Store>,
    private readonly dataSource: DataSource,
  ) {}

  async create(
    dto: CreateWarehouseDto,
    storeId?: string | null,
  ): Promise<Warehouse> {
    const name = dto.name.trim();
    if (!name) {
      throw new BadRequestException('نام انبار الزامی است');
    }
    await this.assertNameAvailable(name);

    const warehouse = this.warehousesRepository.create({
      storeId: await this.resolveStoreId(storeId),
      name,
      address: dto.address?.trim() || null,
      description: dto.description?.trim() || null,
      isActive: dto.isActive ?? true,
    });

    return this.warehousesRepository.save(warehouse);
  }

  async findAll(
    query: WarehouseQueryDto,
    storeId?: string | null,
  ): Promise<PaginatedResponse<WarehouseWithStats>> {
    const pagination = resolvePagination(query);
    const qb = this.warehousesRepository.createQueryBuilder('warehouse');

    if (storeId) {
      qb.andWhere('warehouse.storeId = :storeId', { storeId });
    }

    if (query.isActive !== undefined) {
      qb.andWhere('warehouse.isActive = :isActive', {
        isActive: query.isActive,
      });
    }

    const search = query.search?.trim();
    if (search) {
      qb.andWhere(
        new Brackets((where) => {
          where
            .where('warehouse.name LIKE :search', { search: `%${search}%` })
            .orWhere('warehouse.address LIKE :search', {
              search: `%${search}%`,
            });
        }),
      );
    }

    const [warehouses, total] = await qb
      .orderBy('warehouse.createdAt', 'DESC')
      .skip(pagination.skip)
      .take(pagination.limit)
      .getManyAndCount();

    const stats = await this.getStats(warehouses.map((item) => item.id));
    const data = warehouses.map((warehouse) => ({
      ...warehouse,
      productCount: stats.get(warehouse.id)?.productCount ?? 0,
      totalQuantity: stats.get(warehouse.id)?.totalQuantity ?? 0,
    }));

    return buildPaginatedResponse(data, total, pagination);
  }

  async findOne(
    id: string,
    storeId?: string | null,
  ): Promise<WarehouseWithStats> {
    const warehouse = await this.findWarehouse(id, storeId);
    const stats = await this.getStats([id]);

    return {
      ...warehouse,
      productCount: stats.get(id)?.productCount ?? 0,
      totalQuantity: stats.get(id)?.totalQuantity ?? 0,
    };
  }

  async update(
    id: string,
    dto: UpdateWarehouseDto,
    storeId?: string | null,
  ): Promise<WarehouseWithStats> {
    const warehouse = await this.findWarehouse(id, storeId);

    if (dto.name !== undefined) {
      const name = dto.name.trim();
      if (!name) {
        throw new BadRequestException('نام انبار الزامی است');
      }
      await this.assertNameAvailable(name, id);
      warehouse.name = name;
    }

    if (dto.address !== undefined) {
      warehouse.address = dto.address.trim() || null;
    }

    if (dto.description !== undefined) {
      warehouse.description = dto.description.trim() || null;
    }

    if (dto.isActive !== undefined) {
      warehouse.isActive = dto.isActive;
    }

    await this.warehousesRepository.save(warehouse);
    return this.findOne(id, storeId);
  }

  async remove(id: string, storeId?: string | null): Promise<void> {
    await this.findWarehouse(id, storeId);
    await this.warehousesRepository.delete(id);
  }

  async getProducts(
    warehouseId: string,
    query: WarehouseQueryDto,
    storeId?: string | null,
  ): Promise<PaginatedResponse<WarehouseProduct>> {
    await this.findWarehouse(warehouseId, storeId);

    const pagination = resolvePagination(query);
    const qb = this.warehouseProductsRepository
      .createQueryBuilder('item')
      .leftJoinAndSelect('item.product', 'product')
      .leftJoinAndSelect('product.category', 'category')
      .leftJoinAndSelect('product.brand', 'brand')
      .where('item.warehouseId = :warehouseId', { warehouseId });

    if (storeId) {
      qb.andWhere('product.storeId = :storeId', { storeId });
    }

    const search = query.search?.trim();
    if (search) {
      qb.andWhere(
        new Brackets((where) => {
          where
            .where('product.name LIKE :search', { search: `%${search}%` })
            .orWhere('product.sku LIKE :search', { search: `%${search}%` });
        }),
      );
    }

    const [data, total] = await qb
      .orderBy('item.createdAt', 'DESC')
      .skip(pagination.skip)
      .take(pagination.limit)
      .getManyAndCount();

    return buildPaginatedResponse(data, total, pagination);
  }

  async addProducts(
    warehouseId: string,
    dto: AddWarehouseProductsDto,
    storeId?: string | null,
  ): Promise<WarehouseProduct[]> {
    await this.findWarehouse(warehouseId, storeId);

    const productIds = [...new Set(dto.items.map((item) => item.productId))];
    const products = await this.productsRepository.findBy({
      id: In(productIds),
      ...(storeId ? { storeId } : {}),
    });

    if (products.length !== productIds.length) {
      throw new BadRequestException('برخی محصولات یافت نشدند');
    }

    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(WarehouseProduct);
      const saved: WarehouseProduct[] = [];

      for (const item of dto.items) {
        const existing = await repository.findOne({
          where: { warehouseId, productId: item.productId },
        });

        if (existing) {
          existing.quantity = item.quantity;
          saved.push(await repository.save(existing));
          continue;
        }

        const row = repository.create({
          warehouseId,
          productId: item.productId,
          quantity: item.quantity,
        });
        saved.push(await repository.save(row));
      }

      return saved;
    });
  }

  async updateProductQuantity(
    warehouseId: string,
    productId: string,
    dto: UpdateWarehouseProductDto,
    storeId?: string | null,
  ): Promise<WarehouseProduct> {
    await this.findWarehouse(warehouseId, storeId);
    const row = await this.warehouseProductsRepository.findOne({
      where: { warehouseId, productId },
    });

    if (!row) {
      throw new NotFoundException('این محصول در انبار یافت نشد');
    }

    row.quantity = dto.quantity;
    return this.warehouseProductsRepository.save(row);
  }

  async removeProduct(
    warehouseId: string,
    productId: string,
    storeId?: string | null,
  ): Promise<void> {
    await this.findWarehouse(warehouseId, storeId);
    const result = await this.warehouseProductsRepository.delete({
      warehouseId,
      productId,
    });

    if (result.affected === 0) {
      throw new NotFoundException('این محصول در انبار یافت نشد');
    }
  }

  private async findWarehouse(
    id: string,
    storeId?: string | null,
  ): Promise<Warehouse> {
    const warehouse = await this.warehousesRepository.findOne({
      where: storeId ? { id, storeId } : { id },
    });

    if (!warehouse) {
      throw new NotFoundException('انبار یافت نشد');
    }

    return warehouse;
  }

  private async getStats(
    warehouseIds: string[],
  ): Promise<Map<string, WarehouseStats>> {
    const stats = new Map<string, WarehouseStats>();
    if (warehouseIds.length === 0) return stats;

    const rows = await this.warehouseProductsRepository
      .createQueryBuilder('item')
      .select('item.warehouseId', 'warehouseId')
      .addSelect('COUNT(*)', 'productCount')
      .addSelect('COALESCE(SUM(item.quantity), 0)', 'totalQuantity')
      .where('item.warehouseId IN (:...warehouseIds)', { warehouseIds })
      .groupBy('item.warehouseId')
      .getRawMany<{
        warehouseId: string;
        productCount: string;
        totalQuantity: string;
      }>();

    for (const row of rows) {
      stats.set(row.warehouseId, {
        productCount: Number(row.productCount) || 0,
        totalQuantity: Number(row.totalQuantity) || 0,
      });
    }

    return stats;
  }

  private async resolveStoreId(storeId?: string | null): Promise<string> {
    if (storeId) return storeId;
    const store = await this.storesRepository.findOne({
      where: { isActive: true },
      order: { createdAt: 'ASC' },
    });
    if (!store) {
      throw new BadRequestException(
        'هیچ مغازه فعالی وجود ندارد؛ ابتدا یک مغازه بسازید',
      );
    }
    return store.id;
  }

  private async assertNameAvailable(
    name: string,
    excludeId?: string,
  ): Promise<void> {
    const existing = await this.warehousesRepository.findOne({
      where: { name },
    });

    if (existing && existing.id !== excludeId) {
      throw new ConflictException('انبار با این نام قبلاً ثبت شده است');
    }
  }
}
