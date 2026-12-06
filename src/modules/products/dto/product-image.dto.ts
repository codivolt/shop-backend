import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsString,
  Matches,
  IsOptional,
  IsBoolean,
  IsInt,
  Min,
} from 'class-validator';
import {
  SAFE_IMAGE_URL_MESSAGE,
  SAFE_IMAGE_URL_PATTERN,
} from '../../../common/utils/url.util';

export class CreateProductImageDto {
  @ApiPropertyOptional({
    example: 'https://example.com/image.jpg',
    description: 'لینک تصویر (در صورت آپلود فایل، خودکار محاسبه می‌شود)',
  })
  @IsString()
  @Matches(SAFE_IMAGE_URL_PATTERN, { message: SAFE_IMAGE_URL_MESSAGE })
  @IsOptional()
  imageUrl?: string;

  @ApiPropertyOptional({ example: false, description: 'تصویر اصلی؟' })
  @Transform(
    ({ value }) =>
      value === true || value === 'true' || value === 1 || value === '1',
  )
  @IsBoolean()
  @IsOptional()
  isPrimary?: boolean;

  @ApiPropertyOptional({ example: 0, description: 'ترتیب نمایش' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @IsOptional()
  sortOrder?: number;
}

export class UpdateProductImageDto {
  @ApiPropertyOptional()
  @IsString()
  @Matches(SAFE_IMAGE_URL_PATTERN, { message: SAFE_IMAGE_URL_MESSAGE })
  @IsOptional()
  imageUrl?: string;

  @ApiPropertyOptional({ example: false, description: 'تصویر اصلی؟' })
  @Transform(
    ({ value }) =>
      value === true || value === 'true' || value === 1 || value === '1',
  )
  @IsBoolean()
  @IsOptional()
  isPrimary?: boolean;

  @ApiPropertyOptional({ example: 0, description: 'ترتیب نمایش' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @IsOptional()
  sortOrder?: number;
}

export class ProductImageResponse {
  @ApiProperty()
  id: string;

  @ApiProperty()
  productId: string;

  @ApiProperty()
  imageUrl: string;

  @ApiProperty()
  isPrimary: boolean;

  @ApiProperty()
  sortOrder: number;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}
