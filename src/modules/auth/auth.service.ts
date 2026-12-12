import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
  ConflictException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, LessThan, Repository } from 'typeorm';
import * as crypto from 'crypto';
import * as bcrypt from 'bcryptjs';
import { UsersService } from '../users/users.service';
import { PermissionsService } from '../permissions/permissions.service';
import { RegisterDto, AuthResponse } from './dto/auth.dto';
import { User, UserRole } from '../users/users.entity';
import { VerificationCode } from './verification-code.entity';
import { RefreshToken } from './refresh-token.entity';
import { SmsSendCounter } from './sms-send-counter.entity';
import { SmsService } from './sms.service';
import { SendCodeDto, VerifyCodeDto } from './dto/phone-auth.dto';
import { normalizePhone } from '../../common/utils/phone.util';
import { isLockError } from '../../common/utils/typeorm-error.util';

const CODE_TTL_MINUTES = 5;
const RESEND_COOLDOWN_SECONDS = 60;
const REFRESH_TOKEN_TTL_DAYS = 30;
const ACCESS_TOKEN_TTL = '15m';
const MAX_FAILED_LOGINS = 10;
const LOCKOUT_MINUTES = 15;
const SMS_DAILY_LIMIT = 10;
const PHONE_GENERIC_ERROR = 'شماره موبایل یا رمز عبور اشتباه است';
// Static bcrypt hash used to spend the same CPU time when the account exists
// and when it does not, so login cannot be used for phone enumeration.
const DUMMY_PASSWORD_HASH =
  '$2b$10$33x7DJWnUZiI2fDN/jNIHOCGXxyEwDayGtvdRxhsa6tKE0AfkSt6W';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
    private readonly dataSource: DataSource,
    @InjectRepository(VerificationCode)
    private verificationCodesRepository: Repository<VerificationCode>,
    @InjectRepository(RefreshToken)
    private refreshTokensRepository: Repository<RefreshToken>,
    private smsService: SmsService,
    private permissionsService: PermissionsService,
  ) {}

  async register(registerDto: RegisterDto): Promise<AuthResponse> {
    const existing = await this.usersService.findByEmail(registerDto.email);
    if (existing) {
      throw new ConflictException('ثبت‌نام با این اطلاعات ممکن نیست');
    }

    if (registerDto.phone) {
      // Identical response whether or not the phone exists: registration must
      // not reveal which numbers have accounts.
      throw new ConflictException('ثبت‌نام با این اطلاعات ممکن نیست');
    }

    const user = await this.usersService.create(
      {
        email: registerDto.email,
        password: registerDto.password,
        firstName: registerDto.firstName,
        lastName: registerDto.lastName,
      },
      UserRole.CUSTOMER,
    );

    return this.generateToken(user);
  }

  async validateUserByPhone(phone: string, password: string): Promise<User> {
    const user = await this.usersService.findByPhoneWithPassword(phone);
    if (!user) {
      await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
      throw new UnauthorizedException(PHONE_GENERIC_ERROR);
    }

    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      throw new UnauthorizedException(PHONE_GENERIC_ERROR);
    }

    if (!(await user.validatePassword(password))) {
      const attempts = user.failedLoginAttempts + 1;
      if (attempts >= MAX_FAILED_LOGINS) {
        await this.usersService.recordLoginFailure(
          user.id,
          0,
          new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000),
        );
      } else {
        await this.usersService.recordLoginFailure(user.id, attempts, null);
      }
      throw new UnauthorizedException(PHONE_GENERIC_ERROR);
    }

    if (!user.isActive) {
      throw new UnauthorizedException('حساب کاربری غیرفعال است');
    }

    if (user.failedLoginAttempts > 0 || user.lockedUntil) {
      await this.usersService.clearLoginFailures(user.id);
    }

    delete (user as Partial<User>).password;
    return user;
  }

  async login(user: User): Promise<AuthResponse> {
    const userWithPermissions = await this.usersService.findById(user.id);
    return this.generateToken(userWithPermissions || user);
  }

  async sendCode(
    sendCodeDto: SendCodeDto,
  ): Promise<{ message: string; devCode?: string }> {
    const phone = normalizePhone(sendCodeDto.phone);
    if (!/^09\d{9}$/.test(phone)) {
      throw new BadRequestException('شماره تلفن نامعتبر است');
    }

    const code = crypto.randomInt(100000, 1000000).toString();
    const dailyLimit =
      Number(process.env.SMS_DAILY_LIMIT) > 0
        ? Number(process.env.SMS_DAILY_LIMIT)
        : SMS_DAILY_LIMIT;

    // The unique `phone` key plus the row lock serialize concurrent sends:
    // only one code row can exist, and cooldown is enforced against it.
    const verificationCodeId = await this.withLockRetry(() =>
      this.dataSource.transaction(async (manager) => {
        // The send budget is stored separately from the code row so it
        // survives verification deleting that row.
        const counterRepository = manager.getRepository(SmsSendCounter);
        const now = new Date();
        const counter = await counterRepository.findOne({
          where: { phone },
          lock: { mode: 'pessimistic_write' },
        });

        if (!counter) {
          await counterRepository.save(
            counterRepository.create({
              phone,
              count: 1,
              windowStartedAt: now,
            }),
          );
        } else {
          const windowElapsed =
            now.getTime() - new Date(counter.windowStartedAt).getTime();
          if (windowElapsed >= 24 * 60 * 60 * 1000) {
            counter.count = 1;
            counter.windowStartedAt = now;
          } else if (counter.count >= dailyLimit) {
            throw new HttpException(
              'سقف ارسال روزانه کد تایید برای این شماره پر شده است',
              HttpStatus.TOO_MANY_REQUESTS,
            );
          } else {
            counter.count += 1;
          }
          await counterRepository.save(counter);
        }

        const repository = manager.getRepository(VerificationCode);
        const existing = await repository.findOne({
          where: { phone },
          lock: { mode: 'pessimistic_write' },
        });

        if (existing) {
          const elapsedSeconds =
            (Date.now() - new Date(existing.createdAt).getTime()) / 1000;
          if (elapsedSeconds < RESEND_COOLDOWN_SECONDS) {
            throw new HttpException(
              'برای ارسال مجدد کد کمی صبر کنید',
              HttpStatus.TOO_MANY_REQUESTS,
            );
          }
          await repository.remove(existing);
        }

        const verificationCode = repository.create({ phone });
        await verificationCode.setCode(code);
        verificationCode.expiresAt = new Date(
          Date.now() + CODE_TTL_MINUTES * 60 * 1000,
        );
        await repository.save(verificationCode);
        return verificationCode.id;
      }),
    );

    try {
      await this.smsService.sendCode(phone, code);
    } catch (error) {
      // The code was never delivered, so drop it to allow an immediate retry.
      await this.verificationCodesRepository
        .delete({ id: verificationCodeId })
        .catch(() => undefined);
      // The SMS never left the server, so give the daily budget back.
      await this.dataSource
        .createQueryBuilder()
        .update(SmsSendCounter)
        .set({ count: () => 'count - 1' })
        .where('phone = :phone AND count > 0', { phone })
        .execute()
        .catch(() => undefined);
      this.logger.error(
        `ارسال کد تایید به ${phone} ناموفق بود: ${(error as Error).message}`,
      );

      if (error instanceof HttpException) {
        throw error;
      }
      throw new ServiceUnavailableException(
        'ارسال پیامک با خطا مواجه شد؛ لطفاً دوباره تلاش کنید',
      );
    }

    // Exposing the code is an explicit, non-production opt-in: NODE_ENV alone
    // must never leak OTPs to any client that can reach the endpoint.
    if (
      process.env.NODE_ENV !== 'production' &&
      process.env.OTP_DEBUG === 'true'
    ) {
      return { message: 'کد تایید ارسال شد', devCode: code };
    }

    return { message: 'کد تایید ارسال شد' };
  }

  /**
   * Two first-time sends for the same phone take compatible gap locks and
   * then both try to insert, which InnoDB may report as a deadlock. Retrying
   * keeps that race from surfacing as a 500.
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

  async verifyCode(verifyCodeDto: VerifyCodeDto): Promise<AuthResponse> {
    const phone = normalizePhone(verifyCodeDto.phone);

    type VerifyOutcome =
      'ok' | 'missing' | 'expired' | 'too-many-attempts' | 'invalid';

    // Attempts are mutated under the row lock so parallel guesses cannot
    // bypass the five-attempt limit. The transaction commits either way; the
    // error is thrown after commit so the attempt/removal is persisted.
    const outcome = await this.dataSource.transaction<VerifyOutcome>(
      async (manager) => {
        const repository = manager.getRepository(VerificationCode);
        const verificationCode = await repository.findOne({
          where: { phone },
          lock: { mode: 'pessimistic_write' },
        });

        if (!verificationCode) {
          return 'missing';
        }

        if (new Date() > new Date(verificationCode.expiresAt)) {
          await repository.remove(verificationCode);
          return 'expired';
        }

        if (!(await verificationCode.validateCode(verifyCodeDto.code))) {
          verificationCode.attempts += 1;
          if (verificationCode.attempts >= 5) {
            await repository.remove(verificationCode);
            return 'too-many-attempts';
          }
          await repository.save(verificationCode);
          return 'invalid';
        }

        await repository.remove(verificationCode);
        return 'ok';
      },
    );

    if (outcome === 'missing') {
      throw new UnauthorizedException('کد تایید یافت نشد');
    }
    if (outcome === 'expired') {
      throw new UnauthorizedException('کد تایید منقضی شده است');
    }
    if (outcome === 'too-many-attempts') {
      throw new UnauthorizedException(
        'تعداد تلاش‌های ناموفق بیش از حد مجاز است. کد جدید درخواست کنید.',
      );
    }
    if (outcome === 'invalid') {
      throw new UnauthorizedException('کد تایید اشتباه است');
    }

    let user = await this.usersService.findByPhone(phone);
    if (!user) {
      user = await this.usersService.createByPhone(phone);
    } else {
      if (!user.isActive) {
        throw new UnauthorizedException('حساب کاربری غیرفعال است');
      }

      if (!user.phoneVerifiedAt) {
        await this.usersService.markPhoneVerified(user.id);
        user.phoneVerifiedAt = new Date();
      }
    }

    return this.generateToken(user);
  }

  async generateToken(user: User): Promise<AuthResponse> {
    const payload = {
      email: user.email,
      sub: user.id,
      role: user.role,
      tokenVersion: user.tokenVersion,
    };

    const userPermissions = (user.permissions || []).map(
      (p) => p.permission.key,
    );

    const rolePermissions =
      user.role === UserRole.SUPER_ADMIN
        ? []
        : await this.permissionsService.getRolePermissions();
    const roleKeys = (rolePermissions[user.role] || []).filter(
      (key) => !userPermissions.includes(key),
    );

    const permissions = [...userPermissions, ...roleKeys];

    const accessToken = this.jwtService.sign(payload, {
      expiresIn: ACCESS_TOKEN_TTL,
    });

    // Generate refresh token
    const refreshToken = crypto.randomBytes(64).toString('hex');
    const refreshTokenEntity = this.refreshTokensRepository.create({
      userId: user.id,
      tokenHash: refreshToken,
      expiresAt: new Date(
        Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
      ),
    });
    await this.refreshTokensRepository.save(refreshTokenEntity);

    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        phone: user.phone,
        avatarUrl: user.avatarUrl,
        passwordSetAt: user.passwordSetAt,
        role: user.role,
        storeId: user.storeId ?? null,
        permissions,
      },
    };
  }

  async refreshTokens(refreshToken: string): Promise<AuthResponse> {
    if (refreshToken.length < 16) {
      throw new UnauthorizedException('refresh token نامعتبر است');
    }

    // Expired rows are dead weight; purge them opportunistically.
    await this.refreshTokensRepository.delete({
      expiresAt: LessThan(new Date()),
    });

    const refreshTokenEntities = await this.refreshTokensRepository.find({
      where: { tokenPrefix: refreshToken.slice(0, 16) },
    });

    let validEntity: RefreshToken | null = null;
    for (const entity of refreshTokenEntities) {
      if (await entity.validateToken(refreshToken)) {
        validEntity = entity;
        break;
      }
    }

    if (!validEntity) {
      throw new UnauthorizedException(
        'توکن تازه‌سازی نامعتبر یا منقضی شده است',
      );
    }

    if (validEntity.isExpired()) {
      await this.refreshTokensRepository.delete({ id: validEntity.id });
      throw new UnauthorizedException(
        'توکن تازه‌سازی نامعتبر یا منقضی شده است',
      );
    }

    // A valid but already-revoked token is a replay of a rotated token:
    // revoke the whole family so the attacker and the victim are both logged
    // out and the victim has to authenticate again.
    if (validEntity.revokedAt) {
      await this.revokeAllTokens(validEntity.userId);
      throw new UnauthorizedException(
        'توکن تازه‌سازی نامعتبر است. لطفاً مجدداً وارد شوید.',
      );
    }

    // Consume exactly once: the conditional update makes concurrent reuse a
    // detected replay.
    const consumed = await this.refreshTokensRepository
      .createQueryBuilder()
      .update(RefreshToken)
      .set({ revokedAt: new Date() })
      .where('id = :id AND revokedAt IS NULL', { id: validEntity.id })
      .execute();
    if (consumed.affected !== 1) {
      await this.revokeAllTokens(validEntity.userId);
      throw new UnauthorizedException(
        'توکن تازه‌سازی نامعتبر است. لطفاً مجدداً وارد شوید.',
      );
    }

    const user = await this.usersService.findById(validEntity.userId);
    if (!user || !user.isActive) {
      throw new UnauthorizedException('کاربر یافت نشد یا غیرفعال است');
    }

    return this.generateToken(user);
  }

  async logout(userId: string): Promise<void> {
    await this.refreshTokensRepository.delete({ userId });
  }

  async revokeAllTokens(userId: string): Promise<void> {
    await this.refreshTokensRepository.delete({ userId });
    await this.usersService.incrementTokenVersion(userId);
  }
}
