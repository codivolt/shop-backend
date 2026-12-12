import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrdersService } from './orders.service';
import { OrdersController } from './orders.controller';
import { Order } from './order.entity';
import { OrderItem } from './order-item.entity';
import { ReceiptHistory } from './receipt-history.entity';
import { ReceiptExpiryScheduler } from './receipt-expiry.scheduler';
import { NotificationsModule } from '../notifications/notifications.module';
import { DiscountModule } from '../discounts/discount.module';
import { PaymentAccount } from '../payment-accounts/payment-account.entity';
import { UsersModule } from '../users/users.module';
import { Store } from '../stores/store.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Order,
      OrderItem,
      ReceiptHistory,
      PaymentAccount,
      Store,
    ]),
    NotificationsModule,
    DiscountModule,
    UsersModule,
  ],
  providers: [OrdersService, ReceiptExpiryScheduler],
  controllers: [OrdersController],
  exports: [OrdersService],
})
export class OrdersModule {}
