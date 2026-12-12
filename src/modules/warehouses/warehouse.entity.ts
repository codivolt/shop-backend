import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { WarehouseProduct } from './warehouse-product.entity';
import { Store } from '../stores/store.entity';

@Entity('warehouses')
@Index('IDX_warehouses_name', ['name'], { unique: true })
@Index('IDX_warehouses_isActive', ['isActive'])
@Index('IDX_warehouses_storeId', ['storeId'])
export class Warehouse {
  @ApiProperty({ description: 'شناسه انبار' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: 'شناسه مغازه' })
  @Column({ type: 'char', length: 36 })
  storeId: string;

  @ManyToOne(() => Store, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'storeId' })
  store: Store;

  @ApiProperty({ example: 'انبار مرکزی', description: 'نام انبار' })
  @Column({ type: 'varchar', length: 150 })
  name: string;

  @ApiPropertyOptional({
    example: 'تهران، خیابان ولیعصر',
    description: 'آدرس انبار',
    nullable: true,
  })
  @Column({ type: 'varchar', length: 300, nullable: true })
  address: string | null;

  @ApiPropertyOptional({
    example: 'انبار اصلی فروشگاه',
    description: 'توضیحات',
    nullable: true,
  })
  @Column({ type: 'text', nullable: true })
  description: string | null;

  @ApiProperty({ example: true, description: 'فعال/غیرفعال' })
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @OneToMany(() => WarehouseProduct, (item) => item.warehouse)
  products: WarehouseProduct[];

  @ApiProperty({ description: 'تاریخ ایجاد' })
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty({ description: 'تاریخ به‌روزرسانی' })
  @UpdateDateColumn()
  updatedAt: Date;
}
