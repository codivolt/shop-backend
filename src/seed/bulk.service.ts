import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { User, UserRole } from '../modules/users/users.entity';
import { Category } from '../modules/categories/category.entity';
import { Brand } from '../modules/brands/brand.entity';
import { Product } from '../modules/products/product.entity';
import {
  Order,
  OrderStatus,
  PaymentStatus,
} from '../modules/orders/order.entity';
import { OrderItem } from '../modules/orders/order-item.entity';
import { Address } from '../modules/addresses/address.entity';
import { DeliveryMethod } from '../modules/delivery/delivery-method.entity';

const DAY_MS = 24 * 60 * 60 * 1000;
const PRODUCT_COUNT = 2000;
const ORDER_COUNT = 400;
const INSERT_CHUNK = 500;

const CATEGORY_SLUGS = [
  'tobacco',
  'cigarettes',
  'cigars',
  'paper-filters',
  'accessories',
];

const BRAND_SLUGS = [
  'dunhill',
  'marlboro',
  'camel',
  'davidoff',
  'golden-virginia',
  'american-spirit',
  'raw',
  'zigzag',
  'generic',
];

const BASE_NAMES: Record<string, string[]> = {
  tobacco: ['توتون پیپ', 'توتون قلیان', 'توتون سیگار', 'توتون معطر'],
  cigarettes: ['سیگار کلاسیک', 'سیگار لایت', 'سیگار مگنوم', 'سیگار ویژه'],
  cigars: ['سیگار برگ', 'سیگار برگ کوچک', 'سیگار برگ پرمیوم'],
  'paper-filters': ['کاغذ پیپ', 'کاغذ رول', 'فیلتر سیگار', 'کاغذ کنفی'],
  accessories: ['فندک', 'زیرسیگاری', 'پیپ چوبی', 'تمیزکننده پیپ'],
};

const VARIANTS = ['کلاسیک', 'ویژه', 'اقتصادی', 'پرمیوم', 'اصل', 'تخصصی'];

