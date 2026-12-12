import {
  BadRequestException,
  Injectable,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Like, Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { User, UserRole } from './users.entity';
import { ReferralTier } from './referral-tier.entity';
import { RefreshToken } from '../auth/refresh-token.entity';
import { VerificationCode } from '../auth/verification-code.entity';
import { Store } from '../stores/store.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UserQueryDto } from './dto/user-query.dto';
import { ChangePasswordDto, UpdateProfileDto } from './dto/update-profile.dto';
import {
  CreateReferralTierDto,
  UpdateReferralTierDto,
} from './dto/referral-tier.dto';
import { PaginatedResponse } from '../../common/dto/pagination.dto';
import {
  buildPaginatedResponse,
  resolvePagination,
} from '../../common/utils/pagination.util';
import {
  normalizePhone,
  phoneLookupVariants,
} from '../../common/utils/phone.util';
import {
  isDuplicateEntryError,
  isLockError,
} from '../../common/utils/typeorm-error.util';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(ReferralTier)
    private referralTierRepository: Repository<ReferralTier>,
    @InjectRepository(RefreshToken)
    private refreshTokensRepository: Repository<RefreshToken>,
    @InjectRepository(VerificationCode)
    private verificationCodesRepository: Repository<VerificationCode>,
    @InjectRepository(Store)
    private storesRepository: Repository<Store>,
  ) {}

  async create(
    createUserDto: CreateUserDto,
    currentUserRole: UserRole,
    storeId?: string | null,
  ): Promise<User> {
    const existing = await this.findByEmail(createUserDto.email);
    if (existing) {
      throw new ConflictException('ایمیل قبلاً ثبت شده است');
    }

    if (
      currentUserRole !== UserRole.SUPER_ADMIN &&
      (createUserDto.role === UserRole.ADMIN ||
        createUserDto.role === UserRole.SUPER_ADMIN)
    ) {
      throw new BadRequestException(
        'فقط مدیر فوق العاده می‌تواند نقش مدیر تخصیص دهد',
      );
    }

    const user = this.usersRepository.create({
      ...createUserDto,
      storeId: await this.resolveStoreId(storeId ?? createUserDto.storeId),
      phone: createUserDto.phone
        ? normalizePhone(createUserDto.phone)
        : createUserDto.phone,
      role: createUserDto.role ?? UserRole.CUSTOMER,
      passwordSetAt: new Date(),
    });

    try {
      return this.stripPassword(await this.usersRepository.save(user));
    } catch (error) {
      if (isDuplicateEntryError(error)) {
        throw new ConflictException('این ایمیل یا شماره تماس قبلاً ثبت شده است');
      }
      throw error;
    }
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.usersRepository.findOne({ where: { email } });
  }

  async findByEmailWithPassword(email: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('user.email = :email', { email })
      .getOne();
  }

  async findByPhone(phone: string): Promise<User | null> {
    const variants = phoneLookupVariants(phone);
    if (variants.length === 0) {
      return null;
    }

    return this.usersRepository.findOne({
      where: variants.map((variant) => ({ phone: variant })),
    });
  }

  async createByPhone(phone: string): Promise<User> {
    const normalizedPhone = normalizePhone(phone);
    const existing = await this.findByPhone(normalizedPhone);
    if (existing) {
      return existing;
    }

    const user = this.usersRepository.create({
      email: `${normalizedPhone}@phone.local`,
      password: '',
      phone: normalizedPhone,
      role: UserRole.CUSTOMER,
      isActive: true,
      phoneVerifiedAt: new Date(),
    });

    try {
      return this.stripPassword(await this.usersRepository.save(user));
    } catch (error) {
      // Two concurrent first-time verifications can both miss the lookup;
      // the unique phone index decides the winner.
      if (isDuplicateEntryError(error)) {
        const winner = await this.findByPhone(normalizedPhone);
        if (winner) return winner;
      }
      throw error;
    }
  }

  async findByPhoneWithPassword(phone: string): Promise<User | null> {
    const variants = phoneLookupVariants(phone);
    if (variants.length === 0) {
      return null;
    }

    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('user.phone IN (:...phones)', { phones: variants })
      .getOne();
  }

  async findById(id: string): Promise<User | null> {
    return this.usersRepository.findOne({
      where: { id },
      relations: { permissions: { permission: true }, store: true },
    });
  }

  async findAll(
    query: UserQueryDto,
    storeId?: string | null,
  ): Promise<PaginatedResponse<User>> {
    const pagination = resolvePagination(query);
    const search = query.search?.trim();

    const baseWhere: FindOptionsWhere<User> = {};
    if (storeId) {
      baseWhere.storeId = storeId;
    }
    if (query.role) {
      baseWhere.role = query.role;
    }
    if (query.isActive !== undefined) {
      baseWhere.isActive = query.isActive;
    }

    const where: FindOptionsWhere<User>[] | FindOptionsWhere<User> = search
      ? [
          { ...baseWhere, email: Like(`%${search}%`) },
          { ...baseWhere, firstName: Like(`%${search}%`) },
          { ...baseWhere, lastName: Like(`%${search}%`) },
          { ...baseWhere, phone: Like(`%${search}%`) },
        ]
      : baseWhere;

    const [data, total] = await this.usersRepository.findAndCount({
      where,
      relations: { store: true },
      skip: pagination.skip,
      take: pagination.limit,
      order: { createdAt: 'DESC' },
    });

    return buildPaginatedResponse(data, total, pagination);
  }

  async search(term: string, limit: number): Promise<User[]> {
    return this.usersRepository
      .createQueryBuilder('u')
      .select(['u.id', 'u.firstName', 'u.lastName', 'u.email', 'u.role'])
      .where(
        'u.email LIKE :term OR u.firstName LIKE :term OR u.lastName LIKE :term OR u.phone LIKE :term',
        { term: `${term}%` },
      )
      .orderBy('u.createdAt', 'DESC')
      .take(limit)
      .getMany();
  }

  async update(
    id: string,
    data: Partial<User>,
    currentUserRole: UserRole,
    currentUserId?: string,
    storeId?: string | null,
  ): Promise<User> {
    const user = await this.findById(id);
    if (!user || (storeId && user.storeId !== storeId)) {
      throw new NotFoundException('کاربر یافت نشد');
    }

    // Only a super admin may touch privileged accounts or grant privileged
    // roles; otherwise any admin could demote, reset or lock out another
    // admin (or promote a helper into an admin account).
    if (currentUserRole !== UserRole.SUPER_ADMIN) {
      const targetIsPrivileged =
        user.role === UserRole.ADMIN || user.role === UserRole.SUPER_ADMIN;
      if (
        targetIsPrivileged &&
        id !== currentUserId &&
        Object.keys(data).length > 0
      ) {
        throw new BadRequestException(
          'فقط مدیر فوق العاده می‌تواند حساب مدیران را تغییر دهد',
        );
      }
      if (data.role === UserRole.ADMIN || data.role === UserRole.SUPER_ADMIN) {
        throw new BadRequestException(
          'فقط مدیر فوق العاده می‌تواند نقش مدیر تخصیص دهد',
        );
      }
    }

    // Only a super admin may move a user between stores; otherwise an admin
    // could reassign users to another store by tampering with the request.
    if (
      currentUserRole !== UserRole.SUPER_ADMIN &&
      data.storeId !== undefined
    ) {
      throw new BadRequestException(
        'فقط مدیر فوق العاده می‌تواند مغازهٔ کاربر را تغییر دهد',
      );
    }

    // Column-scoped update: a full-entity save would overwrite fields changed
    // concurrently by the user (phone/profile) with this request's snapshot.
    const payload: Partial<User> = {};
    if (data.firstName !== undefined) payload.firstName = data.firstName;
    if (data.lastName !== undefined) payload.lastName = data.lastName;
    if (data.avatarUrl !== undefined) payload.avatarUrl = data.avatarUrl;
    if (data.role !== undefined) payload.role = data.role;
    if (data.storeId !== undefined) payload.storeId = data.storeId;
    if (data.isActive !== undefined) payload.isActive = data.isActive;
    if (data.phone) {
      const normalizedPhone = normalizePhone(data.phone);
      if (normalizedPhone !== user.phone) {
        // Admin-set numbers are not proven by the owner, so they must not
        // inherit a previous verification.
        payload.phoneVerifiedAt = null;
        if (user.phone && user.email === `${user.phone}@phone.local`) {
          payload.email = `${normalizedPhone}@phone.local`;
        }
      }
      payload.phone = normalizedPhone;
    }

    const passwordChanged = Boolean(data.password);
    const deactivated = data.isActive === false && user.isActive;

    if (passwordChanged) {
      // repository.update() skips entity hooks, so hash before writing.
      payload.password = await bcrypt.hash(data.password as string, 10);
      payload.passwordSetAt = new Date();
    }

    if (Object.keys(payload).length > 0) {
      try {
        await this.usersRepository.update(id, payload);
      } catch (error) {
        if (isDuplicateEntryError(error)) {
          throw new ConflictException(
            'این ایمیل یا شماره تماس قبلاً ثبت شده است',
          );
        }
        throw error;
      }
    }

    const saved = await this.findById(id);
    if (!saved) {
      throw new NotFoundException('کاربر یافت نشد');
    }

    // An admin password reset or account deactivation must invalidate every
    // existing session of that user.
    if (passwordChanged || deactivated) {
      await this.incrementTokenVersion(id);
      await this.refreshTokensRepository.delete({ userId: id });
    }

    return this.stripPassword(saved);
  }

  async updateProfile(id: string, data: UpdateProfileDto): Promise<User> {
    const user = await this.findById(id);
    if (!user) {
      throw new NotFoundException('کاربر یافت نشد');
    }

    const payload: Partial<User> = {};
    if (data.firstName !== undefined) payload.firstName = data.firstName;
    if (data.lastName !== undefined) payload.lastName = data.lastName;

    if (data.phone) {
      const normalizedPhone = normalizePhone(data.phone);
      if (normalizedPhone !== user.phone) {
        if (!data.phoneCode) {
          throw new BadRequestException(
            'برای تغییر شماره موبایل ابتدا کد تایید ارسال‌شده به شماره جدید را وارد کنید',
          );
        }

        const phoneOwner = await this.findByPhone(normalizedPhone);
        if (phoneOwner && phoneOwner.id !== id) {
          throw new ConflictException('این شماره موبایل قبلاً ثبت شده است');
        }

        await this.consumePhoneCode(normalizedPhone, data.phoneCode);

        payload.phone = normalizedPhone;
        payload.phoneVerifiedAt = new Date();
        if (!user.phone || user.email === `${user.phone}@phone.local`) {
          payload.email = `${normalizedPhone}@phone.local`;
        }
      }
    }

    if (data.nationalId && data.nationalId !== user.nationalId) {
      this.assertValidNationalId(data.nationalId);

      const nationalIdOwner = await this.usersRepository.findOne({
        where: { nationalId: data.nationalId },
      });
      if (nationalIdOwner && nationalIdOwner.id !== id) {
        throw new ConflictException('این کد ملی قبلاً ثبت شده است');
      }
      payload.nationalId = data.nationalId;
    }

    // `referralCode` in the profile payload is intentionally ignored: applying
    // a referral is a separate, validated endpoint (POST /users/me/referral).
    if (Object.keys(payload).length > 0) {
      try {
        await this.usersRepository.update(id, payload);
      } catch (error) {
        if (isDuplicateEntryError(error)) {
          throw new ConflictException(
            'این ایمیل یا شماره موبایل قبلاً ثبت شده است',
          );
        }
        throw error;
      }
    }

    const saved = await this.findById(id);
    if (!saved) {
      throw new NotFoundException('کاربر یافت نشد');
    }
    return saved;
  }

  async setAvatar(id: string, avatarUrl: string): Promise<User> {
    await this.usersRepository.update(id, { avatarUrl });
    const saved = await this.findById(id);
    if (!saved) {
      throw new NotFoundException('کاربر یافت نشد');
    }
    return saved;
  }

  /**
   * Verifies and consumes the phone-verification code under a row lock so
   * parallel guesses cannot exceed the attempt limit. Mirrors the auth flow;
   * the code TTL and attempt cap live on the VerificationCode entity.
   */
  private async consumePhoneCode(phone: string, code: string): Promise<void> {
    type Outcome = 'ok' | 'missing' | 'expired' | 'too-many' | 'invalid';

    const outcome = await this.withLockRetry(() =>
      this.verificationCodesRepository.manager.transaction(
        async (manager): Promise<Outcome> => {
          const repository = manager.getRepository(VerificationCode);
          const verificationCode = await repository.findOne({
            where: { phone },
            lock: { mode: 'pessimistic_write' },
          });

          if (!verificationCode) return 'missing';

          if (new Date() > new Date(verificationCode.expiresAt)) {
            await repository.remove(verificationCode);
            return 'expired';
          }

          if (!(await verificationCode.validateCode(code))) {
            verificationCode.attempts += 1;
            if (verificationCode.attempts >= 5) {
              await repository.remove(verificationCode);
              return 'too-many';
            }
            await repository.save(verificationCode);
            return 'invalid';
          }

          await repository.remove(verificationCode);
          return 'ok';
        },
      ),
    );

    if (outcome === 'missing') {
      throw new UnauthorizedException(
        'برای این شماره کد تاییدی ارسال نشده است',
      );
    }
    if (outcome === 'expired') {
      throw new UnauthorizedException('کد تایید منقضی شده است');
    }
    if (outcome === 'too-many') {
      throw new UnauthorizedException(
        'تعداد تلاش‌های ناموفق بیش از حد مجاز است. کد جدید درخواست کنید.',
      );
    }
    if (outcome === 'invalid') {
      throw new UnauthorizedException('کد تایید اشتباه است');
    }
  }

  /**
   * InnoDB reports gap/row lock contention (e.g. concurrent first-time code
   * sends) as a deadlock; retrying avoids surfacing it as a 500.
   */
  private async withLockRetry<T>(work: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await work();
      } catch (error) {
        if (!isLockError(error) || attempt >= 3) {
          throw error;
        }
        await new Promise((resolve) =>
          setTimeout(resolve, 20 * attempt + Math.floor(Math.random() * 40)),
        );
      }
    }
  }

  private assertValidNationalId(value: string): void {
    if (!/^\d{10}$/.test(value) || /^(\d)\1{9}$/.test(value)) {
      throw new BadRequestException('کد ملی معتبر نیست');
    }

    const check = Number(value[9]);
    let sum = 0;
    for (let i = 0; i < 9; i += 1) {
      sum += Number(value[i]) * (10 - i);
    }
    const remainder = sum % 11;
    const expected = remainder < 2 ? remainder : 11 - remainder;

    if (check !== expected) {
      throw new BadRequestException('کد ملی معتبر نیست');
    }
  }

  async changePassword(id: string, dto: ChangePasswordDto): Promise<void> {
    const user = await this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('user.id = :id', { id })
      .getOne();

    if (!user) {
      throw new NotFoundException('کاربر یافت نشد');
    }

    if (user.passwordSetAt) {
      if (!dto.currentPassword) {
        throw new BadRequestException('رمز عبور فعلی را وارد کنید');
      }
      const isValid = await user.validatePassword(dto.currentPassword);
      if (!isValid) {
        throw new BadRequestException('رمز عبور فعلی اشتباه است');
      }
    }

    // repository.update() skips the hashing hook, so hash explicitly. Writing
    // only the password columns also avoids clobbering concurrent profile edits.
    await this.usersRepository.update(id, {
      password: await bcrypt.hash(dto.newPassword, 10),
      passwordSetAt: new Date(),
    });

    await this.usersRepository.increment({ id }, 'tokenVersion', 1);
    await this.refreshTokensRepository.delete({ userId: id });
  }

  async ownsAvatar(userId: string, filename: string): Promise<boolean> {
    const user = await this.usersRepository.findOne({ where: { id: userId } });
    if (!user?.avatarUrl) return false;
    return user.avatarUrl.endsWith('/files/avatars/' + filename);
  }

  async markPasswordNotSet(id: string): Promise<void> {
    await this.usersRepository.update(id, { passwordSetAt: null });
  }

  async markPhoneVerified(id: string): Promise<void> {
    await this.usersRepository.update(id, { phoneVerifiedAt: new Date() });
  }

  async recordLoginFailure(
    id: string,
    attempts: number,
    lockedUntil: Date | null,
  ): Promise<void> {
    await this.usersRepository.update(id, {
      failedLoginAttempts: attempts,
      lockedUntil,
    });
  }

  async clearLoginFailures(id: string): Promise<void> {
    await this.usersRepository.update(id, {
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
  }

  async incrementTokenVersion(id: string): Promise<void> {
    await this.usersRepository.increment({ id }, 'tokenVersion', 1);
  }

  async remove(
    id: string,
    currentUserRole: UserRole,
    storeId?: string | null,
  ): Promise<void> {
    const user = await this.usersRepository.findOne({
      where: storeId ? { id, storeId } : { id },
    });
    if (!user) {
      throw new NotFoundException('کاربر یافت نشد');
    }

    if (currentUserRole !== UserRole.SUPER_ADMIN) {
      if (user.role === UserRole.ADMIN || user.role === UserRole.SUPER_ADMIN) {
        throw new BadRequestException(
          'فقط مدیر فوق العاده می‌تواند حساب مدیران را حذف کند',
        );
      }
    }

    await this.refreshTokensRepository.delete({ userId: id });
    await this.usersRepository.delete(id);
  }

  async applyReferralCode(userId: string, referralCode: string): Promise<void> {
    await this.usersRepository.manager.transaction(async (manager) => {
      const user = await manager.findOne(User, {
        where: { id: userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) {
        throw new NotFoundException('کاربر یافت نشد');
      }

      if (user.referredBy) {
        throw new BadRequestException(
          'کد رفرال قبلاً برای این حساب ثبت شده است',
        );
      }

      if (user.referralCode === referralCode) {
        throw new BadRequestException(
          'نمی‌توانید کد رفرال خود را استفاده کنید',
        );
      }

      const referrer = await manager.findOne(User, {
        where: { referralCode },
      });
      if (!referrer || !referrer.isActive) {
        throw new BadRequestException('کد رفرال معتبر نیست');
      }

      if (referrer.id === userId) {
        throw new BadRequestException(
          'نمی‌توانید کد رفرال خود را استفاده کنید',
        );
      }

      user.referredBy = referrer.id;
      await manager.save(user);
    });
  }

  async getReferralStats(): Promise<{
    totalUsers: number;
    usersWithReferrals: number;
    totalReferrals: number;
    topReferrers: Array<{
      id: string;
      firstName: string | null;
      lastName: string | null;
      email: string;
      referralCode: string | null;
      referralCount: number;
    }>;
  }> {
    const totalUsers = await this.usersRepository.count();

    const usersWithReferrals = await this.usersRepository
      .createQueryBuilder('u')
      .where('u.referredBy IS NOT NULL')
      .getCount();

    const totalReferrals = await this.usersRepository
      .createQueryBuilder('referrer')
      .leftJoin('User', 'referred', 'referred.referredBy = referrer.id')
      .select('referrer.id', 'id')
      .addSelect('referrer.firstName', 'firstName')
      .addSelect('referrer.lastName', 'lastName')
      .addSelect('referrer.email', 'email')
      .addSelect('referrer.referralCode', 'referralCode')
      .addSelect('COUNT(referred.id)', 'referralCount')
      .where('referrer.referralCode IS NOT NULL')
      .groupBy('referrer.id')
      .having('COUNT(referred.id) > 0')
      .orderBy('referralCount', 'DESC')
      .getRawMany();

    return {
      totalUsers,
      usersWithReferrals,
      totalReferrals: totalReferrals.reduce(
        (sum, row) => sum + Number(row.referralCount),
        0,
      ),
      topReferrers: totalReferrals.map((r) => ({
        id: r.id,
        firstName: r.firstName,
        lastName: r.lastName,
        email: r.email,
        referralCode: r.referralCode,
        referralCount: Number(r.referralCount),
      })),
    };
  }

  async getReferralTiers(): Promise<ReferralTier[]> {
    return this.referralTierRepository.find({ order: { minReferrals: 'ASC' } });
  }

  async createReferralTier(data: CreateReferralTierDto): Promise<ReferralTier> {
    const tier = this.referralTierRepository.create(data);
    return this.referralTierRepository.save(tier);
  }

  async updateReferralTier(
    id: string,
    data: UpdateReferralTierDto,
  ): Promise<ReferralTier> {
    const tier = await this.referralTierRepository.findOne({ where: { id } });
    if (!tier) {
      throw new NotFoundException('سطح رفرال یافت نشد');
    }
    this.referralTierRepository.merge(tier, data);
    return this.referralTierRepository.save(tier);
  }

  async deleteReferralTier(id: string): Promise<void> {
    await this.referralTierRepository.delete(id);
  }

  private async resolveStoreId(storeId?: string | null): Promise<string> {
    if (storeId) return storeId;
    const store = await this.storesRepository.findOne({
      where: { isActive: true },
      order: { createdAt: 'ASC' },
    });
    if (!store) {
      throw new BadRequestException(
        'هیچ مغازه فعالی وجود ندارد؛ ابتدا یک مغازه بسازید',
      );
    }
    return store.id;
  }

  private stripPassword(user: User): User {
    delete (user as Partial<User>).password;
    return user;
  }
}
