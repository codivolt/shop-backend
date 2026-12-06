import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { OrdersService } from './orders.service';

const DEFAULT_INTERVAL_MS = 5 * 60 * 1000;

@Injectable()
export class ReceiptExpiryScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReceiptExpiryScheduler.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly ordersService: OrdersService) {}

  onModuleInit(): void {
    if (process.env.RECEIPT_EXPIRY_SCHEDULER === 'false') {
      return;
    }

    const configured = Number(process.env.RECEIPT_EXPIRY_INTERVAL_MS);
    const interval =
      Number.isFinite(configured) && configured > 0
        ? configured
        : DEFAULT_INTERVAL_MS;

    this.timer = setInterval(() => {
      void this.tick();
    }, interval);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }

  private async tick(): Promise<void> {
    // expireOverdueReceiptOrders locks each order it touches, so overlapping
    // runs are safe; the guard only avoids needless duplicate work.
    if (this.running) {
      return;
    }

    this.running = true;
    try {
      const expired = await this.ordersService.expireOverdueReceiptOrders();
      if (expired.length > 0) {
        this.logger.log(`${expired.length} سفارش با فیش منقضی به‌روزرسانی شد`);
      }
    } catch (error) {
      this.logger.error(
        `به‌روزرسانی خودکار سفارش‌های منقضی ناموفق بود: ${(error as Error).message}`,
      );
    } finally {
      this.running = false;
    }
  }
}
