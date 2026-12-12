import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, Repository } from 'typeorm';
import { Order, OrderStatus, PaymentStatus } from '../orders/order.entity';
import { Product } from '../products/product.entity';
import { DashboardQueryDto } from './dto/dashboard.dto';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 366;

export interface DashboardSummary {
  totalOrders: number;
  paidOrders: number;
  totalRevenue: number;
  averageOrderValue: number;
  uniqueCustomers: number;
}

export interface BestSellingProduct {
  productId: string | null;
  name: string;
  slug: string | null;
  imageUrl: string | null;
  quantitySold: number;
  revenue: number;
}

export interface SalesPoint {
  date: string;
  orders: number;
  revenue: number;
}

export interface NameValue {
  name: string;
  value: number;
}

export interface DashboardStats {
  range: { from: string; to: string };
  summary: DashboardSummary;
  bestSellingProducts: BestSellingProduct[];
  salesOverTime: SalesPoint[];
  statusBreakdown: NameValue[];
  paymentBreakdown: NameValue[];
}

const STATUS_LABELS: Record<OrderStatus, string> = {
  [OrderStatus.PENDING]: 'در انتظار',
  [OrderStatus.PROCESSING]: 'در حال پردازش',
  [OrderStatus.SHIPPED]: 'ارسال شده',
  [OrderStatus.DELIVERED]: 'تحویل شده',
  [OrderStatus.CANCELLED]: 'لغو شده',
  [OrderStatus.FAILED]: 'ناموفق',
};

