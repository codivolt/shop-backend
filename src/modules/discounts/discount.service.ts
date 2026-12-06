import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, FindOptionsWhere, Like, Repository } from 'typeorm';
import {
  DiscountCode,
  DiscountStatus,
  DiscountType,
} from './discount-code.entity';
import { DiscountUsage } from './discount-usage.entity';
import {
  CreateDiscountCodeDto,
  UpdateDiscountCodeDto,
  ValidateDiscountCodeDto,
  DiscountCodeQueryDto,
} from './dto/discount-code.dto';
import { PaginatedResponse } from '../../common/dto/pagination.dto';
import {
  buildPaginatedResponse,
  resolvePagination,
} from '../../common/utils/pagination.util';

export interface DiscountValidationResult {
  valid: boolean;
  discount?: DiscountCode;
  discountAmount: number;
  message?: string;
}

export interface DiscountStats {
  total: number;
  active: number;
  inactive: number;
  expired: number;
  usedUp: number;
}

@Injectable()
export class DiscountService {
  constructor(
    @InjectRepository(DiscountCode)
    private discountRepository: Repository<DiscountCode>,
  ) {}

  async create(dto: CreateDiscountCodeDto): Promise<DiscountCode> {
    const existing = await this.discountRepository.findOne({
      where: { code: dto.code.toUpperCase() },
    });
    if (existing) {
      throw new BadRequestException('این کد تخفیف قبلاً وجود دارد');
    }

    const discount = this.discountRepository.create({
      ...dto,
      code: dto.code.toUpperCase(),
      status:
        dto.isActive !== false
          ? DiscountStatus.ACTIVE
          : DiscountStatus.INACTIVE,
    });

    return this.discountRepository.save(discount);
  }

  async findAll(
    query: DiscountCodeQueryDto,
  ): Promise<PaginatedResponse<DiscountCode>> {
    const pagination = resolvePagination(query);
    const search = query.search?.trim();

    const where:
      FindOptionsWhere<DiscountCode>[] | FindOptionsWhere<DiscountCode> = search
      ? [
          { code: Like(`%${search.toUpperCase()}%`) },
          { description: Like(`%${search}%`) },
        ]
      : {};

    if (query.status) {
      if (Array.isArray(where)) {
        where.forEach((item) => {
          item.status = query.status;
        });
      } else {
        where.status = query.status;
      }
    }

    const [data, total] = await this.discountRepository.findAndCount({
      where,
      skip: pagination.skip,
      take: pagination.limit,
      order: { createdAt: 'DESC' },
    });

    return buildPaginatedResponse(data, total, pagination);
  }

  async findById(id: string): Promise<DiscountCode> {
    const discount = await this.discountRepository.findOne({ where: { id } });
    if (!discount) {
      throw new NotFoundException('کد تخفیف یافت نشد');
    }
    return discount;
  }

  async findByCode(code: string): Promise<DiscountCode | null> {
    return this.discountRepository.findOne({
      where: { code: code.toUpperCase() },
    });
  }

  async update(id: string, dto: UpdateDiscountCodeDto): Promise<DiscountCode> {
    await this.findById(id);

    const payload: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(dto)) {
      if (value === undefined) continue;
      payload[key] = key === 'expiresAt' ? new Date(value as string) : value;
    }

    if (Object.keys(payload).length > 0) {
      await this.discountRepository.update(id, payload);
    }

