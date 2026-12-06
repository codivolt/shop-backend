import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * عنوان و توضیح متای هر صفحهٔ ثابت سایت که از پنل ادمین قابل ویرایش است.
 * کلید صفحه (pageKey) مثل home / products / categories / blog / compare است.
 */
@Entity('page_seo')
export class PageSeo {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ example: 'home', description: 'کلید صفحه' })
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 100 })
  pageKey: string;

  @ApiPropertyOptional({
    example: 'خرید سیگار و توتون',
    description: 'عنوان متا (بدون نام برند)',
    nullable: true,
  })
  @Column({ type: 'varchar', length: 200, nullable: true })
  title: string | null;

  @ApiPropertyOptional({
    example: 'خرید آنلاین سیگار و توتون با ارسال سریع.',
    description: 'توضیح متا',
    nullable: true,
  })
  @Column({ type: 'varchar', length: 320, nullable: true })
  description: string | null;

  @ApiProperty({ example: '2024-01-01T00:00:00Z' })
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty({ example: '2024-01-01T00:00:00Z' })
  @UpdateDateColumn()
  updatedAt: Date;
}
