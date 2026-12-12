import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, Repository, SelectQueryBuilder } from 'typeorm';
import { Product } from './product.entity';
import { ProductImage } from './product-image.entity';
import { ProductAttributeValue } from './product-attribute-value.entity';
import { Warehouse } from '../warehouses/warehouse.entity';
import { WarehouseProduct } from '../warehouses/warehouse-product.entity';
import { Store } from '../stores/store.entity';
import { CreateProductDto, UpdateProductDto, BulkUpdatePriceDto } from './dto/product.dto';
import { ProductQueryDto } from './dto/product-query.dto';
import { PaginatedResponse } from '../../common/dto/pagination.dto';
import {
  buildPaginatedResponse,
  resolvePagination,
} from '../../common/utils/pagination.util';
import { slugify } from '../../common/utils/slug.util';
import { isDuplicateEntryError } from '../../common/utils/typeorm-error.util';
import { CategoriesService } from '../categories/categories.service';
import { BrandsService } from '../brands/brands.service';

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product)
    private readonly productsRepository: Repository<Product>,
    @InjectRepository(ProductImage)
    private readonly productImagesRepository: Repository<ProductImage>,
    @InjectRepository(ProductAttributeValue)
    private readonly productAttributesRepository: Repository<ProductAttributeValue>,
    @InjectRepository(Warehouse)
    private readonly warehousesRepository: Repository<Warehouse>,
    @InjectRepository(WarehouseProduct)
    private readonly warehouseProductsRepository: Repository<WarehouseProduct>,
    @InjectRepository(Store)
    private readonly storesRepository: Repository<Store>,
    private readonly categoriesService: CategoriesService,
    private readonly brandsService: BrandsService,
    private readonly dataSource: DataSource,
  ) {}

  async create(
    createProductDto: CreateProductDto,
    storeId?: string | null,
  ): Promise<Product> {
    await this.assertRelationsExist(
      createProductDto.categoryId,
      createProductDto.brandId,
    );

    const { warehouseId, ...productData } = createProductDto;

    if (warehouseId) {
      const warehouse = await this.warehousesRepository.findOne({
        where: { id: warehouseId },
      });
      if (!warehouse) {
        throw new BadRequestException('انبار یافت نشد');
      }
    }

    const slug = slugify(
      productData.slug?.trim() ? productData.slug : productData.name,
    );
    await this.assertSlugAvailable(slug);
    await this.assertSkuAvailable(productData.sku);

    const product = this.productsRepository.create({
      ...productData,
      storeId: await this.resolveStoreId(storeId),
      slug,
      sku: productData.sku ?? null,
      brandId: productData.brandId ?? null,
    });

    const saved = await this.productsRepository.save(product);

    if (warehouseId) {
      await this.warehouseProductsRepository.save(
        this.warehouseProductsRepository.create({
          warehouseId,
          productId: saved.id,
          quantity: saved.stock ?? 0,
        }),
      );
    }

    return saved;
  }

  async findAll(
    query: ProductQueryDto,
    storeId?: string | null,
  ): Promise<PaginatedResponse<Product>> {
    const pagination = resolvePagination(query);
    const qb = this.buildListQuery(
      query,
      pagination.skip,
      pagination.limit,
      storeId,
    );
    const [data, total] = await qb.getManyAndCount();

    return buildPaginatedResponse(data, total, pagination);
  }

  async findByCategory(
    categoryId: string,
    query: ProductQueryDto,
    storeId?: string | null,
  ): Promise<PaginatedResponse<Product>> {
    return this.findAll({ ...query, categoryId }, storeId);
  }

  async findOne(id: string, storeId?: string | null): Promise<Product> {
    const product = await this.productsRepository.findOne({
      where: storeId ? { id, storeId } : { id },
      relations: {
        category: true,
        brand: true,
        images: true,
        attributeValues: true,
      },
    });

    if (!product) {
      throw new NotFoundException('محصول یافت نشد');
    }

    return product;
  }

  async findBySlug(slug: string): Promise<Product> {
    const product = await this.productsRepository.findOne({
      where: { slug },
      relations: {
        category: true,
        brand: true,
        images: true,
        attributeValues: true,
      },
    });

    if (!product) {
      throw new NotFoundException('محصول یافت نشد');
    }

    return product;
  }

  async update(
    id: string,
    updateProductDto: UpdateProductDto,
    storeId?: string | null,
  ): Promise<Product> {
    // The row lock serializes an absolute stock edit with order reservations
    // (which lock the same row); without it both could interleave and one
    // write would silently discard the other.
    await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Product);
      const product = await repository.findOne({
        where: storeId ? { id, storeId } : { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!product) {
        throw new NotFoundException('محصول یافت نشد');
      }

      if (
        updateProductDto.categoryId !== undefined ||
        updateProductDto.brandId !== undefined
      ) {
        await this.assertRelationsExist(
          updateProductDto.categoryId ?? product.categoryId,
          updateProductDto.brandId ?? product.brandId ?? undefined,
        );
      }

      // Column-scoped update: saving the whole entity after a plain read would
      // write back a stale `stock` value and undo concurrent order reservations.
      const payload: Record<string, unknown> = {};

      if (updateProductDto.slug !== undefined) {
        const slug = slugify(
          updateProductDto.slug.trim()
            ? updateProductDto.slug
            : (updateProductDto.name ?? product.name),
        );
        await this.assertSlugAvailable(slug, id);
        payload.slug = slug;
      }

      if (updateProductDto.sku !== undefined) {
        await this.assertSkuAvailable(updateProductDto.sku, id);
      }

      for (const [key, value] of Object.entries(updateProductDto)) {
        if (key === 'slug' || value === undefined) continue;
        payload[key] = value;
      }

      if (Object.keys(payload).length > 0) {
        await repository.update(id, payload);
      }
    });

    return this.findOne(id, storeId);
  }

  async remove(id: string, storeId?: string | null): Promise<void> {
    const result = await this.productsRepository.delete(
      storeId ? { id, storeId } : id,
    );
    if (result.affected === 0) {
      throw new NotFoundException('محصول یافت نشد');
    }
  }

  async bulkUpdatePrice(
    dto: BulkUpdatePriceDto,
    storeId?: string | null,
  ): Promise<{ affected: number }> {
    await this.categoriesService.findOne(dto.categoryId);

    const percentage = Number(dto.percentage);
    if (!Number.isFinite(percentage)) {
      throw new BadRequestException('درصد نامعتبر است');
    }

    const result = await this.dataSource
      .createQueryBuilder()
      .update(Product)
      .set({
        price: () => `ROUND(price * (1 + ${percentage} / 100), 2)`,
      })
      .where('categoryId = :categoryId', { categoryId: dto.categoryId })
      .andWhere(storeId ? 'storeId = :storeId' : '1 = 1', { storeId })
      .execute();

    return { affected: result.affected ?? 0 };
  }

  async updateImage(productId: string, imageUrl: string): Promise<void> {
    await this.productsRepository.update(productId, { imageUrl });
  }

  // Product Images
  async addImage(
    productId: string,
    imageUrl: string,
    isPrimary = false,
    sortOrder = 0,
  ): Promise<ProductImage> {
    await this.findOne(productId);

    if (isPrimary) {
      await this.productImagesRepository.update(
        { productId, isPrimary: true },
        { isPrimary: false },
      );
    }

    const image = this.productImagesRepository.create({
      productId,
      imageUrl,
      isPrimary,
      sortOrder,
    });

    return this.productImagesRepository.save(image);
  }

  async removeImage(imageId: string): Promise<void> {
    const result = await this.productImagesRepository.delete(imageId);
    if (result.affected === 0) {
      throw new NotFoundException('تصویر یافت نشد');
    }
  }

  async setPrimaryImage(productId: string, imageId: string): Promise<void> {
    await this.productImagesRepository.update(
      { productId, isPrimary: true },
      { isPrimary: false },
    );
    await this.productImagesRepository.update(imageId, { isPrimary: true });
  }

  // Product Attributes
  async addAttribute(
    productId: string,
    attributeId: string,
    value: string,
  ): Promise<ProductAttributeValue> {
    await this.findOne(productId);

    const existing = await this.productAttributesRepository.findOne({
      where: { productId, attributeId },
    });

    if (existing) {
      existing.value = value;
      return this.productAttributesRepository.save(existing);
    }

    const attribute = this.productAttributesRepository.create({
      productId,
      attributeId,
      value,
    });

    try {
      return await this.productAttributesRepository.save(attribute);
    } catch (error) {
      if (isDuplicateEntryError(error)) {
        await this.productAttributesRepository.update(
          { productId, attributeId },
          { value },
        );
        const saved = await this.productAttributesRepository.findOne({
          where: { productId, attributeId },
        });
        if (saved) return saved;
      }
      throw error;
    }
  }

  async removeAttribute(productId: string, attributeId: string): Promise<void> {
    const result = await this.productAttributesRepository.delete({
      productId,
      attributeId,
    });
    if (result.affected === 0) {
      throw new NotFoundException('ویژگی یافت نشد');
    }
  }

  // Search helper methods
  async getCategoryProductCounts(
    categoryIds: string[],
  ): Promise<Map<string, number>> {
    if (categoryIds.length === 0) return new Map();

    const results = await this.productsRepository
      .createQueryBuilder('p')
      .select('p.categoryId', 'categoryId')
      .addSelect('COUNT(*)', 'count')
      .where('p.categoryId IN (:...categoryIds)', { categoryIds })
      .andWhere('p.isActive = :isActive', { isActive: true })
      .groupBy('p.categoryId')
      .getRawMany();

    const counts = new Map<string, number>();
    for (const row of results) {
      counts.set(row.categoryId, Number(row.count));
    }
    return counts;
  }

  async getBrandProductCounts(
    brandIds: string[],
  ): Promise<Map<string, number>> {
    if (brandIds.length === 0) return new Map();

    const results = await this.productsRepository
      .createQueryBuilder('p')
      .select('p.brandId', 'brandId')
      .addSelect('COUNT(*)', 'count')
      .where('p.brandId IN (:...brandIds)', { brandIds })
      .andWhere('p.isActive = :isActive', { isActive: true })
      .groupBy('p.brandId')
      .getRawMany();

    const counts = new Map<string, number>();
    for (const row of results) {
      counts.set(row.brandId, Number(row.count));
    }
    return counts;
  }

  private buildListQuery(
    query: ProductQueryDto,
    skip: number,
    limit: number,
    storeId?: string | null,
  ): SelectQueryBuilder<Product> {
    const qb = this.productsRepository
      .createQueryBuilder('product')
      .leftJoinAndSelect('product.category', 'category')
      .leftJoinAndSelect('product.brand', 'brand')
      .leftJoinAndSelect('product.images', 'images')
      .leftJoinAndSelect('product.attributeValues', 'attributes');

    if (storeId) {
      qb.andWhere('product.storeId = :storeId', { storeId });
    }

    if (query.categoryId) {
      qb.andWhere('product.categoryId = :categoryId', {
        categoryId: query.categoryId,
      });
    }

    if (query.brandId) {
      qb.andWhere('product.brandId = :brandId', { brandId: query.brandId });
    }

    if (query.isActive !== undefined) {
      qb.andWhere('product.isActive = :isActive', {
        isActive: query.isActive,
      });
    }

    if (query.isFeatured !== undefined) {
      qb.andWhere('product.isFeatured = :isFeatured', {
        isFeatured: query.isFeatured,
      });
    }

    if (query.minPrice !== undefined) {
      qb.andWhere('product.price >= :minPrice', { minPrice: query.minPrice });
    }

    if (query.maxPrice !== undefined) {
      qb.andWhere('product.price <= :maxPrice', { maxPrice: query.maxPrice });
    }

    this.applyAttributeFilters(qb, query.attributes);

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

    return qb.orderBy('product.createdAt', 'DESC').skip(skip).take(limit);
  }

  private parseAttributeFilters(
    raw?: string,
  ): Array<{ attributeId: string; values: string[] }> {
    if (!raw) return [];

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return [];
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return [];
    }

    const filters: Array<{ attributeId: string; values: string[] }> = [];
    for (const [attributeId, value] of Object.entries(
      parsed as Record<string, unknown>,
    )) {
      const values = Array.isArray(value)
        ? value.filter((item): item is string => typeof item === 'string')
        : typeof value === 'string'
          ? [value]
          : [];

      if (attributeId && values.length > 0) {
        filters.push({ attributeId, values });
      }
    }

    return filters;
  }

  private applyAttributeFilters(
    qb: SelectQueryBuilder<Product>,
    raw?: string,
  ): void {
    const filters = this.parseAttributeFilters(raw);
    let index = 0;

    for (const { attributeId, values } of filters) {
      const alias = `attrFilter${index}`;
      const attributeParam = `${alias}AttributeId`;
      const valueParams: string[] = [];
      const parameters: Record<string, string> = {
        [attributeParam]: attributeId,
      };

      values.forEach((value, valueIndex) => {
        const key = `${alias}Value${valueIndex}`;
        valueParams.push(`:${key}`);
        parameters[key] = value;
      });

      qb.andWhere(
        `EXISTS (SELECT 1 FROM product_attribute_values ${alias} ` +
          `WHERE ${alias}.productId = product.id ` +
          `AND ${alias}.attributeId = :${attributeParam} ` +
          `AND ${alias}.value IN (${valueParams.join(', ')}))`,
        parameters,
      );

      index += 1;
    }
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

  private async assertRelationsExist(
    categoryId: string,
    brandId?: string,
  ): Promise<void> {
    await this.categoriesService.findOne(categoryId);

    if (brandId) {
      await this.brandsService.findOne(brandId);
    }
  }

  private async assertSlugAvailable(
    slug: string,
    excludeId?: string,
  ): Promise<void> {
    const existing = await this.productsRepository.findOne({
      where: { slug },
    });
    if (existing && existing.id !== excludeId) {
      throw new ConflictException('نامک محصول قبلاً استفاده شده است');
    }
  }

  private async assertSkuAvailable(
    sku?: string | null,
    excludeId?: string,
  ): Promise<void> {
    if (!sku) {
      return;
    }

    const existing = await this.productsRepository.findOne({
      where: { sku },
    });
    if (existing && existing.id !== excludeId) {
      throw new ConflictException('کد محصول (SKU) قبلاً استفاده شده است');
    }
  }

  async search(term: string, limit: number): Promise<Product[]> {
    const rows = await this.productsRepository
      .createQueryBuilder('p')
      .select(['p.id', 'p.name', 'p.slug', 'p.categoryId', 'p.brandId'])
      .leftJoin('p.category', 'category')
      .addSelect(['category.id', 'category.name'])
      .leftJoin('p.brand', 'brand')
      .addSelect(['brand.id', 'brand.name'])
      .where('p.name LIKE :term OR p.sku LIKE :term', { term: `${term}%` })
      .andWhere('p.isActive = :isActive', { isActive: true })
      .orderBy('p.createdAt', 'DESC')
      .take(limit)
      .getRawMany();

    return rows.map(
      (row) =>
        ({
          id: row.p_id,
          name: row.p_name,
          slug: row.p_slug,
          categoryId: row.p_categoryId,
          brandId: row.p_brandId,
          category: row.category_id
            ? { id: row.category_id, name: row.category_name }
            : undefined,
          brand: row.brand_id
            ? { id: row.brand_id, name: row.brand_name }
            : undefined,
        }) as unknown as Product,
    );
  }

  async getFeatured(): Promise<Product[]> {
    return this.productsRepository.find({
      where: { isFeatured: true, isActive: true },
      relations: {
        category: true,
        brand: true,
        images: true,
      },
      order: { createdAt: 'DESC' },
      take: 20,
    });
  }
}
