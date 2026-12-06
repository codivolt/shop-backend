import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('audit_logs')
@Index(['createdAt'])
@Index(['action', 'createdAt'])
@Index(['resource', 'createdAt'])
@Index(['userId', 'createdAt'])
export class AuditLog {
  @ApiProperty()
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiPropertyOptional({ description: 'شناسه کاربر انجام‌دهنده' })
  @Column({ type: 'char', length: 36, nullable: true })
  userId: string | null;

  @ApiPropertyOptional({ description: 'نام کاربر انجام‌دهنده' })
  @Column({ type: 'varchar', length: 200, nullable: true })
  userName: string | null;

  @ApiPropertyOptional({ description: 'شماره تماس کاربر انجام‌دهنده' })
  @Column({ type: 'varchar', length: 30, nullable: true })
  userPhone: string | null;

  @ApiPropertyOptional({ description: 'نقش کاربر انجام‌دهنده' })
  @Column({ type: 'varchar', length: 50, nullable: true })
  userRole: string | null;

  @ApiProperty({ description: 'متد HTTP' })
  @Column({ type: 'varchar', length: 10 })
  method: string;

  @ApiProperty({ description: 'مسیر درخواست' })
  @Column({ type: 'varchar', length: 500 })
  path: string;

  @ApiPropertyOptional({
    example: 'DELETE',
    description: 'نوع عمل انجام‌شده',
  })
  @Column({ type: 'varchar', length: 50, nullable: true })
  action: string | null;

  @ApiPropertyOptional({ example: 'orders', description: 'منبع تحت تأثیر' })
  @Column({ type: 'varchar', length: 100, nullable: true })
  resource: string | null;

  @ApiPropertyOptional({ description: 'شناسه رکورد تحت تأثیر' })
  @Column({ type: 'varchar', length: 64, nullable: true })
  resourceId: string | null;

  @ApiPropertyOptional({
    description: 'جزییات پاک‌سازی‌شده درخواست (بدون رمز و توکن)',
  })
  @Column({ type: 'json', nullable: true })
  details: Record<string, unknown> | null;

  @ApiPropertyOptional({ description: 'کد وضعیت پاسخ' })
  @Column({ type: 'int', nullable: true })
  statusCode: number | null;

  @ApiPropertyOptional({ description: 'پیام خطا در صورت شکست عملیات' })
  @Column({ type: 'varchar', length: 500, nullable: true })
  errorMessage: string | null;

  @ApiPropertyOptional({ description: 'آی‌پی انجام‌دهنده' })
  @Column({ type: 'varchar', length: 64, nullable: true })
  ip: string | null;

  @ApiProperty({ description: 'زمان ثبت' })
  @CreateDateColumn()
  createdAt: Date;
}
