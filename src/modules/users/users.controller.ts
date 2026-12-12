import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApplyReferralCodeDto,
  ChangePasswordDto,
  UpdateProfileDto,
} from './dto/update-profile.dto';
import {
  CreateReferralTierDto,
  UpdateReferralTierDto,
} from './dto/referral-tier.dto';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiParam,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { UsersService } from './users.service';
import { CreateUserDto, UpdateUserDto } from './dto/create-user.dto';
import { UserQueryDto } from './dto/user-query.dto';
import { User, UserRole } from './users.entity';
import { AddressesService } from '../addresses/addresses.service';
import { Address } from '../addresses/address.entity';
import { ReferralTier } from './referral-tier.entity';
import { PaginatedResponse } from '../../common/dto/pagination.dto';
import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { PERMISSIONS } from '../auth/constants';
import {
  validateImageFile,
  processAndSaveImage,
  MAX_FILE_SIZE,
} from '../../common/utils/secure-upload.util';
import { StorageService } from '../storage/storage.service';
import { toPublicUser, type PublicUser } from './user.mapper';
import { resolveStoreScope } from '../../common/utils/store.util';

@ApiTags('کاربران')
@ApiBearerAuth('access-token')
@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly storage: StorageService,
    private readonly addressesService: AddressesService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'ثبت نام کاربر (عمومی)' })
  @ApiBody({ type: CreateUserDto })
  @ApiResponse({ status: 201, description: 'کاربر ایجاد شد', type: User })
  @ApiResponse({ status: 409, description: 'ایمیل تکراری است' })
  @UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
  @Roles(UserRole.ADMIN)
  @Permissions(PERMISSIONS.USERS_CREATE)
  async create(
    @Body() createUserDto: CreateUserDto,
    @CurrentUser() currentUser: User,
    @Headers('x-store-id') storeHeader?: string,
  ): Promise<User> {
    return this.usersService.create(
      createUserDto,
      currentUser.role,
      resolveStoreScope(currentUser, storeHeader),
    );
  }

  @Get('me')
  @ApiOperation({ summary: 'مشخصات کاربر فعلی' })
  @ApiResponse({ status: 200, description: 'مشخصات کاربر', type: User })
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: User): PublicUser {
    return toPublicUser(user);
  }

  @Put('me')
  @ApiOperation({ summary: 'ویرایش پروفایل کاربر فعلی' })
  @ApiBody({ type: UpdateProfileDto })
  @UseGuards(JwtAuthGuard)
  async updateMe(
    @CurrentUser() user: User,
    @Body() dto: UpdateProfileDto,
  ): Promise<PublicUser> {
    return toPublicUser(await this.usersService.updateProfile(user.id, dto));
  }

  @Put('me/password')
  @ApiOperation({ summary: 'تعیین یا تغییر رمز عبور کاربر فعلی' })
  @ApiBody({ type: ChangePasswordDto })
  @UseGuards(JwtAuthGuard)
  async changePassword(
    @CurrentUser() user: User,
    @Body() dto: ChangePasswordDto,
  ): Promise<{ message: string }> {
    await this.usersService.changePassword(user.id, dto);
    return { message: 'رمز عبور با موفقیت به‌روزرسانی شد' };
  }

  @Post('me/referral')
  @ApiOperation({ summary: 'اعمال کد رفرال به حساب کاربر' })
  @ApiBody({ type: ApplyReferralCodeDto })
  @ApiResponse({ status: 200, description: 'کد رفرال اعمال شد' })
  @ApiResponse({
    status: 400,
    description: 'کد رفرال معتبر نیست یا قبلاً ثبت شده است',
  })
  @UseGuards(JwtAuthGuard)
  async applyReferral(
    @CurrentUser() user: User,
    @Body() body: ApplyReferralCodeDto,
  ): Promise<{ message: string }> {
    await this.usersService.applyReferralCode(user.id, body.referralCode);
    return { message: 'کد رفرال با موفقیت اعمال شد' };
  }

  @Post('me/avatar')
  @ApiOperation({ summary: 'بارگذاری عکس پروفایل' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_FILE_SIZE } }),
  )
  async uploadAvatar(
    @CurrentUser() user: User,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<PublicUser> {
    if (!file) {
      throw new BadRequestException('فایل تصویر را انتخاب کنید');
    }

    validateImageFile(file);

    const filename = await processAndSaveImage(file, 'avatars', this.storage, {
      width: 512,
      height: 512,
    });

    return toPublicUser(
      await this.usersService.setAvatar(user.id, `/files/avatars/${filename}`),
    );
  }

  @Post('upload-avatar')
  @ApiOperation({
    summary: 'بارگذاری عکس برای پروفایل کاربران (فقط ادمین)',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'تصویر آپلود شد',
    schema: { type: 'object', properties: { avatarUrl: { type: 'string' } } },
  })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_FILE_SIZE } }),
  )
  async uploadUserAvatar(
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<{ avatarUrl: string }> {
    if (!file) {
      throw new BadRequestException('فایل تصویر را انتخاب کنید');
    }

    validateImageFile(file);

    const filename = await processAndSaveImage(file, 'avatars', this.storage, {
      width: 512,
      height: 512,
    });

    return { avatarUrl: `/files/avatars/${filename}` };
  }

  @Get()
  @ApiOperation({ summary: 'لیست همه کاربران (فقط ادمین)' })
  @ApiPaginatedResponse(User)
  @UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
  @Roles(UserRole.ADMIN)
  @Permissions(PERMISSIONS.USERS_VIEW)
  async findAll(
    @Query() query: UserQueryDto,
    @CurrentUser() currentUser: User,
    @Headers('x-store-id') storeHeader?: string,
  ): Promise<PaginatedResponse<User>> {
    const result = await this.usersService.findAll(
      query,
      resolveStoreScope(currentUser, storeHeader),
    );
    return {
      ...result,
      data: result.data.map((user) => this.withoutTokenVersion(user)),
    };
  }

  private withoutTokenVersion(user: User): User {
    const { tokenVersion: _tokenVersion, ...rest } = user;
    return rest as User;
  }

  @Get(':id')
  @ApiOperation({ summary: 'جزئیات یک کاربر (فقط ادمین)' })
  @ApiParam({ name: 'id', description: 'شناسه کاربر' })
  @ApiResponse({ status: 200, description: 'جزئیات کاربر', type: User })
  @UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
  @Roles(UserRole.ADMIN)
  @Permissions(PERMISSIONS.USERS_VIEW)
  async findOne(
    @Param('id') id: string,
    @CurrentUser() currentUser: User,
    @Headers('x-store-id') storeHeader?: string,
  ): Promise<User> {
    const scope = resolveStoreScope(currentUser, storeHeader);
    const user = await this.usersService.findById(id);
    if (!user || (scope && user.storeId !== scope)) {
      throw new NotFoundException('کاربر یافت نشد');
    }
    return this.withoutTokenVersion(user);
  }

  @Get(':id/addresses')
  @ApiOperation({ summary: 'آدرس‌های یک کاربر (فقط ادمین)' })
  @ApiParam({ name: 'id', description: 'شناسه کاربر' })
  @UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
  @Roles(UserRole.ADMIN)
  @Permissions(PERMISSIONS.USERS_VIEW)
  async findAddresses(
    @Param('id') id: string,
    @CurrentUser() currentUser: User,
    @Headers('x-store-id') storeHeader?: string,
  ): Promise<Address[]> {
    const scope = resolveStoreScope(currentUser, storeHeader);
    const user = await this.usersService.findById(id);
    if (!user || (scope && user.storeId !== scope)) {
      throw new NotFoundException('کاربر یافت نشد');
    }
    const result = await this.addressesService.findAllByUser(id, {
      page: 1,
      limit: 50,
    });
    return result.data;
  }

  @Put(':id')
  @ApiOperation({ summary: 'بروزرسانی کاربر (فقط ادمین)' })
  @ApiParam({ name: 'id', description: 'شناسه کاربر' })
  @ApiBody({ type: UpdateUserDto })
  @ApiResponse({
    status: 200,
    description: 'کاربر بروزرسانی شد',
    type: User,
  })
  @UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
  @Roles(UserRole.ADMIN)
  @Permissions(PERMISSIONS.USERS_UPDATE)
  async update(
    @Param('id') id: string,
    @Body() updateUserDto: UpdateUserDto,
    @CurrentUser() currentUser: User,
    @Headers('x-store-id') storeHeader?: string,
  ): Promise<User> {
    return this.usersService.update(
      id,
      updateUserDto,
      currentUser.role,
      currentUser.id,
      resolveStoreScope(currentUser, storeHeader),
    );
  }

  @Delete(':id')
  @ApiOperation({ summary: 'حذف کاربر (فقط ادمین)' })
  @ApiParam({ name: 'id', description: 'شناسه کاربر' })
  @ApiResponse({ status: 200, description: 'کاربر حذف شد' })
  @UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
  @Roles(UserRole.ADMIN)
  @Permissions(PERMISSIONS.USERS_DELETE)
  async remove(
    @Param('id') id: string,
    @CurrentUser() currentUser: User,
    @Headers('x-store-id') storeHeader?: string,
  ): Promise<{ message: string }> {
    await this.usersService.remove(
      id,
      currentUser.role,
      resolveStoreScope(currentUser, storeHeader),
    );
    return { message: 'کاربر با موفقیت حذف شد' };
  }

  // Referral Stats
  @Get('referral/stats')
  @ApiOperation({ summary: 'آمار رفرال (فقط ادمین)' })
  @ApiResponse({ status: 200, description: 'آمار رفرال' })
  @UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
  @Roles(UserRole.ADMIN)
  @Permissions(PERMISSIONS.USERS_VIEW)
  async getReferralStats(): Promise<{
    totalUsers: number;
    usersWithReferrals: number;
    totalReferrals: number;
    topReferrers: Array<{
      id: string;
      firstName: string | null;
      lastName: string | null;
      email: string;
      referralCode: string | null;
      referralCount: number;
    }>;
  }> {
    return this.usersService.getReferralStats();
  }

  // Referral Tiers
  @Get('referral/tiers')
  @ApiOperation({ summary: 'لیست سطوح رفرال (فقط ادمین)' })
  @ApiResponse({
    status: 200,
    description: 'لیست سطوح رفرال',
    type: [ReferralTier],
  })
  @UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
  @Roles(UserRole.ADMIN)
  @Permissions(PERMISSIONS.USERS_VIEW)
  async getReferralTiers(): Promise<ReferralTier[]> {
    return this.usersService.getReferralTiers();
  }

  @Post('referral/tiers')
  @ApiOperation({ summary: 'ایجاد سطح رفرال (فقط ادمین)' })
  @ApiBody({ type: CreateReferralTierDto })
  @ApiResponse({
    status: 201,
    description: 'سطح رفرال ایجاد شد',
    type: ReferralTier,
  })
  @UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
  @Roles(UserRole.ADMIN)
  @Permissions(PERMISSIONS.USERS_CREATE)
  async createReferralTier(
    @Body() dto: CreateReferralTierDto,
  ): Promise<ReferralTier> {
    return this.usersService.createReferralTier(dto);
  }

  @Put('referral/tiers/:id')
  @ApiOperation({ summary: 'ویرایش سطح رفرال (فقط ادمین)' })
  @ApiParam({ name: 'id', description: 'شناسه سطح رفرال' })
  @ApiBody({ type: UpdateReferralTierDto })
  @ApiResponse({
    status: 200,
    description: 'سطح رفرال بروزرسانی شد',
    type: ReferralTier,
  })
  @UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
  @Roles(UserRole.ADMIN)
  @Permissions(PERMISSIONS.USERS_UPDATE)
  async updateReferralTier(
    @Param('id') id: string,
    @Body() dto: UpdateReferralTierDto,
  ): Promise<ReferralTier> {
    return this.usersService.updateReferralTier(id, dto);
  }

  @Delete('referral/tiers/:id')
  @ApiOperation({ summary: 'حذف سطح رفرال (فقط ادمین)' })
  @ApiParam({ name: 'id', description: 'شناسه سطح رفرال' })
  @ApiResponse({ status: 200, description: 'سطح رفرال حذف شد' })
  @UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
  @Roles(UserRole.ADMIN)
  @Permissions(PERMISSIONS.USERS_DELETE)
  async deleteReferralTier(
    @Param('id') id: string,
  ): Promise<{ message: string }> {
    await this.usersService.deleteReferralTier(id);
    return { message: 'سطح رفرال با موفقیت حذف شد' };
  }
}
