import { Controller, Get, Headers, Query, UseGuards } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { User, UserRole } from '../users/users.entity';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { resolveStoreScope } from '../../common/utils/store.util';
import { PERMISSIONS } from '../auth/constants';
import { DashboardService, DashboardStats } from './dashboard.service';
import { DashboardQueryDto } from './dto/dashboard.dto';

@ApiTags('داشبورد')
@ApiBearerAuth('access-token')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('stats')
  @ApiOperation({
    summary: 'آمار فروش و گزارش‌ها بر اساس بازه تاریخ (فقط ادمین)',
  })
  @ApiResponse({ status: 200, description: 'آمار داشبورد' })
  @UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
  @Roles(UserRole.ADMIN)
  @Permissions(PERMISSIONS.ORDERS_VIEW)
  getStats(
    @Query() query: DashboardQueryDto,
    @CurrentUser() user: User,
    @Headers('x-store-id') storeHeader?: string,
  ): Promise<DashboardStats> {
    return this.dashboardService.getStats(
      query,
      resolveStoreScope(user, storeHeader),
    );
  }
}
