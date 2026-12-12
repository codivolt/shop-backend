import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';
import * as crypto from 'crypto';
import {
  Order,
  OrderChannel,
  OrderStatus,
  PaymentStatus,
} from './order.entity';
import { OrderItem } from './order-item.entity';
import { ReceiptHistory, ReceiptHistoryStatus } from './receipt-history.entity';
import { Address } from '../addresses/address.entity';
import { Product } from '../products/product.entity';
import {
  CreateOrderDto,
  CreatePosCustomerDto,
  CreatePosOrderDto,
  OrderQueryDto,
  UpdateOrderStatusDto,
  UpdatePaymentStatusDto,
  CourierDeliverDto,
  AssignCourierDto,
} from './dto/order.dto';
import { NotificationsService } from '../notifications/notifications.service';
import { PaginatedResponse } from '../../common/dto/pagination.dto';
import {
  buildPaginatedResponse,
  resolvePagination,
} from '../../common/utils/pagination.util';

import { DiscountService } from '../discounts/discount.service';
import { PaymentAccount } from '../payment-accounts/payment-account.entity';
import { DeliveryMethod } from '../delivery/delivery-method.entity';
import { User, UserRole } from '../users/users.entity';
import { Store } from '../stores/store.entity';
import { UsersService } from '../users/users.service';
import { normalizePhone } from '../../common/utils/phone.util';
import {
  isDuplicateEntryError,
  isLockError,
} from '../../common/utils/typeorm-error.util';

const TERMINAL_ORDER_STATUSES = new Set<OrderStatus>([
  OrderStatus.DELIVERED,
  OrderStatus.CANCELLED,
  OrderStatus.FAILED,
]);

const DEADLOCK_RETRY_ATTEMPTS = 3;
const MAX_OPEN_UNPAID_ORDERS = 10;
const DEFAULT_PAYMENT_DEADLINE_HOURS = 24;

