import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  BeforeInsert,
  BeforeUpdate,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { slugify } from '../../common/utils/slug.util';

export enum ArticleStatus {
  DRAFT = 'draft',
  PUBLISHED = 'published',
}

@Entity('articles')
@Index('IDX_articles_status', ['status'])
@Index('IDX_articles_published_at', ['publishedAt'])
@Index('IDX_articles_status_publishedAt', ['status', 'publishedAt'])
export class Article {
  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'شناسه مقاله',
  })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({
    example: 'راهنمای انتخاب کاغذ رول',
    description: 'عنوان مقاله',
  })
  @Column({ type: 'varchar', length: 300 })
  title: string;

  @ApiProperty({
    example: 'choosing-rolling-paper',
    description: 'نامک برای URL',
  })
  @Column({ type: 'varchar', length: 300, unique: true })
  slug: string;

  @ApiPropertyOptional({
    example: 'خلاصه کوتاه مقاله',
    description: 'خلاصه/توضیح کوتاه',
    nullable: true,
  })
  @Column({ type: 'text', nullable: true })
  excerpt: string | null;

  @ApiProperty({ example: 'متن کامل مقاله...', description: 'محتوای مقاله' })
  @Column({ type: 'mediumtext' })
  content: string;

  @ApiPropertyOptional({
    example: '/files/articles/cover.webp',
    description: 'تصویر کاور',
    nullable: true,
  })
  @Column({ type: 'text', nullable: true })
  coverImage: string | null;

  @ApiPropertyOptional({
    example: 'نام نویسنده',
    description: 'نام نویسنده',
    nullable: true,
  })
  @Column({ type: 'varchar', length: 150, nullable: true })
  authorName: string | null;

  @ApiProperty({
    example: 'published',
    enum: ArticleStatus,
    description: 'وضعیت انتشار',
  })
  @Column({ type: 'enum', enum: ArticleStatus, default: ArticleStatus.DRAFT })
  status: ArticleStatus;

  @ApiPropertyOptional({
    example: '2024-01-01T00:00:00Z',
    description: 'تاریخ انتشار',
    nullable: true,
  })
  @Column({ type: 'datetime', nullable: true })
  publishedAt: Date | null;

  @ApiPropertyOptional({
    example: 'عنوان سئو',
    description: 'عنوان متا برای سئو',
    nullable: true,
  })
  @Column({ type: 'varchar', length: 300, nullable: true })
  metaTitle: string | null;

  @ApiPropertyOptional({
    example: 'توضیح متا برای سئو',
    description: 'توضیح متا برای سئو',
    nullable: true,
  })
  @Column({ type: 'text', nullable: true })
  metaDescription: string | null;

  @ApiProperty({ example: 0, description: 'بازدید' })
  @Column({ type: 'int', default: 0 })
  viewCount: number;

  @ApiProperty({ example: '2024-01-01T00:00:00Z', description: 'تاریخ ایجاد' })
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty({
    example: '2024-01-01T00:00:00Z',
    description: 'تاریخ به‌روزرسانی',
  })
  @UpdateDateColumn()
  updatedAt: Date;

  @BeforeInsert()
  @BeforeUpdate()
  generateSlug() {
    if (!this.slug && this.title) {
      this.slug = slugify(this.title);
    }
  }
}
