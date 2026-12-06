import {
  Body,
  Controller,
  Get,
  Param,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SeoPagesService } from './seo-pages.service';
import { PageSeo } from './page-seo.entity';
import { UpdatePageSeoDto } from './dto/update-page-seo.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../users/users.entity';

@ApiTags('سئوی صفحات')
@Controller('seo-pages')
export class SeoPagesController {
  constructor(private readonly seoPagesService: SeoPagesService) {}

  @Get()
  @ApiOperation({ summary: 'تنظیمات سئوی صفحه‌ها (عمومی)' })
  @ApiResponse({ status: 200, description: 'لیست تنظیمات', type: [PageSeo] })
  async findAll(): Promise<PageSeo[]> {
    return this.seoPagesService.findAll();
  }

  @Put(':key')
  @ApiOperation({ summary: 'ثبت یا ویرایش عنوان و توضیح متای یک صفحه (فقط ادمین)' })
  @ApiParam({ name: 'key', description: 'کلید صفحه مثل home یا products' })
  @ApiBody({ type: UpdatePageSeoDto })
  @ApiResponse({ status: 200, description: 'تنظیمات ذخیره شد', type: PageSeo })
  @ApiBearerAuth('access-token')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async update(
    @Param('key') key: string,
    @Body() dto: UpdatePageSeoDto,
  ): Promise<PageSeo> {
    return this.seoPagesService.upsert(key, dto);
  }
}
