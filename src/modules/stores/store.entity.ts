import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('stores')
@Index('UQ_stores_name', ['name'], { unique: true })
@Index('UQ_stores_code', ['code'], { unique: true })
@Index('IDX_stores_isActive', ['isActive'])
export class Store {
  @ApiProperty({ description: 'شناسه مغازه' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ example: 'مغازه یک', description: 'نام مغازه' })
  @Column({ type: 'varchar', length: 150 })
  name: string;

  @ApiPropertyOptional({
    example: 'STORE-1',
    description: 'کد یکتای مغازه',
    nullable: true,
  })
  @Column({ type: 'varchar', length: 50, nullable: true })
  code: string | null;

  @ApiPropertyOptional({ example: '09123456789', nullable: true })
  @Column({ type: 'varchar', length: 30, nullable: true })
  phone: string | null;

  @ApiPropertyOptional({ example: 'تهران، خیابان ولیعصر', nullable: true })
  @Column({ type: 'varchar', length: 300, nullable: true })
  address: string | null;

  @ApiProperty({ example: true })
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @ApiProperty({ description: 'تاریخ ایجاد' })
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty({ description: 'تاریخ به‌روزرسانی' })
  @UpdateDateColumn()
  updatedAt: Date;
}
