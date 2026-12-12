import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';

export class WarehouseProductItemDto {
  @ApiProperty({ description: 'شناسه محصول' })
  @IsUUID()
  productId: string;

  @ApiProperty({ example: 10, description: 'تعداد در انبار' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  quantity: number;
}

export class AddWarehouseProductsDto {
  @ApiProperty({ type: [WarehouseProductItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => WarehouseProductItemDto)
  items: WarehouseProductItemDto[];
}

export class UpdateWarehouseProductDto {
  @ApiProperty({ example: 10, description: 'تعداد در انبار' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  quantity: number;
}
