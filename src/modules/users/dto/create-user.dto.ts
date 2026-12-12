import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsString,
  IsOptional,
  IsEmail,
  IsUUID,
  Matches,
  MinLength,
  IsEnum,
  IsBoolean,
} from 'class-validator';
import { UserRole } from '../users.entity';
import { normalizePhone } from '../../../common/utils/phone.util';
import {
  SAFE_IMAGE_URL_MESSAGE,
  SAFE_IMAGE_URL_PATTERN,
} from '../../../common/utils/url.util';

const PHONE_PATTERN = /^(?:\+98|0098|98|0)?9\d{9}$/;
const PHONE_MESSAGE = 'شماره موبایل معتبر نیست';

const normalizePhoneInput = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed ? normalizePhone(trimmed) : undefined;
};

export class CreateUserDto {
  @ApiProperty({ example: 'ali@example.com', description: 'ایمیل' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  email: string;

  @ApiProperty({ example: '123456', description: 'رمز عبور' })
  @IsString()
  @MinLength(6)
  password: string;

  @ApiPropertyOptional({ example: 'علی', description: 'نام' })
  @IsString()
  @IsOptional()
  firstName?: string;

  @ApiPropertyOptional({ example: 'أحمدی', description: 'نام خانوادگی' })
  @IsString()
  @IsOptional()
  lastName?: string;

  @ApiPropertyOptional({ example: '09123456789', description: 'شماره تماس' })
  @Transform(normalizePhoneInput)
  @IsString()
  @IsOptional()
  @Matches(PHONE_PATTERN, { message: PHONE_MESSAGE })
  phone?: string;

  @ApiPropertyOptional({
    example: 'customer',
    enum: UserRole,
    description: 'نقش کاربر',
  })
  @IsEnum(UserRole)
  @IsOptional()
  role?: UserRole;

  @ApiPropertyOptional({
    example: 'https://example.com/avatar.jpg',
    description: 'لینک عکس آواتار',
  })
  @IsString()
  @Matches(SAFE_IMAGE_URL_PATTERN, { message: SAFE_IMAGE_URL_MESSAGE })
  @IsOptional()
  avatarUrl?: string;

  @ApiPropertyOptional({ description: 'شناسه مغازه' })
  @IsUUID()
  @IsOptional()
  storeId?: string;

  @ApiPropertyOptional({ example: true, description: 'فعال/غیرفعال' })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

export class UpdateUserDto {
  @ApiPropertyOptional({
    example: '123456',
    description: 'رمز عبور جدید (اختیاری)',
  })
  @IsString()
  @MinLength(6)
  @IsOptional()
  password?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  firstName?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  lastName?: string;

  @ApiPropertyOptional()
  @Transform(normalizePhoneInput)
  @IsString()
  @IsOptional()
  @Matches(PHONE_PATTERN, { message: PHONE_MESSAGE })
  phone?: string;

  @ApiPropertyOptional()
  @IsString()
  @Matches(SAFE_IMAGE_URL_PATTERN, { message: SAFE_IMAGE_URL_MESSAGE })
  @IsOptional()
  avatarUrl?: string;

  @ApiPropertyOptional({
    example: 'customer',
    enum: UserRole,
    description: 'نقش کاربر',
  })
  @IsEnum(UserRole)
  @IsOptional()
  role?: UserRole;

  @ApiPropertyOptional({ description: 'شناسه مغازه' })
  @IsUUID()
  @IsOptional()
  storeId?: string;

  @ApiPropertyOptional({ example: true, description: 'فعال/غیرفعال' })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