const PAYMENT_LABELS: Record<PaymentStatus, string> = {
  [PaymentStatus.UNPAID]: 'پرداخت نشده',
  [PaymentStatus.PAID]: 'پرداخت شده',
  [PaymentStatus.REFUNDED]: 'بازگشت وجه',
};

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseIsoDate(value: string): Date {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException(`تاریخ نامعتبر است: ${value}`);
  }
  return date;
}

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Order)
    private readonly ordersRepository: Repository<Order>,
    @InjectRepository(Product)
    private readonly productsRepository: Repository<Product>,
  ) {}

  async getStats(
    query: DashboardQueryDto,
    storeId?: string | null,
  ): Promise<DashboardStats> {
    const { from, to, fromStr, toStr } = this.resolveRange(query);

    // Only the columns used below are loaded; the orders table has several
    // text columns (address, receipt, rejection reason) that would otherwise
    // be transferred for every order in the range.
    const orders = await this.ordersRepository.find({
      select: {
        id: true,
        userId: true,
        status: true,
        paymentStatus: true,
        totalAmount: true,
        createdAt: true,
        items: {
          productId: true,
          productNameSnapshot: true,
          quantity: true,
          totalPrice: true,
        },
      },
      where: {
        createdAt: Between(from, to),
        ...(storeId ? { storeId } : {}),
      },
      relations: { items: true },
    });

    const paidOrders = orders.filter(
      (order) => order.paymentStatus === PaymentStatus.PAID,
    );

    const totalRevenue = paidOrders.reduce(
      (sum, order) => sum + Number(order.totalAmount),
      0,
    );
    const paidCount = paidOrders.length;
    const uniqueCustomers = new Set(paidOrders.map((order) => order.userId))
      .size;

    const summary: DashboardSummary = {
      totalOrders: orders.length,
      paidOrders: paidCount,
      totalRevenue,
      averageOrderValue: paidCount > 0 ? totalRevenue / paidCount : 0,
      uniqueCustomers,
    };

    const bestSellingProducts = await this.buildBestSellers(paidOrders);
    const salesOverTime = this.buildSalesSeries(paidOrders, from, to);
    const statusBreakdown = this.buildBreakdown(
      orders.map((order) => order.status),
      STATUS_LABELS,
    );
    const paymentBreakdown = this.buildBreakdown(
      orders.map((order) => order.paymentStatus),
      PAYMENT_LABELS,
    );

    return {
      range: { from: fromStr, to: toStr },
      summary,
      bestSellingProducts,
      salesOverTime,
      statusBreakdown,
      paymentBreakdown,
    };
  }

  private resolveRange(query: DashboardQueryDto): {
    from: Date;
    to: Date;
    fromStr: string;
    toStr: string;
  } {
    const now = new Date();
    const toStr = query.to ?? toIsoDate(now);
    const defaultFrom = new Date(now.getTime() - 29 * DAY_MS);
    const fromStr = query.from ?? toIsoDate(defaultFrom);

    const from = parseIsoDate(fromStr);
    const to = parseIsoDate(toStr);
    to.setUTCHours(23, 59, 59, 999);

    if (from.getTime() > to.getTime()) {
      throw new BadRequestException(
        'بازه تاریخ نامعتبر است: شروع بعد از پایان است',
      );
    }

    const rangeDays = Math.ceil((to.getTime() - from.getTime()) / DAY_MS);
    if (rangeDays > MAX_RANGE_DAYS) {
      throw new BadRequestException('بازه تاریخ نباید بیشتر از یک سال باشد');
    }

    return { from, to, fromStr, toStr };
  }

  private async buildBestSellers(
    paidOrders: Order[],
  ): Promise<BestSellingProduct[]> {
    const aggregated = new Map<
      string,
      {
        productId: string | null;
        name: string;
        quantitySold: number;
        revenue: number;
      }
    >();

    for (const order of paidOrders) {
      for (const item of order.items ?? []) {
        const key = item.productId ?? item.productNameSnapshot;
        const existing = aggregated.get(key);
        if (existing) {
          existing.quantitySold += item.quantity;
          existing.revenue += Number(item.totalPrice);
        } else {
          aggregated.set(key, {
            productId: item.productId,
            name: item.productNameSnapshot,
            quantitySold: item.quantity,
            revenue: Number(item.totalPrice),
          });
        }
      }
    }

    const sorted = [...aggregated.values()]
      .sort((a, b) => b.quantitySold - a.quantitySold)
      .slice(0, 10);

    const productIds = sorted
      .map((entry) => entry.productId)
      .filter((id): id is string => Boolean(id));

    const products = productIds.length
      ? await this.productsRepository.find({ where: { id: In(productIds) } })
      : [];
    const productById = new Map(
      products.map((product) => [product.id, product]),
    );

    return sorted.map((entry) => {
      const product = entry.productId
        ? productById.get(entry.productId)
        : undefined;
      return {
        productId: entry.productId,
        name: product?.name ?? entry.name,
        slug: product?.slug ?? null,
        imageUrl: product?.imageUrl ?? null,
        quantitySold: entry.quantitySold,
        revenue: entry.revenue,
      };
    });
  }

  private buildSalesSeries(
    paidOrders: Order[],
    from: Date,
    to: Date,
  ): SalesPoint[] {
    const totals = new Map<string, { orders: number; revenue: number }>();

    for (const order of paidOrders) {
      const key = toIsoDate(order.createdAt);
      const existing = totals.get(key);
      if (existing) {
        existing.orders += 1;
        existing.revenue += Number(order.totalAmount);
      } else {
        totals.set(key, { orders: 1, revenue: Number(order.totalAmount) });
      }
    }

    const series: SalesPoint[] = [];
    for (let day = from.getTime(); day <= to.getTime(); day += DAY_MS) {
      const key = toIsoDate(new Date(day));
      const entry = totals.get(key);
      series.push({
        date: key,
        orders: entry?.orders ?? 0,
        revenue: entry?.revenue ?? 0,
      });
    }

    return series;
  }

  private buildBreakdown<K extends string>(
    values: K[],
    labels: Record<K, string>,
  ): NameValue[] {
    const counts = new Map<K, number>();
    for (const value of values) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return [...counts.entries()].map(([value, count]) => ({
      name: labels[value] ?? value,
      value: count,
    }));
  }
}
