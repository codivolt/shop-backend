import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Product } from '../products/product.entity';
import { Warehouse } from './warehouse.entity';

@Entity('warehouse_products')
@Unique('IDX_warehouse_products_warehouse_product', [
  'warehouseId',
  'productId',
])
@Index('IDX_warehouse_products_warehouseId', ['warehouseId'])
@Index('IDX_warehouse_products_productId', ['productId'])
export class WarehouseProduct {
  @ApiProperty({ description: 'شناسه ردیف انبار' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'char', length: 36 })
  warehouseId: string;

  @ManyToOne(() => Warehouse, (warehouse) => warehouse.products, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'warehouseId' })
  warehouse: Warehouse;

  @Column({ type: 'char', length: 36 })
  productId: string;

  @ManyToOne(() => Product, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'productId' })
  product: Product;

  @ApiProperty({ example: 10, description: 'تعداد موجود در این انبار' })
  @Column({ type: 'int', default: 0 })
  quantity: number;

  @ApiProperty({ description: 'تاریخ ایجاد' })
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty({ description: 'تاریخ به‌روزرسانی' })
  @UpdateDateColumn()
  updatedAt: Date;
}