function paymentDeadline(): Date {
  const configured = Number(process.env.ORDER_PAYMENT_DEADLINE_HOURS);
  const hours =
    Number.isFinite(configured) && configured > 0
      ? configured
      : DEFAULT_PAYMENT_DEADLINE_HOURS;
  return new Date(Date.now() + hours * 60 * 60 * 1000);
}

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Order)
    private readonly ordersRepository: Repository<Order>,
    @InjectRepository(OrderItem)
    private readonly orderItemsRepository: Repository<OrderItem>,
    @InjectRepository(ReceiptHistory)
    private readonly receiptHistoryRepository: Repository<ReceiptHistory>,
    @InjectRepository(Store)
    private readonly storesRepository: Repository<Store>,
    private readonly notificationsService: NotificationsService,
    private readonly discountService: DiscountService,
    private readonly usersService: UsersService,
  ) {}

  private generateOrderCode(): string {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const random = crypto.randomBytes(6).toString('hex').toUpperCase();
    return `ORD-${year}${month}${day}-${random}`;
  }

  /**
   * Retries a transaction when InnoDB aborts it because of a lock deadlock.
   * Without this a concurrent checkout with overlapping products surfaces as
   * an opaque 500 to the customer.
   */
  private async withDeadlockRetry<T>(work: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await work();
      } catch (error) {
        if (!isLockError(error) || attempt >= DEADLOCK_RETRY_ATTEMPTS) {
          throw error;
        }
        const delay = 20 * attempt + Math.floor(Math.random() * 40);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  async create(
    userId: string,
    createOrderDto: CreateOrderDto,
    storeId?: string | null,
  ): Promise<Order> {
    const resolvedStoreId = await this.resolveStoreId(storeId);
    const clientRequestId = createOrderDto.clientRequestId?.trim() || null;

    if (clientRequestId) {
      const existing = await this.ordersRepository.findOne({
        where: { userId, clientRequestId },
        relations: { items: true },
      });
      if (existing) {
        return existing;
      }
    }

    // Aggregate duplicate lines and lock products in a deterministic order so
    // two carts with the same products cannot deadlock each other.
    const quantities = new Map<string, number>();
    for (const item of createOrderDto.items) {
      quantities.set(
        item.productId,
        (quantities.get(item.productId) ?? 0) + item.quantity,
      );
    }
    const productIds = [...quantities.keys()].sort();

    let created: Order;
    try {
      created = await this.withDeadlockRetry(() =>
        this.dataSource.transaction((manager) =>
          this.createOrderInTransaction(
            manager,
            userId,
            createOrderDto,
            clientRequestId,
            resolvedStoreId,
            quantities,
            productIds,
          ),
        ),
      );
    } catch (error) {
      if (clientRequestId && isDuplicateEntryError(error)) {
        const existing = await this.ordersRepository.findOne({
          where: { userId, clientRequestId },
          relations: { items: true },
        });
        if (existing) {
          return existing;
        }
      }
      throw error;
    }

    // Notification is best-effort: failing it must not turn a committed order
    // into a 500, otherwise clients retry and create duplicate orders.
    try {
      await this.notificationsService.create({
        type: 'new_order',
        message: `سفارش جدید ثبت شد (${created.id.slice(0, 8).toUpperCase()})`,
        orderId: created.id,
        read: false,
      });
    } catch (error) {
      this.logger.error(
        `ثبت اعلان سفارش ${created.id} ناموفق بود: ${(error as Error).message}`,
      );
    }

    return created;
  }

  async createPosCustomer(
    createPosCustomerDto: CreatePosCustomerDto,
    storeId?: string | null,
  ): Promise<User> {
    const resolvedStoreId = await this.resolveStoreId(storeId);
    const phone = normalizePhone(createPosCustomerDto.phone);
    const existing = await this.usersService.findByPhone(phone);
    if (existing) {
      if (existing.storeId !== resolvedStoreId) {
        throw new ConflictException('این شماره در مغازه دیگری ثبت شده است');
      }
      return existing;
    }

    try {
      return await this.usersService.create(
        {
          email: `pos-${crypto.randomUUID()}@phone.local`,
          password: crypto.randomBytes(16).toString('hex'),
          firstName: createPosCustomerDto.firstName.trim(),
          lastName: createPosCustomerDto.lastName?.trim() || undefined,
          phone,
          role: UserRole.CUSTOMER,
          isActive: true,
        },
        UserRole.ADMIN,
        resolvedStoreId,
      );
    } catch (error) {
      // Two cashiers can create the same phone at the same time; the unique
      // phone index decides the winner, and the loser reuses that customer.
      if (error instanceof ConflictException) {
        const winner = await this.usersService.findByPhone(phone);
        if (winner) return winner;
      }
      throw error;
    }
  }

  async searchPosCustomers(
    term: string,
    storeId?: string | null,
  ): Promise<User[]> {
    const search = term.trim();
    if (search.length < 2) return [];
    const resolvedStoreId = await this.resolveStoreId(storeId);

    return this.ordersRepository.manager
      .getRepository(User)
      .createQueryBuilder('user')
      .where('user.isActive = :isActive', { isActive: true })
      .andWhere('user.storeId = :storeId', { storeId: resolvedStoreId })
      .andWhere(
        '(user.firstName LIKE :term OR user.lastName LIKE :term OR user.phone LIKE :term OR user.email LIKE :term)',
        { term: `%${search}%` },
      )
      .orderBy('user.createdAt', 'DESC')
      .take(10)
      .getMany();
  }

  async createPosSale(
    adminUserId: string,
    createPosOrderDto: CreatePosOrderDto,
    storeId?: string | null,
  ): Promise<Order> {
    const resolvedStoreId = await this.resolveStoreId(storeId);
    const quantities = new Map<string, number>();
    for (const item of createPosOrderDto.items) {
      quantities.set(
        item.productId,
        (quantities.get(item.productId) ?? 0) + item.quantity,
      );
    }
    const productIds = [...quantities.keys()].sort();

    const created = await this.withDeadlockRetry(() =>
      this.dataSource.transaction(async (manager) => {
        const customer = createPosOrderDto.customerId
          ? await manager.findOne(User, {
              where: { id: createPosOrderDto.customerId },
            })
          : null;
        if (createPosOrderDto.customerId && !customer) {
          throw new NotFoundException('مشتری انتخاب‌شده یافت نشد');
        }
        if (customer && customer.storeId !== resolvedStoreId) {
          throw new BadRequestException('مشتری انتخاب‌شده به این مغازه تعلق ندارد');
        }

        const orderItems: OrderItem[] = [];
        let subtotal = 0;

        for (const productId of productIds) {
          const quantity = quantities.get(productId) ?? 0;
          if (quantity <= 0) continue;

          const product = await manager.findOne(Product, {
            where: { id: productId, storeId: resolvedStoreId },
            lock: { mode: 'pessimistic_write' },
          });

          if (!product) {
            throw new NotFoundException('محصول فروش یافت نشد');
          }
          if (!product.isActive) {
            throw new BadRequestException(`محصول «${product.name}» غیرفعال است`);
          }
          if (product.stock < quantity) {
            throw new BadRequestException(
              `موجودی محصول «${product.name}» کافی نیست`,
            );
          }

          const unitPrice = Number(product.price);
          const totalPrice = unitPrice * quantity;
          product.stock -= quantity;
          await manager.save(product);

          subtotal += totalPrice;
          orderItems.push(
            manager.create(OrderItem, {
              productId,
              productNameSnapshot: product.name,
              unitPrice,
              quantity,
              totalPrice,
            }),
          );
        }

        const discountAmount = Math.min(
          Math.max(0, createPosOrderDto.discountAmount ?? 0),
          subtotal,
        );

        const customerName =
          createPosOrderDto.customerName?.trim() ||
          [customer?.firstName, customer?.lastName].filter(Boolean).join(' ') ||
          'مشتری حضوری';

        const order = manager.create(Order, {
          storeId: resolvedStoreId,
          userId: customer?.id ?? null,
          addressId: null,
          deliveryMethodId: null,
          deliveryPrice: 0,
          orderCode: this.generateOrderCode(),
          customerName,
          customerPhone:
            createPosOrderDto.customerPhone?.trim() ||
            customer?.phone ||
            null,
          customerAddress: null,
          paymentMethod: createPosOrderDto.paymentMethod,
          paymentStatus: PaymentStatus.PAID,
          status: OrderStatus.DELIVERED,
          channel: OrderChannel.POS,
          receiptDeadline: null,
          discountAmount,
          totalAmount: subtotal - discountAmount,
        });
        const savedOrder = await manager.save(order);

        for (const item of orderItems) {
          item.orderId = savedOrder.id;
        }
        await manager.save(orderItems);

        const saved = await manager.findOne(Order, {
          where: { id: savedOrder.id },
          relations: { items: true },
        });

        if (!saved) {
          throw new NotFoundException('فروش حضوری ایجاد نشد');
        }

        this.logger.log(
          `فروش حضوری ${saved.id} توسط مدیر ${adminUserId} ثبت شد`,
        );
        return saved;
      }),
    );

    try {
      await this.notificationsService.create({
        type: 'new_order',
        message: `فروش حضوری ثبت شد (${created.id.slice(0, 8).toUpperCase()})`,
        orderId: created.id,
        read: false,
      });
    } catch (error) {
      this.logger.error(
        `ثبت اعلان فروش حضوری ${created.id} ناموفق بود: ${(error as Error).message}`,
      );
    }

    return created;
  }

  private async createOrderInTransaction(
    manager: EntityManager,
    userId: string,
    createOrderDto: CreateOrderDto,
    clientRequestId: string | null,
    storeId: string,
    quantities: Map<string, number>,
    productIds: string[],
  ): Promise<Order> {
    const address = await manager.findOne(Address, {
      where: { id: createOrderDto.addressId, userId },
    });

    if (!address) {
      throw new NotFoundException('آدرس یافت نشد');
    }

    // Unpaid orders hold stock; without a cap a single account could reserve
    // the whole catalog indefinitely.
    const openUnpaidOrders = await manager.count(Order, {
      where: {
        userId,
        status: OrderStatus.PENDING,
        paymentStatus: PaymentStatus.UNPAID,
      },
    });
    if (openUnpaidOrders >= MAX_OPEN_UNPAID_ORDERS) {
      throw new BadRequestException(
        'تعداد سفارش‌های پرداخت‌نشده شما بیش از حد مجاز است؛ ابتدا وضعیت آن‌ها را مشخص کنید',
      );
    }

    const orderCode = this.generateOrderCode();
    const customerAddress = [
      address.addressLine,
      address.city,
      address.province,
      address.postalCode,
    ]
      .filter(Boolean)
      .join('، ');
    const order = manager.create(Order, {
      storeId,
      userId,
      addressId: createOrderDto.addressId,
      totalAmount: 0,
      channel: OrderChannel.ONLINE,
      orderCode,
      clientRequestId,
      customerName: address.recipientName ?? null,
      customerPhone: address.phone ?? null,
      customerAddress: customerAddress || null,
      // Reserving stock at creation is only safe with an expiry: the
      // scheduler restores stock if payment never arrives.
      receiptDeadline: paymentDeadline(),
    });
    const savedOrder = await manager.save(order);

    const items: OrderItem[] = [];
    let totalAmount = 0;

    for (const productId of productIds) {
      const quantity = quantities.get(productId) ?? 0;
      if (quantity <= 0) continue;

      const product = await manager.findOne(Product, {
        where: { id: productId, storeId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!product) {
        throw new NotFoundException('محصول سفارش یافت نشد');
      }
      if (!product.isActive) {
        throw new BadRequestException(`محصول «${product.name}» غیرفعال است`);
      }
      if (product.stock < quantity) {
        throw new BadRequestException(
          `موجودی محصول «${product.name}» کافی نیست`,
        );
      }

      const unitPrice = Number(product.price);
      const productName = product.name;
      product.stock -= quantity;
      await manager.save(product);

      const totalPrice = unitPrice * quantity;
      totalAmount += totalPrice;

      items.push(
        manager.create(OrderItem, {
          orderId: savedOrder.id,
          productId,
          productNameSnapshot: productName,
          unitPrice,
          quantity,
          totalPrice,
        }),
      );
    }

    await manager.save(items);

    if (!createOrderDto.deliveryMethodId) {
      throw new BadRequestException('روش ارسال را انتخاب کنید');
    }

    const deliveryMethod = await manager.findOne(DeliveryMethod, {
      where: { id: createOrderDto.deliveryMethodId },
    });
    if (!deliveryMethod) {
      throw new NotFoundException('روش ارسال یافت نشد');
    }
    if (!deliveryMethod.isActive) {
      throw new BadRequestException('روش ارسال انتخاب شده غیرفعال است');
    }
    const deliveryMethodId = deliveryMethod.id;
    const deliveryPrice = Number(deliveryMethod.price);

    if (createOrderDto.paymentMethod) {
      const paymentAccount = await manager.findOne(PaymentAccount, {
        where: { id: createOrderDto.paymentMethod },
      });
      if (!paymentAccount || !paymentAccount.isActive) {
        throw new BadRequestException('روش پرداخت انتخاب شده معتبر نیست');
      }
      savedOrder.paymentMethod = paymentAccount.id;
    }

    const orderAmountBeforeDiscount = totalAmount + deliveryPrice;
    let discountAmount = 0;

    if (createOrderDto.discountCode) {
      const result = await this.discountService.validate(
        {
          code: createOrderDto.discountCode,
          orderAmount: orderAmountBeforeDiscount,
          userId,
        },
        manager,
      );
      if (!result.valid || !result.discount) {
        throw new BadRequestException(result.message ?? 'کد تخفیف معتبر نیست');
      }

      await this.discountService.consume(
        result.discount,
        userId,
        savedOrder.id,
        manager,
      );

      discountAmount = result.discountAmount;
      savedOrder.discountCode = result.discount.code;
      savedOrder.discountAmount = discountAmount;
    }

    savedOrder.totalAmount = Math.max(
      0,
      orderAmountBeforeDiscount - discountAmount,
    );
    savedOrder.deliveryMethodId = deliveryMethodId;
    savedOrder.deliveryPrice = deliveryPrice;
    await manager.save(savedOrder);

    const created = await manager.findOne(Order, {
      where: { id: savedOrder.id },
      relations: { items: true },
    });

    if (!created) {
      throw new NotFoundException('سفارش ایجاد نشد');
    }

    return created;
  }

  findById(id: string, storeId?: string | null): Promise<Order | null> {
    return this.ordersRepository.findOne({
      where: storeId ? { id, storeId } : { id },
      relations: {
        items: true,
        receiptHistory: true,
        user: true,
        store: true,
      },
      order: { receiptHistory: { createdAt: 'DESC' } },
    });
  }

  findByIdAndUser(id: string, userId: string): Promise<Order | null> {
    return this.ordersRepository.findOne({
      where: { id, userId },
      relations: { items: true, receiptHistory: true, user: true },
      order: { receiptHistory: { createdAt: 'DESC' } },
    });
  }

  async findAllByUser(
    userId: string,
    query: OrderQueryDto,
  ): Promise<PaginatedResponse<Order>> {
    return this.paginate({ ...query, userId });
  }

  async findAllAdmin(
    query: OrderQueryDto,
    storeId?: string | null,
  ): Promise<PaginatedResponse<Order>> {
    return this.paginate(query, storeId);
  }

  async updateStatus(
    id: string,
    updateOrderStatusDto: UpdateOrderStatusDto,
    storeId?: string | null,
  ): Promise<Order> {
    return this.withDeadlockRetry(() =>
      this.dataSource.transaction(async (manager) => {
        const order = await manager.findOne(Order, {
          where: storeId ? { id, storeId } : { id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!order) {
          throw new NotFoundException('سفارش یافت نشد');
        }

        if (order.status === updateOrderStatusDto.status) {
          return order;
        }

        if (TERMINAL_ORDER_STATUSES.has(order.status)) {
          throw new BadRequestException(
            'این سفارش در وضعیت نهایی است و وضعیت آن قابل تغییر نیست',
          );
        }

        // Stock is reserved when the order is created, so cancelling or
        // expiring an order must return those units to the catalog and give
        // the discount usage back.
        if (
          updateOrderStatusDto.status === OrderStatus.CANCELLED ||
          updateOrderStatusDto.status === OrderStatus.FAILED
        ) {
          await this.restoreStock(manager, id);
          await this.discountService.revertUsage(id, manager);
        }

        order.status = updateOrderStatusDto.status;
        return manager.save(order);
      }),
    );
  }

  private async restoreStock(
    manager: EntityManager,
    orderId: string,
  ): Promise<void> {
    const items = await manager.find(OrderItem, { where: { orderId } });
    for (const item of items) {
      if (!item.productId) continue;
      await manager.increment(
        Product,
        { id: item.productId },
        'stock',
        item.quantity,
      );
    }
  }

  async updatePaymentStatus(
    id: string,
    updatePaymentStatusDto: UpdatePaymentStatusDto,
    storeId?: string | null,
  ): Promise<Order> {
    return this.withDeadlockRetry(() =>
      this.dataSource.transaction(async (manager) => {
        const order = await manager.findOne(Order, {
          where: storeId ? { id, storeId } : { id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!order) {
          throw new NotFoundException('سفارش یافت نشد');
        }

        if (
          (order.status === OrderStatus.CANCELLED ||
            order.status === OrderStatus.FAILED) &&
          updatePaymentStatusDto.paymentStatus === PaymentStatus.PAID
        ) {
          throw new BadRequestException(
            'سفارش لغو یا منقضی‌شده قابل تأیید پرداخت نیست',
          );
        }

        order.paymentStatus = updatePaymentStatusDto.paymentStatus;

        if (updatePaymentStatusDto.paymentStatus === PaymentStatus.UNPAID) {
          const deadline = new Date();
          deadline.setHours(deadline.getHours() + 24);
          order.rejectionReason =
            updatePaymentStatusDto.rejectionReason ?? null;
          order.receiptDeadline = deadline;
          await this.rejectPendingReceipt(
            manager,
            order,
            updatePaymentStatusDto.rejectionReason ?? null,
          );
        } else {
          order.rejectionReason = null;
          order.receiptDeadline = null;
          // Only a PAID transition approves the receipt; refunding must not
          // leave a previously uploaded receipt marked as approved.
          if (updatePaymentStatusDto.paymentStatus === PaymentStatus.PAID) {
            await this.approvePendingReceipt(manager, order.id);
          }
        }

        return manager.save(order);
      }),
    );
  }

  private findLatestReceiptHistory(
    manager: EntityManager,
    orderId: string,
  ): Promise<ReceiptHistory | null> {
    return manager.findOne(ReceiptHistory, {
      where: { orderId },
      order: { createdAt: 'DESC' },
    });
  }

  /** Reject the newest pending receipt, or record the rejection when none is pending. */
  private async rejectPendingReceipt(
    manager: EntityManager,
    order: Order,
    rejectionReason: string | null,
  ): Promise<void> {
    const historyManager = manager.getRepository(ReceiptHistory);
    const latest = await this.findLatestReceiptHistory(manager, order.id);

    if (latest && latest.status === ReceiptHistoryStatus.PENDING) {
      latest.status = ReceiptHistoryStatus.REJECTED;
      latest.rejectionReason = rejectionReason;
      latest.reviewedAt = new Date();
      await historyManager.save(latest);
      return;
    }

    const history = historyManager.create({
      orderId: order.id,
      receiptImageUrl: order.receiptImageUrl,
      status: ReceiptHistoryStatus.REJECTED,
      rejectionReason,
      reviewedAt: new Date(),
    });
    await historyManager.save(history);
  }

  private async approvePendingReceipt(
    manager: EntityManager,
    orderId: string,
  ): Promise<void> {
    const latest = await this.findLatestReceiptHistory(manager, orderId);
    if (!latest || latest.status !== ReceiptHistoryStatus.PENDING) return;

    latest.status = ReceiptHistoryStatus.APPROVED;
    latest.reviewedAt = new Date();
    await manager.getRepository(ReceiptHistory).save(latest);
  }

  async updateReceipt(id: string, receiptImageUrl: string): Promise<Order> {
    return this.withDeadlockRetry(() =>
      this.dataSource.transaction(async (manager) => {
        const order = await manager.findOne(Order, {
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!order) {
          throw new NotFoundException('سفارش یافت نشد');
        }

        if (
          order.paymentStatus === PaymentStatus.PAID ||
          order.paymentStatus === PaymentStatus.REFUNDED
        ) {
          throw new BadRequestException('این سفارش در وضعیت پرداخت نهایی است');
        }

        if (
          order.status === OrderStatus.CANCELLED ||
          order.status === OrderStatus.FAILED ||
          order.status === OrderStatus.DELIVERED
        ) {
          throw new BadRequestException(
            'برای سفارش لغو، منقضی یا تحویل‌شده امکان بارگذاری فیش وجود ندارد',
          );
        }

        order.receiptImageUrl = receiptImageUrl;
        order.paymentStatus = PaymentStatus.UNPAID;
        order.rejectionReason = null;
        // Keep a review window so an unreviewed receipt cannot hold stock
        // forever.
        order.receiptDeadline = paymentDeadline();

        // A re-upload supersedes any untouched pending receipt; keeping those
        // rows would leave stale PENDING entries that nobody can act on.
        await manager.delete(ReceiptHistory, {
          orderId: order.id,
          status: ReceiptHistoryStatus.PENDING,
        });

        const historyRepository = manager.getRepository(ReceiptHistory);
        await historyRepository.save(
          historyRepository.create({
            orderId: order.id,
            receiptImageUrl,
            status: ReceiptHistoryStatus.PENDING,
          }),
        );

        return manager.save(order);
      }),
    );
  }

  async cancelByUser(userId: string, id: string): Promise<Order> {
    return this.withDeadlockRetry(() =>
      this.dataSource.transaction(async (manager) => {
        const order = await manager.findOne(Order, {
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!order || order.userId !== userId) {
          throw new NotFoundException('سفارش یافت نشد');
        }

        if (
          order.status !== OrderStatus.PENDING ||
          order.paymentStatus !== PaymentStatus.UNPAID
        ) {
          throw new BadRequestException(
            'فقط سفارش‌های در انتظار پرداخت قابل لغو هستند',
          );
        }

        await this.restoreStock(manager, order.id);
        await this.discountService.revertUsage(order.id, manager);
        await manager.delete(ReceiptHistory, {
          orderId: order.id,
          status: ReceiptHistoryStatus.PENDING,
        });

        order.status = OrderStatus.CANCELLED;
        order.receiptDeadline = null;
        return manager.save(order);
      }),
    );
  }

  async remove(id: string, storeId?: string | null): Promise<void> {
    await this.withDeadlockRetry(() =>
      this.dataSource.transaction(async (manager) => {
        const order = await manager.findOne(Order, {
          where: storeId ? { id, storeId } : { id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!order) {
          throw new NotFoundException('سفارش یافت نشد');
        }

        if (order.paymentStatus === PaymentStatus.PAID) {
          throw new BadRequestException(
            'سفارش پرداخت‌شده قابل حذف نیست؛ ابتدا وضعیت پرداخت را بازگردانید',
          );
        }

        if (
          order.status !== OrderStatus.CANCELLED &&
          order.status !== OrderStatus.FAILED &&
          order.status !== OrderStatus.DELIVERED
        ) {
          await this.restoreStock(manager, id);
        }
        await this.discountService.revertUsage(id, manager);

        await manager.delete(ReceiptHistory, { orderId: id });
        await manager.delete(OrderItem, { orderId: id });
        await manager.delete(Order, { id });
      }),
    );
  }

  private async paginate(
    query: OrderQueryDto,
    storeId?: string | null,
  ): Promise<PaginatedResponse<Order>> {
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

  private buildListQuery(
    query: OrderQueryDto,
    skip: number,
    limit: number,
    storeId?: string | null,
  ): SelectQueryBuilder<Order> {
    const qb = this.ordersRepository
      .createQueryBuilder('o')
      .leftJoinAndSelect('o.items', 'item')
      .leftJoinAndSelect('o.user', 'user')
      .leftJoinAndSelect('o.store', 'store');

    if (storeId) {
      qb.andWhere('o.storeId = :storeId', { storeId });
    }

    if (query.userId) {
      qb.andWhere('o.userId = :userId', { userId: query.userId });
    }
    if (query.status) {
      qb.andWhere('o.status = :status', { status: query.status });
    }
    if (query.paymentStatus) {
      qb.andWhere('o.paymentStatus = :paymentStatus', {
        paymentStatus: query.paymentStatus,
      });
    }
    if (query.channel) {
      qb.andWhere('o.channel = :channel', { channel: query.channel });
    }

    const search = query.search?.trim();
    if (search) {
      qb.andWhere(
        '(o.id LIKE :search OR o.orderCode LIKE :search OR o.customerName LIKE :search OR o.customerPhone LIKE :search OR user.firstName LIKE :search OR user.lastName LIKE :search OR user.phone LIKE :search)',
        { search: `%${search}%` },
      );
    }

    return qb.orderBy('o.createdAt', 'DESC').skip(skip).take(limit);
  }

  async findByOrderCode(orderCode: string): Promise<Order | null> {
    return this.ordersRepository.findOne({
      where: { orderCode },
      relations: { items: true },
    });
  }

  async searchById(term: string, limit: number): Promise<Order[]> {
    return this.ordersRepository
      .createQueryBuilder('o')
      .select(['o.id', 'o.orderCode', 'o.status', 'o.createdAt'])
      .where('o.id LIKE :term OR o.orderCode LIKE :term', { term: `${term}%` })
      .orderBy('o.createdAt', 'DESC')
      .take(limit)
      .getMany();
  }

  async assignCourier(
    id: string,
    dto: AssignCourierDto,
    storeId?: string | null,
  ): Promise<Order> {
    return this.dataSource.transaction(async (manager) => {
      const order = await manager.findOne(Order, {
        where: storeId ? { id, storeId } : { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) {
        throw new NotFoundException('سفارش یافت نشد');
      }
      if (TERMINAL_ORDER_STATUSES.has(order.status)) {
        throw new BadRequestException(
          'سفارش در وضعیت نهایی است و قابل تخصیص نیست',
        );
      }

      const courier = await manager.findOne(User, {
        where: { id: dto.courierId },
      });
      if (!courier || courier.role !== UserRole.COURIER || !courier.isActive) {
        throw new BadRequestException('کوریر انتخاب‌شده معتبر یا فعال نیست');
      }

      order.courierId = dto.courierId;
      return manager.save(order);
    });
  }

  async markAsDeliveredByCourier(
    courierDeliverDto: CourierDeliverDto,
    courierId: string,
  ): Promise<Order> {
    const found = await this.findByOrderCode(courierDeliverDto.orderCode);
    if (!found) {
      throw new NotFoundException('سفارش با این کد یافت نشد');
    }

    return this.dataSource.transaction(async (manager) => {
      const order = await manager.findOne(Order, {
        where: { id: found.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) {
        throw new NotFoundException('سفارش با این کد یافت نشد');
      }

      if (order.status === OrderStatus.DELIVERED) {
        throw new BadRequestException('این سفارش قبلاً تحویل داده شده است');
      }

      if (order.status === OrderStatus.CANCELLED) {
        throw new BadRequestException('این سفارش لغو شده است');
      }

      if (!order.courierId || order.courierId !== courierId) {
        throw new ForbiddenException('این سفارش به شما تخصیص داده نشده است');
      }

      if (
        order.status !== OrderStatus.SHIPPED ||
        order.paymentStatus !== PaymentStatus.PAID
      ) {
        throw new BadRequestException('سفارش قابل تحویل نیست');
      }

      order.status = OrderStatus.DELIVERED;
      return manager.save(order);
    });
  }

  async ownsReceipt(userId: string, filename: string): Promise<boolean> {
    const order = await this.ordersRepository
      .createQueryBuilder('order')
      .where('order.userId = :userId', { userId })
      .andWhere(
        '(order.receiptImageUrl LIKE :file OR EXISTS (SELECT 1 FROM receipt_history rh WHERE rh.orderId = order.id AND rh.receiptImageUrl LIKE :file))',
        {
          file: '%' + filename,
        },
      )
      .getOne();
    return Boolean(order);
  }

  async expireOverdueReceiptOrders(
    storeId?: string | null,
  ): Promise<Order[]> {
    const now = new Date();

    const candidates = await this.ordersRepository
      .createQueryBuilder('o')
      .select(['o.id'])
      .where('o.paymentStatus = :paymentStatus', {
        paymentStatus: PaymentStatus.UNPAID,
      })
      .andWhere('o.status = :status', { status: OrderStatus.PENDING })
      .andWhere('o.receiptDeadline IS NOT NULL')
      .andWhere('o.receiptDeadline < :now', { now })
      .andWhere(storeId ? 'o.storeId = :storeId' : '1 = 1', { storeId })
      .getMany();

    const results: Order[] = [];
    for (const candidate of candidates) {
      const saved = await this.withDeadlockRetry(() =>
        this.dataSource.transaction(async (manager) => {
          // Re-read under a row lock: an admin may have approved the payment
          // or cancelled the order after the candidate list was built.
          const order = await manager.findOne(Order, {
            where: { id: candidate.id },
            lock: { mode: 'pessimistic_write' },
          });

          if (
            !order ||
            order.status !== OrderStatus.PENDING ||
            order.paymentStatus !== PaymentStatus.UNPAID ||
            !order.receiptDeadline ||
            order.receiptDeadline.getTime() >= now.getTime()
          ) {
            return null;
          }

          await this.restoreStock(manager, order.id);
          await this.discountService.revertUsage(order.id, manager);
          order.status = OrderStatus.FAILED;
          return manager.save(order);
        }),
      );

      if (saved) {
        results.push(saved);
      }
    }

    return results;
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

  async getReceiptHistory(orderId: string): Promise<ReceiptHistory[]> {
    return this.receiptHistoryRepository.find({
      where: { orderId },
      order: { createdAt: 'DESC' },
    });
  }
}
