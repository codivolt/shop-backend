import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdatePageSeoDto {
  @ApiPropertyOptional({
    example: 'خرید سیگار، توتون و لوازم جانبی',
    description: 'عنوان متا بدون نام برند (قالب «| رولچی» خودکار اضافه می‌شود)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({
    example: 'خرید آنلاین سیگار، توتون و کاغذ رول با ضمانت اصالت و ارسال سریع.',
    description: 'توضیح متا (حدود ۱۵۰ کاراکتر)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(320)
  description?: string;
}
