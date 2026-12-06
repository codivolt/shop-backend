import { NestFactory } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { ConfigModule } from '../config/config.module';
import { BulkSeedModule } from './bulk.module';
import { BulkSeedService } from './bulk.service';

@Module({
  imports: [ConfigModule, BulkSeedModule],
})
class BulkSeedAppModule {}

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(BulkSeedAppModule);

  try {
    const seedService = app.get(BulkSeedService);
    await seedService.seed();
  } finally {
    await app.close();
  }
}

bootstrap().catch((error) => {
  console.error('خطا در اجرای سیدر انبوه:', error);
  process.exit(1);
});
