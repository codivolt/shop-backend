import { Module } from '@nestjs/common';
import { CacheModule } from '@nestjs/cache-manager';
import { createKeyv } from '@keyv/redis';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';
import { ProductsModule } from '../products/products.module';
import { CategoriesModule } from '../categories/categories.module';
import { BrandsModule } from '../brands/brands.module';
import { UsersModule } from '../users/users.module';
import { OrdersModule } from '../orders/orders.module';

@Module({
  imports: [
    ProductsModule,
    CategoriesModule,
    BrandsModule,
    UsersModule,
    OrdersModule,
    CacheModule.registerAsync({
      isGlobal: false,
      useFactory: () => {
        // cache-manager v7 is Keyv-based; the old redis-store adapter is not
        // compatible and silently left the cache without a store.
        const redisUrl = process.env.REDIS_URL;
        return {
          stores: redisUrl ? [createKeyv(redisUrl)] : undefined,
          ttl: 60 * 1000,
        };
      },
    }),
  ],
  controllers: [SearchController],
  providers: [SearchService],
  exports: [SearchService],
})
export class SearchModule {}
