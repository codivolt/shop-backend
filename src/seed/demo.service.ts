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

const CATEGORIES = [
  { slug: 'tobacco', name: 'توتون', description: 'توتون پیپ و قلیان' },
  { slug: 'cigarettes', name: 'سیگار', description: 'انواع سیگار' },
  { slug: 'cigars', name: 'سیگار برگ', description: 'سیگار برگ و کومانو' },
  {
    slug: 'paper-filters',
    name: 'کاغذ و فیلتر',
    description: 'کاغذ پیپ و فیلتر',
  },
  {
    slug: 'accessories',
    name: 'لوازم جانبی',
    description: 'فندک، زیرسیگاری و پیپ',
  },
];

const BRANDS = [
  { slug: 'dunhill', name: 'دان هیل' },
  { slug: 'marlboro', name: 'مارلبورو' },
  { slug: 'camel', name: 'کمل' },
  { slug: 'davidoff', name: 'داویدوف' },
  { slug: 'golden-virginia', name: 'گلدن ویرجینیا' },
  { slug: 'american-spirit', name: 'امریکن اسپیریت' },
  { slug: 'raw', name: 'راو' },
  { slug: 'zigzag', name: 'زیگزاگ' },
  { slug: 'generic', name: 'متفرقه' },
];

type ProductSeed = {
  sku: string;
  name: string;
  categorySlug: string;
  brandSlug: string;
  price: number;
};

