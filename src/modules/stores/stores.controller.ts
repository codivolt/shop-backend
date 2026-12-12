import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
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
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { User, UserRole } from '../users/users.entity';
import { CreateStoreDto, UpdateStoreDto } from './dto/store.dto';
import { Store } from './store.entity';
import { StoresService } from './stores.service';

@ApiTags('مغازه‌ها')
@ApiBearerAuth('access-token')
@Controller('stores')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class StoresController {
  constructor(private readonly storesService: StoresService) {}

  @Get()
  @ApiOperation({ summary: 'لیست مغازه‌های قابل دسترسی' })
  @ApiResponse({ status: 200, type: [Store] })
  async findAll(@CurrentUser() user: User): Promise<Store[]> {
    return this.storesService.findAll(
      user.role === UserRole.SUPER_ADMIN ? null : user.storeId,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'جزئیات مغازه' })
  @ApiParam({ name: 'id' })
  @ApiResponse({ status: 200, type: Store })
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user: User,
  ): Promise<Store> {
    if (user.role !== UserRole.SUPER_ADMIN && user.storeId !== id) {
      throw new ForbiddenException('دسترسی به این مغازه مجاز نیست');
    }
    return this.storesService.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: 'ایجاد مغازه جدید (فقط مدیر ارشد)' })
  @ApiBody({ type: CreateStoreDto })
  @ApiResponse({ status: 201, type: Store })
  @Roles(UserRole.SUPER_ADMIN)
  async create(@Body() dto: CreateStoreDto): Promise<Store> {
    return this.storesService.create(dto);
  }

  @Put(':id')
  @ApiOperation({ summary: 'ویرایش مغازه (فقط مدیر ارشد)' })
  @ApiParam({ name: 'id' })
  @ApiBody({ type: UpdateStoreDto })
  @ApiResponse({ status: 200, type: Store })
  @Roles(UserRole.SUPER_ADMIN)
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateStoreDto,
  ): Promise<Store> {
    return this.storesService.update(id, dto);
  }
}
