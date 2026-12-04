import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  EntityManager,
  FindOptionsWhere,
  Like,
  Repository,
} from 'typeorm';
import { DiscountCode, DiscountStatus, DiscountType } from './discount-code.entity';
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

    const where: FindOptionsWhere<DiscountCode>[] | FindOptionsWhere<DiscountCode> =
      search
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
    const discount = await this.findById(id);

    Object.assign(discount, dto);
    return this.discountRepository.save(discount);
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
   * creation can price, discount and increment usage atomically.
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
      discount.status = DiscountStatus.EXPIRED;
      await repository.save(discount);
      return {
        valid: false,
        discountAmount: 0,
        message: 'کد تخفیف منقضی شده است',
      };
    }

    if (discount.usageLimit && discount.usedCount >= discount.usageLimit) {
      discount.status = DiscountStatus.USED_UP;
      await repository.save(discount);
      return {
        valid: false,
        discountAmount: 0,
        message: 'محدودیت استفاده از کد تخفیف تمام شده است',
      };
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

  async incrementUsage(
    id: string,
    manager: EntityManager = this.discountRepository.manager,
  ): Promise<void> {
    const repository = manager.getRepository(DiscountCode);
    await repository.increment({ id }, 'usedCount', 1);

    const discount = await repository.findOne({ where: { id } });
    if (discount?.usageLimit && discount.usedCount >= discount.usageLimit) {
      discount.status = DiscountStatus.USED_UP;
      await repository.save(discount);
    }
  }
}
