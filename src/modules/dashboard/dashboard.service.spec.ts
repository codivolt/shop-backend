import { BadRequestException } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { OrderStatus, PaymentStatus } from '../orders/order.entity';

type OrderLike = {
  id: string;
  userId: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  totalAmount: number;
  createdAt: Date;
  items: Array<{
    productId: string | null;
    productNameSnapshot: string;
    quantity: number;
    totalPrice: number;
  }>;
};

function makeOrder(partial: Partial<OrderLike>): OrderLike {
  return {
    id: partial.id ?? 'order-1',
    userId: partial.userId ?? 'user-1',
    status: partial.status ?? OrderStatus.PENDING,
    paymentStatus: partial.paymentStatus ?? PaymentStatus.PAID,
    totalAmount: partial.totalAmount ?? 0,
    createdAt: partial.createdAt ?? new Date('2024-01-02T10:00:00Z'),
    items: partial.items ?? [],
  };
}

describe('DashboardService', () => {
  const ordersRepository: any = { find: jest.fn() };
  const productsRepository: any = { find: jest.fn() };
  const service = new DashboardService(ordersRepository, productsRepository);

  beforeEach(() => {
    ordersRepository.find.mockReset();
    productsRepository.find.mockReset();
  });

  it('computes summary, best sellers and the sales series for a paid range', async () => {
    const orders: OrderLike[] = [
      makeOrder({
        id: 'o1',
        userId: 'u1',
        totalAmount: 1000,
        createdAt: new Date('2024-01-02T10:00:00Z'),
        items: [
          {
            productId: 'p1',
            productNameSnapshot: 'محصول ۱',
            quantity: 2,
            totalPrice: 600,
          },
          {
            productId: 'p2',
            productNameSnapshot: 'محصول ۲',
            quantity: 1,
            totalPrice: 400,
          },
        ],
      }),
      makeOrder({
        id: 'o2',
        userId: 'u2',
        totalAmount: 500,
        createdAt: new Date('2024-01-02T18:00:00Z'),
        items: [
          {
            productId: 'p1',
            productNameSnapshot: 'محصول ۱',
            quantity: 1,
            totalPrice: 300,
          },
          {
            productId: 'p3',
            productNameSnapshot: 'محصول ۳',
            quantity: 1,
            totalPrice: 200,
          },
        ],
      }),
      makeOrder({
        id: 'o3',
        userId: 'u3',
        status: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.UNPAID,
        totalAmount: 9999,
        createdAt: new Date('2024-01-03T09:00:00Z'),
        items: [],
      }),
    ];
    ordersRepository.find.mockResolvedValue(orders);
    productsRepository.find.mockResolvedValue([
      { id: 'p1', name: 'محصول ۱', slug: 'product-1', imageUrl: '/p1.jpg' },
    ]);

    const stats = await service.getStats({
      from: '2024-01-01',
      to: '2024-01-31',
    });

    expect(stats.range).toEqual({ from: '2024-01-01', to: '2024-01-31' });
    expect(stats.summary).toEqual({
      totalOrders: 3,
      paidOrders: 2,
      totalRevenue: 1500,
      averageOrderValue: 750,
      uniqueCustomers: 2,
    });

    expect(stats.bestSellingProducts[0]).toMatchObject({
      productId: 'p1',
      name: 'محصول ۱',
      slug: 'product-1',
      quantitySold: 3,
      revenue: 900,
    });
    expect(stats.bestSellingProducts).toHaveLength(3);

    expect(stats.salesOverTime).toHaveLength(31);
    const jan2 = stats.salesOverTime.find(
      (point) => point.date === '2024-01-02',
    );
    expect(jan2).toEqual({ date: '2024-01-02', orders: 2, revenue: 1500 });

    expect(stats.statusBreakdown).toEqual(
      expect.arrayContaining([
        { name: 'در انتظار', value: 2 },
        { name: 'لغو شده', value: 1 },
      ]),
    );
    expect(stats.paymentBreakdown).toEqual(
      expect.arrayContaining([
        { name: 'پرداخت شده', value: 2 },
        { name: 'پرداخت نشده', value: 1 },
      ]),
    );
  });

  it('rejects an invalid range where from is after to', async () => {
    await expect(
      service.getStats({ from: '2024-02-01', to: '2024-01-01' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a range longer than one year', async () => {
    await expect(
      service.getStats({ from: '2020-01-01', to: '2024-01-01' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
