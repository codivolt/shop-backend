import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { promises as fs } from 'fs';
import * as path from 'path';
import * as Minio from 'minio';

const MIME_BY_EXTENSION: Record<string, string> = {
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
};

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly client: Minio.Client;
  private readonly bucket: string;
  private readonly diskRoot: string;
  private ready = false;

  constructor(private readonly config: ConfigService) {
    this.bucket = this.config.get<string>('MINIO_BUCKET') ?? 'shop';
    this.diskRoot =
      this.config.get<string>('UPLOAD_DIR') ?? path.join(process.cwd(), 'uploads');
    this.client = new Minio.Client({
      endPoint: this.config.get<string>('MINIO_ENDPOINT') ?? 'localhost',
      port: Number(this.config.get<string>('MINIO_PORT') ?? 9000),
      useSSL: this.config.get<string>('MINIO_USE_SSL') === 'true',
      accessKey: this.config.get<string>('MINIO_ACCESS_KEY') ?? 'minioadmin',
      secretKey: this.config.get<string>('MINIO_SECRET_KEY') ?? 'minioadmin',
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      const exists = await this.client.bucketExists(this.bucket);
      if (!exists) {
        await this.client.makeBucket(this.bucket);
        this.logger.log(`MinIO bucket "${this.bucket}" created`);
      }
      this.ready = true;
    } catch (error) {
      this.logger.warn(
        `MinIO unavailable (${(error as Error).message}); storing uploads on disk at ${this.diskRoot}`,
      );
    }
  }

  private ensureReady(): void {
    if (!this.ready) {
      throw new ServiceUnavailableException('سرویس ذخیره‌سازی در دسترس نیست');
    }
  }

  private diskPath(key: string): string {
    const root = path.resolve(this.diskRoot);
    const resolved = path.resolve(root, key);
    if (resolved !== root && !resolved.startsWith(root + path.sep)) {
      throw new Error('invalid storage key');
    }
    return resolved;
  }

  async upload(
    key: string,
    body: Buffer,
    contentType = 'application/octet-stream',
  ): Promise<void> {
    if (!this.ready) {
      const filePath = this.diskPath(key);
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(filePath, body);
      return;
    }

    this.ensureReady();
    await this.client.putObject(this.bucket, key, body, body.length, {
      'Content-Type': contentType,
    });
  }

  async get(key: string): Promise<Buffer> {
    if (!this.ready) {
      try {
        return await fs.readFile(this.diskPath(key));
      } catch {
        throw new NotFoundException('فایل یافت نشد');
      }
    }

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
      throw new ServiceUnavailableException(
        `فایل یافت نشد: ${(error as Error).message}`,
      );
    }
  }

  async delete(key: string): Promise<void> {
    if (!this.ready) {
      try {
        await fs.unlink(this.diskPath(key));
      } catch {
        // ignore missing file
      }
      return;
    }

    this.ensureReady();
    await this.client.removeObject(this.bucket, key);
  }

  async stat(
    key: string,
  ): Promise<{ size: number; contentType: string } | null> {
    if (!this.ready) {
      try {
        const info = await fs.stat(this.diskPath(key));
        return {
          size: info.size,
          contentType:
            MIME_BY_EXTENSION[path.extname(key).toLowerCase()] ??
            'application/octet-stream',
        };
      } catch {
        return null;
      }
    }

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
