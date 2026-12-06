import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsString,
  Matches,
  IsOptional,
  IsUUID,
  IsBoolean,
} from 'class-validator';
import {
  SAFE_IMAGE_URL_MESSAGE,
  SAFE_IMAGE_URL_PATTERN,
} from '../../../common/utils/url.util';

export class CreateCategoryDto {
  @ApiProperty({ example: 'موبایل', description: 'نام دسته‌بندی' })
  @IsString()
  name: string;

  @ApiPropertyOptional({ example: 'mobile', description: 'نامک برای URL' })
  @IsString()
  @IsOptional()
  slug?: string;

  @ApiPropertyOptional({
    example: 'تلفن همراه و تبلت',
    description: 'توضیحات',
  })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ description: 'شناسه دسته‌بندی والد' })
  @Transform(({ value }) =>
    value === '' || value === null ? undefined : value,
  )
  @IsUUID()
  @IsOptional()
  parentId?: string;

  @ApiPropertyOptional({ example: true, description: 'فعال/غیرفعال' })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @ApiPropertyOptional({
    example: '/uploads/categories/image.jpg',
    description: 'لینک تصویر دسته‌بندی',
  })
  @IsString()
  @Matches(SAFE_IMAGE_URL_PATTERN, { message: SAFE_IMAGE_URL_MESSAGE })
  @IsOptional()
  imageUrl?: string;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  slug?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional()
  @Transform(({ value }) =>
    value === '' || value === null ? undefined : value,
  )
  @IsUUID()
  @IsOptional()
  parentId?: string;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsString()
  @Matches(SAFE_IMAGE_URL_PATTERN, { message: SAFE_IMAGE_URL_MESSAGE })
  @IsOptional()
  imageUrl?: string;
}
