import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  OneToMany,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { OrderItem } from './order-item.entity';
import { ReceiptHistory } from './receipt-history.entity';
import { User } from '../users/users.entity';
import { Store } from '../stores/store.entity';
import { decimalTransformer } from '../../common/transformers/decimal.transformer';

export enum OrderStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  SHIPPED = 'shipped',
  DELIVERED = 'delivered',
  CANCELLED = 'cancelled',
  FAILED = 'failed',
}

export enum PaymentStatus {
  UNPAID = 'unpaid',
  PAID = 'paid',
  REFUNDED = 'refunded',
}

export enum OrderChannel {
  ONLINE = 'online',
  POS = 'pos',
}

@Entity('orders')
@Index('UQ_orders_user_client_request', ['userId', 'clientRequestId'], {
  unique: true,
})
@Index('IDX_orders_createdAt', ['createdAt'])
@Index('IDX_orders_status_createdAt', ['status', 'createdAt'])
@Index('IDX_orders_payment_createdAt', ['paymentStatus', 'createdAt'])
@Index('IDX_orders_user_createdAt', ['userId', 'createdAt'])
@Index('IDX_orders_channel_createdAt', ['channel', 'createdAt'])
@Index('IDX_orders_store_createdAt', ['storeId', 'createdAt'])
@Index('IDX_orders_orderCode', ['orderCode'])
@Index('IDX_orders_courierId', ['courierId'])
export class Order {
  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'شناسه سفارش',
  })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: 'شناسه مغازه' })
  @Column({ type: 'char', length: 36 })
  storeId: string;

  @ManyToOne(() => Store, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'storeId' })
  store: Store;

  @ApiProperty({
    example: 'ORD-20240101-ABC123',
    description: 'کد سفارش (برای پیگیری کوریری)',
  })
  @Column({ type: 'varchar', length: 50, nullable: true })
  orderCode: string | null;

  @ApiPropertyOptional({
    description: 'کلید یکتای درخواست ثبت سفارش (جلوگیری از ثبت تکراری)',
  })
  @Column({ type: 'varchar', length: 64, nullable: true })
  clientRequestId: string | null;

  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440001',
    description: 'شناسه کاربر (برای فروش حضوری خالی است)',
    nullable: true,
  })
  @Column({ type: 'char', length: 36, nullable: true })
  userId: string | null;

  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440009',
    description: 'شناسه کوریری تخصیص‌یافته',
  })
  @Column({ type: 'char', length: 36, nullable: true })
  courierId: string | null;

  @ManyToOne(() => User, {
    nullable: true,
    createForeignKeyConstraints: false,
  })
  @JoinColumn({ name: 'userId' })
  user?: User;

  @ApiPropertyOptional({ description: 'نام خریدار (اسنپ‌شات)' })
  @Column({ type: 'varchar', length: 200, nullable: true })
  customerName: string | null;

  @ApiPropertyOptional({ description: 'شماره تماس خریدار (اسنپ‌شات)' })
  @Column({ type: 'varchar', length: 30, nullable: true })
  customerPhone: string | null;

  @ApiPropertyOptional({ description: 'آدرس خریدار (اسنپ‌شات)' })
  @Column({ type: 'text', nullable: true })
  customerAddress: string | null;

  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440002',
    description: 'شناسه آدرس (برای فروش حضوری خالی است)',
    nullable: true,
  })
  @Column({ type: 'char', length: 36, nullable: true })
  addressId: string | null;

  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440003',
    description: 'شناسه روش ارسال',
  })
  @Column({ type: 'char', length: 36, nullable: true })
  deliveryMethodId: string | null;

  @ApiProperty({ example: 50000, description: 'هزینه ارسال' })
  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  deliveryPrice: number;

  @ApiPropertyOptional({
    example: 'card_to_card',
    description: 'روش پرداخت انتخاب شده',
  })
  @Column({ type: 'varchar', length: 50, nullable: true })
  paymentMethod: string | null;

  @ApiPropertyOptional({
    example: '/uploads/receipts/abc123.jpg',
    description: 'آدرس فیش پرداخت',
  })
  @Column({ type: 'text', nullable: true })
  receiptImageUrl: string | null;

  @ApiPropertyOptional({
    example: 'فیش نامعتبر است',
    description: 'دلیل رد فیش پرداخت',
  })
  @Column({ type: 'text', nullable: true })
  rejectionReason: string | null;

  @ApiPropertyOptional({
    example: '2024-01-02T00:00:00Z',
    description: 'مهلت آخر برای بارگذاری فیش دوباره',
  })
  @Column({ type: 'timestamp', nullable: true })
  receiptDeadline: Date | null;

  @ApiProperty({
    example: 'pending',
    enum: OrderStatus,
    description: 'وضعیت سفارش',
  })
  @Column({ type: 'varchar', length: 50, default: OrderStatus.PENDING })
  status: OrderStatus;

  @ApiProperty({
    example: 'online',
    enum: OrderChannel,
    description: 'کانال ثبت سفارش',
  })
  @Column({
    type: 'varchar',
    length: 20,
    default: OrderChannel.ONLINE,
  })
  channel: OrderChannel;

  @ApiProperty({
    example: 'unpaid',
    enum: PaymentStatus,
    description: 'وضعیت پرداخت',
  })
  @Column({
    type: 'varchar',
    length: 50,
    default: PaymentStatus.UNPAID,
  })
  paymentStatus: PaymentStatus;

  @ApiPropertyOptional({
    example: 'SAVE20',
    description: 'کد تخفیف اعمال‌شده',
  })
  @Column({ type: 'varchar', length: 50, nullable: true })
  discountCode: string | null;

  @ApiProperty({ example: 0, description: 'مبلغ تخفیف اعمال‌شده' })
  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  discountAmount: number;

  @ApiProperty({ example: 1500000, description: 'مبلغ کل' })
  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  totalAmount: number;

  @ApiProperty({ example: '2024-01-01T00:00:00Z', description: 'تاریخ ایجاد' })
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty({
    example: '2024-01-01T00:00:00Z',
    description: 'تاریخ به‌روزرسانی',
  })
  @UpdateDateColumn()
  updatedAt: Date;

  @OneToMany(() => OrderItem, (item) => item.order)
  items: OrderItem[];

  @ApiPropertyOptional({
    type: () => ReceiptHistory,
    description: 'تاریخچه بارگذاری و بررسی فیش پرداخت',
  })
  @OneToMany(() => ReceiptHistory, (history) => history.order)
  receiptHistory: ReceiptHistory[];
}
