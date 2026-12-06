import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '../config/config.module';
import { User } from '../modules/users/users.entity';
import { Category } from '../modules/categories/category.entity';
import { Brand } from '../modules/brands/brand.entity';
import { Product } from '../modules/products/product.entity';
import { Order } from '../modules/orders/order.entity';
import { OrderItem } from '../modules/orders/order-item.entity';
import { Address } from '../modules/addresses/address.entity';
import { DeliveryMethod } from '../modules/delivery/delivery-method.entity';
import { BulkSeedService } from './bulk.service';

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([
      User,
      Category,
      Brand,
      Product,
      Order,
      OrderItem,
      Address,
      DeliveryMethod,
    ]),
  ],
  providers: [BulkSeedService],
  exports: [BulkSeedService],
})
export class BulkSeedModule {}
