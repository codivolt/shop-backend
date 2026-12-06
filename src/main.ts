import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Logger, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as dotenv from 'dotenv';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { DatabaseExceptionFilter } from './common/filters/database-exception.filter';

dotenv.config();

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.use(
    helmet({
      // Swagger UI is served in dev only and needs inline styles/scripts;
      // production keeps helmet's default CSP.
      contentSecurityPolicy:
        process.env.NODE_ENV === 'production' ? undefined : false,
      // Product/receipt images are embedded from the storefront origins.
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      crossOriginEmbedderPolicy: false,
    }),
  );

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new DatabaseExceptionFilter());

  // Behind nginx every request would otherwise appear to come from the proxy
  // IP, which breaks per-client rate limiting and audit logging. Set
  // TRUST_PROXY=false when the API is exposed directly.
  const trustProxyEnv = process.env.TRUST_PROXY;
  if (trustProxyEnv !== 'false') {
    app.set(
      'trust proxy',
      trustProxyEnv === undefined || trustProxyEnv === 'true'
        ? 1
        : Number(trustProxyEnv) || trustProxyEnv,
    );
  }

  const corsOrigins = process.env.CORS_ORIGINS?.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (!corsOrigins?.length) {
    throw new Error('CORS_ORIGINS environment variable is required');
  }

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });

  // Disable Swagger in production
  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('فروشگاه اینترنتی API')
      .setDescription('مستندات API فروشگاه اینترنتی با NestJS و MySQL')
      .setVersion('1.0')
      .addBearerAuth(
        {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          name: 'JWT',
          description: 'توكن JWT را وارد کنید',
          in: 'header',
        },
        'access-token',
      )
      .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api', app, document, {
      swaggerOptions: { persistAuthorization: true },
    });
  }

  app.enableShutdownHooks();

  // `PORT` can be present but empty or invalid (dotenv never overrides an
  // existing variable), which used to make `listen` bind a random port.
  const configuredPort = Number(process.env.PORT);
  const port =
    Number.isInteger(configuredPort) && configuredPort > 0
      ? configuredPort
      : 3000;
  await app.listen(port, '0.0.0.0');

  Logger.log(`API در حال اجرا روی http://localhost:${port}`, 'Bootstrap');
  if (process.env.NODE_ENV !== 'production') {
    Logger.log(
      `Swagger در دسترس است روی http://localhost:${port}/api`,
      'Bootstrap',
    );
  }
}

bootstrap().catch((error) => {
  Logger.error('راه‌اندازی برنامه با خطا مواجه شد', error, 'Bootstrap');
  process.exit(1);
});
