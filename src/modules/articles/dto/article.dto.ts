import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { ArticleStatus } from '../article.entity';

export class CreateArticleDto {
  @ApiProperty({
    example: 'راهنمای انتخاب کاغذ رول',
    description: 'عنوان مقاله',
  })
  @IsString()
  title: string;

  @ApiPropertyOptional({
    example: 'choosing-rolling-paper',
    description: 'نامک برای URL',
  })
  @IsString()
  @IsOptional()
  slug?: string;

  @ApiPropertyOptional({ example: 'خلاصه کوتاه', description: 'خلاصه' })
  @IsString()
  @IsOptional()
  excerpt?: string;

  @ApiProperty({ example: 'متن کامل مقاله...', description: 'محتوای مقاله' })
  @IsString()
  content: string;

  @ApiPropertyOptional({
    example: '/files/articles/cover.webp',
    description: 'تصویر کاور',
  })
  @IsString()
  @IsOptional()
  coverImage?: string;

  @ApiPropertyOptional({ example: 'نام نویسنده', description: 'نویسنده' })
  @IsString()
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
  @IsOptional()
  metaTitle?: string;

  @ApiPropertyOptional({ example: 'توضیح سئو', description: 'توضیح متا' })
  @IsString()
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
  @IsOptional()
  title?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  slug?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  excerpt?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  content?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  coverImage?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  authorName?: string;

  @ApiPropertyOptional({ enum: ArticleStatus })
  @IsEnum(ArticleStatus)
  @IsOptional()
  status?: ArticleStatus;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  metaTitle?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  metaDescription?: string;

  @ApiPropertyOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  @IsOptional()
  viewCount?: number;
}
