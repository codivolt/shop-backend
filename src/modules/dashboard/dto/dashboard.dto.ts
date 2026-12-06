import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Matches } from 'class-validator';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class DashboardQueryDto {
  @ApiPropertyOptional({
    example: '2024-01-01',
    description: 'تاریخ شروع (میلادی، YYYY-MM-DD)',
  })
  @IsOptional()
  @IsString()
  @Matches(DATE_PATTERN, { message: 'تاریخ شروع باید در قالب YYYY-MM-DD باشد' })
  from?: string;

  @ApiPropertyOptional({
    example: '2024-01-31',
    description: 'تاریخ پایان (میلادی، YYYY-MM-DD)',
  })
  @IsOptional()
  @IsString()
  @Matches(DATE_PATTERN, {
    message: 'تاریخ پایان باید در قالب YYYY-MM-DD باشد',
  })
  to?: string;
}