function mulberry32(seed: number): () => number {
  let value = seed;
  return () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

@Injectable()
export class BulkSeedService {
  private readonly logger = new Logger(BulkSeedService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Category)
    private readonly categoryRepository: Repository<Category>,
    @InjectRepository(Brand)
    private readonly brandRepository: Repository<Brand>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
    @InjectRepository(OrderItem)
    private readonly orderItemRepository: Repository<OrderItem>,
    @InjectRepository(Address)
    private readonly addressRepository: Repository<Address>,
    @InjectRepository(DeliveryMethod)
    private readonly deliveryRepository: Repository<DeliveryMethod>,
  ) {}

  async seed(): Promise<void> {
    await this.userRepository.manager.transaction(async (manager) => {
      const categoryIds = await this.getCategoryIds(manager);
      const brandIds = await this.getBrandIds(manager);
      const delivery = await this.ensureDeliveryMethod(manager);
      const customer = await this.ensureCustomer(manager);
      const address = await this.ensureAddress(manager, customer);

      const existingProducts = await manager
        .createQueryBuilder(Product, 'product')
        .where('product.sku LIKE :prefix', { prefix: 'BLK-%' })
        .getCount();

      if (existingProducts < PRODUCT_COUNT) {
        await this.seedProducts(manager, categoryIds, brandIds);
      } else {
        this.logger.log('محصولات انبوه از قبل وجود دارند؛ رد شد');
      }

      const products = await manager.find(Product);
      await this.seedOrders(manager, customer, address, delivery, products);
    });

    this.logger.log('دیتای انبوه با موفقیت وارد شد');
  }

  private async getCategoryIds(
    manager: EntityManager,
  ): Promise<Map<string, string>> {
    const categories = await manager.find(Category);
    return new Map(categories.map((category) => [category.slug, category.id]));
  }

  private async getBrandIds(
    manager: EntityManager,
  ): Promise<Map<string, string>> {
    const brands = await manager.find(Brand);
    return new Map(brands.map((brand) => [brand.slug, brand.id]));
  }

  private async ensureDeliveryMethod(
    manager: EntityManager,
  ): Promise<DeliveryMethod> {
    const existing = await manager.findOne(DeliveryMethod, {
      where: { name: 'پیک موتوری' },
    });
    if (existing) return existing;
    const delivery = manager.create(DeliveryMethod, {
      name: 'پیک موتوری',
      price: 50000,
      description: 'ارسال سریع در تهران',
      isActive: true,
    });
    return manager.save(DeliveryMethod, delivery);
  }

  private async ensureCustomer(manager: EntityManager): Promise<User> {
    const existing = await manager.findOne(User, {
      where: { email: 'customer@shop.com' },
    });
    if (existing) return existing;
    const user = manager.create(User, {
      email: 'customer@shop.com',
      password: 'Customer@123',
      role: UserRole.CUSTOMER,
      firstName: 'مشتری',
      lastName: 'نمونه',
      phone: '09120000002',
      referralCode: 'CUST01',
      isActive: true,
      passwordSetAt: new Date(),
    });
    return manager.save(User, user);
  }

  private async ensureAddress(
    manager: EntityManager,
    user: User,
  ): Promise<Address> {
    const existing = await manager.findOne(Address, {
      where: { userId: user.id },
    });
    if (existing) return existing;
    const address = manager.create(Address, {
      userId: user.id,
      title: 'خانه',
      recipientName: 'مشتری نمونه',
      phone: '09120000002',
      addressLine: 'تهران، خیابان ولیعصر، پلاک ۱۲۳',
      city: 'تهران',
      province: 'تهران',
      postalCode: '1234567890',
      country: 'ایران',
      isDefault: true,
    });
    return manager.save(Address, address);
  }

  private async seedProducts(
    manager: EntityManager,
    categoryIds: Map<string, string>,
    brandIds: Map<string, string>,
  ): Promise<void> {
    const random = mulberry32(777001);
    const rows: Array<Record<string, unknown>> = [];

    for (let i = 0; i < PRODUCT_COUNT; i += 1) {
      const categorySlug =
        CATEGORY_SLUGS[i % CATEGORY_SLUGS.length] ?? 'accessories';
      const brandSlug = BRAND_SLUGS[i % BRAND_SLUGS.length] ?? 'generic';
      const baseNames = BASE_NAMES[categorySlug] ?? ['محصول'];
      const baseName = baseNames[i % baseNames.length] ?? 'محصول';
      const variant = VARIANTS[i % VARIANTS.length] ?? 'کلاسیک';
      const serial = String(i + 1).padStart(5, '0');
      const basePrice = 150000 + Math.floor(random() * 6000000);
      const price = Math.round(basePrice / 1000) * 1000;

      rows.push({
        sku: `BLK-${serial}`,
        name: `${baseName} ${variant} - ${serial}`,
        slug: `blk-${serial}`,
        description: `${baseName} ${variant} — محصول نمونه برای تست فروشگاه.`,
        categoryId: categoryIds.get(categorySlug) ?? null,
        brandId: brandIds.get(brandSlug) ?? null,
        price,
        stock: Math.floor(random() * 200),
        imageUrl: `https://picsum.photos/seed/blk-${serial}/600/600`,
        isActive: true,
        isFeatured: random() > 0.9,
      });
    }

    for (let index = 0; index < rows.length; index += INSERT_CHUNK) {
      const chunk = rows.slice(index, index + INSERT_CHUNK);
      await manager.insert(Product, chunk);
    }

    this.logger.log(`${rows.length} محصول انبوه ایجاد شد`);
  }

  private async seedOrders(
    manager: EntityManager,
    customer: User,
    address: Address,
    delivery: DeliveryMethod,
    products: Product[],
  ): Promise<void> {
    if (products.length === 0) return;

    const existing = await manager
      .createQueryBuilder(Order, 'order')
      .where('order.orderCode LIKE :prefix', { prefix: 'BLKORD-%' })
      .getCount();
    if (existing > 0) {
      this.logger.log('سفارش‌های انبوه از قبل وجود دارند؛ رد شد');
      return;
    }

    const random = mulberry32(777002);
    const now = Date.now();

    for (let i = 0; i < ORDER_COUNT; i += 1) {
      const daysAgo = Math.floor(random() * 180);
      const createdAt = new Date(
        now - daysAgo * DAY_MS - Math.floor(random() * DAY_MS),
      );

      const itemCount = 1 + Math.floor(random() * 3);
      const chosen = new Set<number>();
      const items: Array<{
        product: Product;
        quantity: number;
        totalPrice: number;
      }> = [];
      let subtotal = 0;

      while (chosen.size < itemCount) {
        const index = Math.floor(random() * products.length);
        if (chosen.has(index)) continue;
        chosen.add(index);
        const product = products[index];
        const quantity = 1 + Math.floor(random() * 3);
        const totalPrice = Number(product.price) * quantity;
        subtotal += totalPrice;
        items.push({ product, quantity, totalPrice });
      }

      const deliveryPrice = Number(delivery.price);
      const totalAmount = subtotal + deliveryPrice;
      const status = this.pickStatus(random);
      const paymentStatus = this.pickPaymentStatus(random, status);

      const result = await manager.insert(Order, {
        orderCode: `BLKORD-${String(i + 1).padStart(5, '0')}`,
        userId: customer.id,
        customerName: customer.firstName ?? null,
        customerPhone: customer.phone ?? null,
        customerAddress: address.addressLine,
        addressId: address.id,
        deliveryMethodId: delivery.id,
        deliveryPrice,
        paymentMethod: 'card_to_card',
        status,
        paymentStatus,
        totalAmount,
        createdAt,
      });

      const orderId = result.identifiers[0]?.id as string | undefined;
      if (!orderId) continue;

      for (const item of items) {
        await manager.insert(OrderItem, {
          orderId,
          productId: item.product.id,
          productNameSnapshot: item.product.name,
          unitPrice: Number(item.product.price),
          quantity: item.quantity,
          totalPrice: item.totalPrice,
          createdAt,
        });
      }
    }

    this.logger.log(`${ORDER_COUNT} سفارش انبوه در بازه ۱۸۰ روز اخیر ایجاد شد`);
  }

  private pickStatus(random: () => number): OrderStatus {
    const value = random();
    if (value < 0.45) return OrderStatus.DELIVERED;
    if (value < 0.65) return OrderStatus.SHIPPED;
    if (value < 0.8) return OrderStatus.PROCESSING;
    if (value < 0.92) return OrderStatus.PENDING;
    return OrderStatus.CANCELLED;
  }

  private pickPaymentStatus(
    random: () => number,
    status: OrderStatus,
  ): PaymentStatus {
    if (status === OrderStatus.PENDING) return PaymentStatus.UNPAID;
    if (status === OrderStatus.CANCELLED && random() < 0.5) {
      return PaymentStatus.REFUNDED;
    }
    return PaymentStatus.PAID;
  }
}
