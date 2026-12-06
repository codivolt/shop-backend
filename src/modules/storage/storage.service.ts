import {
  Injectable,
  Logger,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Minio from 'minio';

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly client: Minio.Client;
  private readonly bucket: string;
  private ready = false;

  constructor(private readonly config: ConfigService) {
    this.bucket =
      this.config.get<string>('S3_BUCKET') ||
      this.config.get<string>('MINIO_BUCKET') ||
      'shop';
    this.client = this.createClient();
  }

  private createClient(): Minio.Client {
    const s3Endpoint = this.config.get<string>('S3_ENDPOINT');

    const s3AccessKey = this.config.get<string>('S3_ACCESS_KEY_ID')?.trim();
    const s3SecretKey = this.config.get<string>('S3_SECRET_ACCESS_KEY')?.trim();

    if (s3Endpoint) {
      const url = new URL(
        s3Endpoint.includes('://') ? s3Endpoint : `https://${s3Endpoint}`,
      );
      if (!s3AccessKey || !s3SecretKey) {
        throw new Error(
          'S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are required when S3_ENDPOINT is set',
        );
      }
      return new Minio.Client({
        endPoint: url.hostname,
        port: url.port ? Number(url.port) : url.protocol === 'http:' ? 80 : 443,
        useSSL: url.protocol !== 'http:',
        region: this.config.get<string>('S3_REGION') || undefined,
        accessKey: s3AccessKey,
        secretKey: s3SecretKey,
      });
    }

    const accessKey = this.config.get<string>('MINIO_ACCESS_KEY')?.trim();
    const secretKey = this.config.get<string>('MINIO_SECRET_KEY')?.trim();
    if (!accessKey || !secretKey) {
      // Never fall back to the well-known `minioadmin` defaults.
      throw new Error(
        'MINIO_ACCESS_KEY and MINIO_SECRET_KEY are required for object storage',
      );
    }

    return new Minio.Client({
      endPoint: this.config.get<string>('MINIO_ENDPOINT') ?? 'localhost',
      port: Number(this.config.get<string>('MINIO_PORT') ?? 9000),
      useSSL: this.config.get<string>('MINIO_USE_SSL') === 'true',
      accessKey,
      secretKey,
    });
  }

  async onModuleInit(): Promise<void> {
    // A provisioned S3 bucket already exists and the credentials are scoped to
    // it, so there is nothing to create here.
    if (this.config.get<string>('S3_ENDPOINT')) {
      this.ready = true;
      return;
    }

    try {
      const exists = await this.client.bucketExists(this.bucket);
      if (!exists) {
        await this.client.makeBucket(this.bucket);
        this.logger.log(`MinIO bucket "${this.bucket}" created`);
      }
      this.ready = true;
    } catch (error) {
      this.logger.error(
        `Failed to initialize MinIO: ${(error as Error).message}`,
      );
    }
  }

  private ensureReady(): void {
    if (!this.ready) {
      throw new ServiceUnavailableException('سرویس ذخیره‌سازی در دسترس نیست');
    }
  }

  async upload(
    key: string,
    body: Buffer,
    contentType = 'application/octet-stream',
  ): Promise<void> {
    this.ensureReady();
    await this.client.putObject(this.bucket, key, body, body.length, {
      'Content-Type': contentType,
    });
  }

  async get(key: string): Promise<Buffer> {
    this.ensureReady();
    try {
      const stream = await this.client.getObject(this.bucket, key);
      const chunks: Buffer[] = [];
      await new Promise<void>((resolve, reject) => {
        stream.on('data', (chunk: Buffer) => chunks.push(chunk));
        stream.on('end', () => resolve());
        stream.on('error', (err) => reject(err));
      });
      return Buffer.concat(chunks);
    } catch (error) {
      // Log the backend reason, but do not leak it to the caller (it can
      // contain bucket keys or endpoint details).
      this.logger.warn(
        `Object storage read failed: ${(error as Error).message}`,
      );
      throw new ServiceUnavailableException('فایل در دسترس نیست');
    }
  }

  async delete(key: string): Promise<void> {
    this.ensureReady();
    await this.client.removeObject(this.bucket, key);
  }

  async stat(
    key: string,
  ): Promise<{ size: number; contentType: string } | null> {
    this.ensureReady();
    try {
      const meta = await this.client.statObject(this.bucket, key);
      return {
        size: meta.size,
        contentType:
          meta.metaData?.['content-type'] ?? 'application/octet-stream',
      };
    } catch {
      return null;
    }
  }
}
