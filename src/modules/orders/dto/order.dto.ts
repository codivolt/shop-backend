import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsString,
  IsUUID,
  IsArray,
  ArrayMinSize,
  ArrayMaxSize,
  ValidateNested,
  IsOptional,
  IsEnum,
  IsInt,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { OrderStatus, PaymentStatus } from '../order.entity';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class CourierDeliverDto {
  @ApiProperty({
    example: 'ORD-20240101-ABC123',
    description: 'کد سفارش برای تحویل',
  })
  @IsString()
  orderCode: string;
}

export class AssignCourierDto {
  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440009',
    description: 'شناسه کوریری',
  })
  @IsUUID()
  courierId: string;
}

export class CreateOrderItemDto {
  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440003',
    description: 'شناسه محصول',
  })
  @IsUUID()
  productId: string;

  @ApiProperty({ example: 2, description: 'تعداد' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  quantity: number;
}

export class CreateOrderDto {
  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440002',
    description: 'شناسه آدرس',
  })
  @IsUUID()
  addressId: string;

  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440003',
    description: 'شناسه روش ارسال',
  })
  @IsUUID()
  deliveryMethodId: string;

  @ApiPropertyOptional({
    example: 'card_to_card',
    description: 'روش پرداخت انتخاب شده',
  })
  @IsString()
  @IsOptional()
  paymentMethod?: string;

  @ApiPropertyOptional({
    example: 'SAVE20',
    description: 'کد تخفیف (اعتبارسنجی و اعمال در سرور)',
  })
  @IsString()
  @IsOptional()
  @MaxLength(50)
  discountCode?: string;

  @ApiPropertyOptional({
    example: '6f1c2f3a-9b9e-4b6f-9a5d-2c3d4e5f6a7b',
    description:
      'کلید یکتای درخواست برای جلوگیری از ثبت سفارش تکراری (از هدر Idempotency-Key هم پذیرفته می‌شود)',
  })
  @IsString()
  @IsOptional()
  @MaxLength(64)
  clientRequestId?: string;

  @ApiProperty({
    example: [
      {
        productId: '...',
        productNameSnapshot: 'گوشی',
        unitPrice: 1500000,
        quantity: 2,
      },
    ],
    description: 'لیست آیتم‌های سفارش',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items: CreateOrderItemDto[];
}

export class UpdateOrderStatusDto {
  @ApiProperty({
    example: 'processing',
    enum: OrderStatus,
    description: 'وضعیت جدید سفارش',
  })
  @IsEnum(OrderStatus)
  status: OrderStatus;
}

export class UpdatePaymentStatusDto {
  @ApiProperty({
    example: 'paid',
    enum: PaymentStatus,
    description: 'وضعیت پرداخت جدید',
  })
  @IsEnum(PaymentStatus)
  paymentStatus: PaymentStatus;

  @ApiPropertyOptional({
    example: 'فیش نامعتبر است',
    description: 'دلیل رد فیش پرداخت',
  })
  @IsString()
  @IsOptional()
  rejectionReason?: string | null;
}

export class OrderQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: OrderStatus })
  @IsOptional()
  @IsEnum(OrderStatus)
  status?: OrderStatus;

  @ApiPropertyOptional({ enum: PaymentStatus })
  @IsOptional()
  @IsEnum(PaymentStatus)
  paymentStatus?: PaymentStatus;

  @ApiPropertyOptional({ description: 'فیلتر بر اساس شناسه کاربر' })
  @IsOptional()
  @IsUUID()
  userId?: string;
}