    return this.findById(id);
  }

  async delete(id: string): Promise<void> {
    const discount = await this.findById(id);
    await this.discountRepository.remove(discount);
  }

  async getStats(): Promise<DiscountStats> {
    const [total, active, inactive, expired, usedUp] = await Promise.all([
      this.discountRepository.count(),
      this.discountRepository.count({
        where: { status: DiscountStatus.ACTIVE },
      }),
      this.discountRepository.count({
        where: { status: DiscountStatus.INACTIVE },
      }),
      this.discountRepository.count({
        where: { status: DiscountStatus.EXPIRED },
      }),
      this.discountRepository.count({
        where: { status: DiscountStatus.USED_UP },
      }),
    ]);

    return { total, active, inactive, expired, usedUp };
  }

  /**
   * Validates a discount code inside an optional transaction manager so order
   * creation can price, discount and consume usage atomically. The authoritative
   * limit checks happen in {@link consume}; reads here are only advisory.
   */
  async validate(
    dto: ValidateDiscountCodeDto,
    manager: EntityManager = this.discountRepository.manager,
  ): Promise<DiscountValidationResult> {
    const repository = manager.getRepository(DiscountCode);
    const discount = await repository.findOne({
      where: { code: dto.code.toUpperCase() },
    });

    if (!discount) {
      return {
        valid: false,
        discountAmount: 0,
        message: 'کد تخفیف معتبر نیست',
      };
    }

    if (discount.status !== DiscountStatus.ACTIVE || !discount.isActive) {
      return {
        valid: false,
        discountAmount: 0,
        message: 'کد تخفیف غیرفعال است',
      };
    }

    if (discount.expiresAt && new Date(discount.expiresAt) < new Date()) {
      await repository.update(discount.id, { status: DiscountStatus.EXPIRED });
      return {
        valid: false,
        discountAmount: 0,
        message: 'کد تخفیف منقضی شده است',
      };
    }

    if (discount.usageLimit && discount.usedCount >= discount.usageLimit) {
      await repository.update(discount.id, { status: DiscountStatus.USED_UP });
      return {
        valid: false,
        discountAmount: 0,
        message: 'محدودیت استفاده از کد تخفیف تمام شده است',
      };
    }

    if (dto.userId && discount.usageLimitPerUser) {
      const usedByUser = await manager.getRepository(DiscountUsage).count({
        where: { discountId: discount.id, userId: dto.userId },
      });
      if (usedByUser >= discount.usageLimitPerUser) {
        return {
          valid: false,
          discountAmount: 0,
          message: 'سقف استفاده شما از این کد تخفیف تکمیل شده است',
        };
      }
    }

    if (discount.minOrderAmount && dto.orderAmount < discount.minOrderAmount) {
      return {
        valid: false,
        discountAmount: 0,
        message: `حداقل مبلغ سفارش برای استفاده از این کد ${discount.minOrderAmount.toLocaleString()} تومان است`,
      };
    }

    let discountAmount = 0;
    if (discount.type === DiscountType.PERCENT) {
      discountAmount = Math.floor((dto.orderAmount * discount.value) / 100);
      if (
        discount.maxDiscountAmount &&
        discountAmount > discount.maxDiscountAmount
      ) {
        discountAmount = discount.maxDiscountAmount;
      }
    } else {
      discountAmount = discount.value;
    }

    if (discountAmount > dto.orderAmount) {
      discountAmount = dto.orderAmount;
    }

    return { valid: true, discount, discountAmount };
  }

  /**
   * Atomically reserves one usage for the given order. Locks the discount row
   * so the per-user limit and the global counter cannot be raced.
   */
  async consume(
    discount: DiscountCode,
    userId: string,
    orderId: string,
    manager: EntityManager = this.discountRepository.manager,
  ): Promise<void> {
    const locked = await manager.findOne(DiscountCode, {
      where: { id: discount.id },
      lock: { mode: 'pessimistic_write' },
    });

    if (!locked || !locked.isActive) {
      throw new BadRequestException('کد تخفیف معتبر نیست');
    }

    const usageRepository = manager.getRepository(DiscountUsage);

    if (locked.usageLimitPerUser) {
      const usedByUser = await usageRepository.count({
        where: { discountId: locked.id, userId },
      });
      if (usedByUser >= locked.usageLimitPerUser) {
        throw new BadRequestException(
          'سقف استفاده شما از این کد تخفیف تکمیل شده است',
        );
      }
    }

    const result = await manager.query<{ affectedRows?: number }>(
      'UPDATE `discount_codes` ' +
        'SET `usedCount` = `usedCount` + 1, ' +
        '`status` = CASE WHEN `usageLimit` IS NOT NULL AND `usedCount` >= `usageLimit` THEN ? ELSE `status` END ' +
        'WHERE `id` = ? AND (`usageLimit` IS NULL OR `usedCount` < `usageLimit`)',
      [DiscountStatus.USED_UP, locked.id],
    );

    if (!result?.affectedRows) {
      throw new BadRequestException('محدودیت استفاده از کد تخفیف تمام شده است');
    }

    await usageRepository.save(
      usageRepository.create({ discountId: locked.id, userId, orderId }),
    );
  }

  /**
   * Returns a previously consumed usage (order cancelled/expired/deleted) so
   * the global counter and the per-user quota stay accurate.
   */
  async revertUsage(
    orderId: string,
    manager: EntityManager = this.discountRepository.manager,
  ): Promise<void> {
    const usageRepository = manager.getRepository(DiscountUsage);
    const usage = await usageRepository.findOne({
      where: { orderId },
      lock: { mode: 'pessimistic_write' },
    });

    if (!usage) {
      return;
    }

    await usageRepository.delete({ id: usage.id });

    await manager.query(
      'UPDATE `discount_codes` ' +
        'SET `usedCount` = GREATEST(`usedCount` - 1, 0), ' +
        '`status` = CASE WHEN `status` = ? AND `isActive` = 1 THEN ? ELSE `status` END ' +
        'WHERE `id` = ?',
      [DiscountStatus.USED_UP, DiscountStatus.ACTIVE, usage.discountId],
    );
  }
}
