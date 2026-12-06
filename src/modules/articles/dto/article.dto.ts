import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ArticleStatus } from '../article.entity';
import {
  SAFE_IMAGE_URL_MESSAGE,
  SAFE_IMAGE_URL_PATTERN,
} from '../../../common/utils/url.util';

export class CreateArticleDto {
  @ApiProperty({
    example: 'راهنمای انتخاب کاغذ رول',
    description: 'عنوان مقاله',
  })
  @IsString()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({
    example: 'choosing-rolling-paper',
    description: 'نامک برای URL',
  })
  @IsString()
  @MaxLength(200)
  @IsOptional()
  slug?: string;

  @ApiPropertyOptional({ example: 'خلاصه کوتاه', description: 'خلاصه' })
  @IsString()
  @MaxLength(2000)
  @IsOptional()
  excerpt?: string;

  @ApiProperty({ example: 'متن کامل مقاله...', description: 'محتوای مقاله' })
  @IsString()
  @MaxLength(200000)
  content: string;

  @ApiPropertyOptional({
    example: '/files/articles/cover.webp',
    description: 'تصویر کاور',
  })
  @IsString()
  @Matches(SAFE_IMAGE_URL_PATTERN, { message: SAFE_IMAGE_URL_MESSAGE })
  @IsOptional()
  coverImage?: string;

  @ApiPropertyOptional({ example: 'نام نویسنده', description: 'نویسنده' })
  @IsString()
  @MaxLength(200)
  @IsOptional()
  authorName?: string;

  @ApiPropertyOptional({
    example: 'published',
    enum: ArticleStatus,
    description: 'وضعیت انتشار',
  })
  @IsEnum(ArticleStatus)
  @IsOptional()
  status?: ArticleStatus;

  @ApiPropertyOptional({ example: 'عنوان سئو', description: 'عنوان متا' })
  @IsString()
  @MaxLength(200)
  @IsOptional()
  metaTitle?: string;

  @ApiPropertyOptional({ example: 'توضیح سئو', description: 'توضیح متا' })
  @IsString()
  @MaxLength(500)
  @IsOptional()
  metaDescription?: string;

  @ApiPropertyOptional({ example: 0, description: 'بازدید اولیه' })
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  @IsOptional()
  viewCount?: number;
}

export class UpdateArticleDto {
  @ApiPropertyOptional()
  @IsString()
  @MaxLength(200)
  @IsOptional()
  title?: string;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(200)
  @IsOptional()
  slug?: string;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(2000)
  @IsOptional()
  excerpt?: string;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(200000)
  @IsOptional()
  content?: string;

  @ApiPropertyOptional()
  @IsString()
  @Matches(SAFE_IMAGE_URL_PATTERN, { message: SAFE_IMAGE_URL_MESSAGE })
  @IsOptional()
  coverImage?: string;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(200)
  @IsOptional()
  authorName?: string;

  @ApiPropertyOptional({ enum: ArticleStatus })
  @IsEnum(ArticleStatus)
  @IsOptional()
  status?: ArticleStatus;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(200)
  @IsOptional()
  metaTitle?: string;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(500)
  @IsOptional()
  metaDescription?: string;

  @ApiPropertyOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  @IsOptional()
  viewCount?: number;
}
