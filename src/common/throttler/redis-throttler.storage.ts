import { Logger } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import Redis from 'ioredis';

interface StorageRecord {
  totalHits: number;
  timeToExpire: number;
  isBlocked: boolean;
  timeToBlockExpire: number;
}

interface MemoryRecord {
  hits: number;
  expiresAt: number;
  blockedUntil: number;
}

/**
 * Shared rate-limit storage so the limit is enforced across every backend
 * instance. Falls back to a per-process map when Redis is unreachable instead
 * of failing every request with a 500.
 */
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger(RedisThrottlerStorage.name);
  private readonly redis: Redis;
  private readonly memory = new Map<string, MemoryRecord>();
  private redisHealthy = true;

  constructor(url: string) {
    this.redis = new Redis(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    this.redis.on('error', (error) => {
      if (this.redisHealthy) {
        this.logger.warn(
          `ذخیره‌ساز Redis برای محدودیت نرخ در دسترس نیست؛ استفاده از حافظه محلی: ${error.message}`,
        );
      }
      this.redisHealthy = false;
    });
    this.redis.on('ready', () => {
      this.redisHealthy = true;
    });
    this.redis.connect().catch(() => undefined);
    process.once('exit', () => this.redis.disconnect());
  }

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<StorageRecord> {
    if (this.redisHealthy) {
      try {
        return await this.incrementRedis(
          key,
          ttl,
          limit,
          blockDuration,
          throttlerName,
        );
      } catch {
        this.redisHealthy = false;
      }
    }

    return this.incrementMemory(key, ttl, limit, blockDuration, throttlerName);
  }

  private async incrementRedis(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<StorageRecord> {
    const hitsKey = `throttle:${throttlerName}:${key}`;
    const blockKey = `${hitsKey}:block`;

    const blockedTtl = await this.redis.pttl(blockKey);
    if (blockedTtl > 0) {
      const expiry = await this.redis.pttl(hitsKey);
      return {
        totalHits: limit + 1,
        timeToExpire: expiry > 0 ? expiry : ttl,
        isBlocked: true,
        timeToBlockExpire: blockedTtl,
      };
    }

    const totalHits = await this.redis.incr(hitsKey);
    if (totalHits === 1) {
      await this.redis.pexpire(hitsKey, ttl);
    }

    let timeToExpire = await this.redis.pttl(hitsKey);
    if (timeToExpire < 0) timeToExpire = ttl;

    const isBlocked = totalHits > limit;
    let timeToBlockExpire = 0;
    if (isBlocked) {
      const blockFor = blockDuration > 0 ? blockDuration : ttl;
      await this.redis.set(blockKey, '1', 'PX', blockFor, 'NX');
      timeToBlockExpire = await this.redis.pttl(blockKey);
      if (timeToBlockExpire < 0) timeToBlockExpire = blockFor;
    }

    return { totalHits, timeToExpire, isBlocked, timeToBlockExpire };
  }

  private incrementMemory(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): StorageRecord {
    const memoryKey = `${throttlerName}:${key}`;
    const now = Date.now();
    const record = this.memory.get(memoryKey);

    if (record && record.blockedUntil > now) {
      return {
        totalHits: limit + 1,
        timeToExpire: Math.max(record.expiresAt - now, 0),
        isBlocked: true,
        timeToBlockExpire: record.blockedUntil - now,
      };
    }

    const active: MemoryRecord =
      record && record.expiresAt > now
        ? record
        : { hits: 0, expiresAt: now + ttl, blockedUntil: 0 };

    active.hits += 1;
    if (active.hits > limit) {
      const blockFor = blockDuration > 0 ? blockDuration : ttl;
      active.blockedUntil = now + blockFor;
    }

    this.memory.set(memoryKey, active);

    return {
      totalHits: active.hits,
      timeToExpire: Math.max(active.expiresAt - now, 0),
      isBlocked: active.hits > limit,
      timeToBlockExpire:
        active.blockedUntil > now ? active.blockedUntil - now : 0,
    };
  }
}