const PRODUCTS: ProductSeed[] = [
  {
    sku: 'TOB-001',
    name: 'توتون پیپ دان هیل اورجینال ۵۰ گرمی',
    categorySlug: 'tobacco',
    brandSlug: 'dunhill',
    price: 1850000,
  },
  {
    sku: 'TOB-002',
    name: 'توتون قلیان گلدن ویرجینیا ۲۵۰ گرمی',
    categorySlug: 'tobacco',
    brandSlug: 'golden-virginia',
    price: 2300000,
  },
  {
    sku: 'TOB-003',
    name: 'توتون سیگار امریکن اسپیریت ۴۰ گرمی',
    categorySlug: 'tobacco',
    brandSlug: 'american-spirit',
    price: 3100000,
  },
  {
    sku: 'CIG-001',
    name: 'سیگار مارلبورو رد ۲۰ عددی',
    categorySlug: 'cigarettes',
    brandSlug: 'marlboro',
    price: 950000,
  },
  {
    sku: 'CIG-002',
    name: 'سیگار کمل بلو ۲۰ عددی',
    categorySlug: 'cigarettes',
    brandSlug: 'camel',
    price: 880000,
  },
  {
    sku: 'CIG-003',
    name: 'سیگار داویدوف مگنوم ۲۰ عددی',
    categorySlug: 'cigarettes',
    brandSlug: 'davidoff',
    price: 1450000,
  },
  {
    sku: 'CGR-001',
    name: 'سیگار برگ داویدوف نیکاراگوا',
    categorySlug: 'cigars',
    brandSlug: 'davidoff',
    price: 6800000,
  },
  {
    sku: 'CGR-002',
    name: 'سیگار برگ کمل کلاسیک',
    categorySlug: 'cigars',
    brandSlug: 'camel',
    price: 4200000,
  },
  {
    sku: 'PAP-001',
    name: 'کاغذ پیپ راو کلاسیک ۵۰ برگ',
    categorySlug: 'paper-filters',
    brandSlug: 'raw',
    price: 180000,
  },
  {
    sku: 'PAP-002',
    name: 'کاغذ زیگزاگ ۱۰۰ برگ',
    categorySlug: 'paper-filters',
    brandSlug: 'zigzag',
    price: 150000,
  },
  {
    sku: 'PAP-003',
    name: 'فیلتر سیگار ۱۰۰۰ عددی',
    categorySlug: 'paper-filters',
    brandSlug: 'generic',
    price: 320000,
  },
  {
    sku: 'ACC-001',
    name: 'فندک زیپو مشکی',
    categorySlug: 'accessories',
    brandSlug: 'generic',
    price: 2100000,
  },
  {
    sku: 'ACC-002',
    name: 'زیرسیگاری شیشه‌ای',
    categorySlug: 'accessories',
    brandSlug: 'generic',
    price: 750000,
  },
  {
    sku: 'ACC-003',
    name: 'پیپ چوبی کلاسیک',
    categorySlug: 'accessories',
    brandSlug: 'generic',
    price: 1250000,
  },
  {
    sku: 'ACC-004',
    name: 'فندک گازی قابل شارژ',
    categorySlug: 'accessories',
    brandSlug: 'generic',
    price: 450000,
  },
];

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
export class DemoSeedService {
  private readonly logger = new Logger(DemoSeedService.name);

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
      const delivery = await this.ensureDeliveryMethod(manager);
      const customer = await this.ensureCustomer(manager);
      const address = await this.ensureAddress(manager, customer);
      const categoryIds = await this.seedCategories(manager);
      const brandIds = await this.seedBrands(manager);
      const products = await this.seedProducts(manager, categoryIds, brandIds);
      await this.seedOrders(manager, customer, address, delivery, products);
    });

    this.logger.log('دیتای نمونه با موفقیت وارد شد');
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

  private async seedCategories(
    manager: EntityManager,
  ): Promise<Map<string, string>> {
    const ids = new Map<string, string>();
    for (const category of CATEGORIES) {
      let entity = await manager.findOne(Category, {
        where: { slug: category.slug },
      });
      if (!entity) {
        entity = manager.create(Category, category);
        entity = await manager.save(Category, entity);
      }
      ids.set(category.slug, entity.id);
    }
    return ids;
  }

  private async seedBrands(
    manager: EntityManager,
  ): Promise<Map<string, string>> {
    const ids = new Map<string, string>();
    for (const brand of BRANDS) {
      let entity = await manager.findOne(Brand, {
        where: { slug: brand.slug },
      });
      if (!entity) {
        entity = manager.create(Brand, brand);
        entity = await manager.save(Brand, entity);
      }
      ids.set(brand.slug, entity.id);
    }
    return ids;
  }

  private async seedProducts(
    manager: EntityManager,
    categoryIds: Map<string, string>,
    brandIds: Map<string, string>,
  ): Promise<Product[]> {
    const result: Product[] = [];
    for (const seed of PRODUCTS) {
      let entity = await manager.findOne(Product, {
        where: { sku: seed.sku },
      });
      if (!entity) {
        entity = manager.create(Product, {
          sku: seed.sku,
          name: seed.name,
          slug: seed.sku.toLowerCase(),
          description: `${seed.name} — محصول نمونه برای تست فروشگاه.`,
          categoryId: categoryIds.get(seed.categorySlug) as string,
          brandId: brandIds.get(seed.brandSlug) ?? null,
          price: seed.price,
          stock: 20 + Math.floor(Math.random() * 80),
          imageUrl: `https://picsum.photos/seed/${seed.sku.toLowerCase()}/600/600`,
          isActive: true,
          isFeatured: Math.random() > 0.6,
        });
        entity = await manager.save(Product, entity);
      }
      result.push(entity);
    }
    return result;
  }

  private async seedOrders(
    manager: EntityManager,
    customer: User,
    address: Address,
    delivery: DeliveryMethod,
    products: Product[],
  ): Promise<void> {
    const existing = await manager
      .createQueryBuilder(Order, 'order')
      .where('order.orderCode LIKE :prefix', { prefix: 'DEMO-%' })
      .getCount();
    if (existing > 0) {
      this.logger.log('سفارش‌های نمونه از قبل وجود دارند؛ رد شد');
      return;
    }

    const random = mulberry32(20240101);
    const now = Date.now();
    const orderCount = 60;

    for (let i = 0; i < orderCount; i += 1) {
      const daysAgo = Math.floor(random() * 120);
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
      const orderCode = `DEMO-${String(i + 1).padStart(4, '0')}`;

      await manager.insert(Order, {
        orderCode,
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

      const savedOrder = await manager.findOne(Order, {
        where: { orderCode },
      });

      for (const item of items) {
        await manager.insert(OrderItem, {
          orderId: (savedOrder as Order).id,
          productId: item.product.id,
          productNameSnapshot: item.product.name,
          unitPrice: Number(item.product.price),
          quantity: item.quantity,
          totalPrice: item.totalPrice,
          createdAt,
        });
      }
    }

    this.logger.log(`${orderCount} سفارش نمونه در بازه ۱۲۰ روز اخیر ایجاد شد`);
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
