import { NestFactory } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { ConfigModule } from '../config/config.module';
import { DemoSeedModule } from './demo.module';
import { DemoSeedService } from './demo.service';

@Module({
  imports: [ConfigModule, DemoSeedModule],
})
class DemoSeedAppModule {}

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(DemoSeedAppModule);

  try {
    const seedService = app.get(DemoSeedService);
    await seedService.seed();
  } finally {
    await app.close();
  }
}

bootstrap().catch((error) => {
  console.error('خطا در اجرای سیدر دمو:', error);
  process.exit(1);
});
