import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiBody,
  ApiParam,
  ApiConsumes,
} from '@nestjs/swagger';
import { ArticlesService } from './articles.service';
import { CreateArticleDto, UpdateArticleDto } from './dto/article.dto';
import { ArticleQueryDto } from './dto/article-query.dto';
import { Article } from './article.entity';
import { PaginatedResponse } from '../../common/dto/pagination.dto';
import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { UserRole } from '../users/users.entity';
import { PERMISSIONS } from '../auth/constants';
import {
  processAndSaveImage,
  MAX_FILE_SIZE,
} from '../../common/utils/secure-upload.util';
import { StorageService } from '../storage/storage.service';

@ApiTags('مقالات')
@ApiBearerAuth('access-token')
@Controller('articles')
export class ArticlesController {
  constructor(
    private readonly articlesService: ArticlesService,
    private readonly storage: StorageService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'ایجاد مقاله جدید (فقط ادمین)' })
  @ApiBody({ type: CreateArticleDto })
  @ApiResponse({ status: 201, description: 'مقاله ایجاد شد', type: Article })
  @UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
  @Roles(UserRole.ADMIN)
  @Permissions(PERMISSIONS.ARTICLES_CREATE)
  async create(@Body() dto: CreateArticleDto): Promise<Article> {
    return this.articlesService.create(dto);
  }

  @Get()
  @ApiOperation({ summary: 'لیست مقالات منتشرشده' })
  @ApiPaginatedResponse(Article)
  async findAll(
    @Query() query: ArticleQueryDto,
  ): Promise<PaginatedResponse<Article>> {
    return this.articlesService.findPublished(query);
  }

  @Get('slug/:slug')
  @ApiOperation({ summary: 'جزئیات مقاله با نامک' })
  @ApiParam({ name: 'slug', description: 'نامک مقاله' })
  @ApiResponse({ status: 200, description: 'جزئیات مقاله', type: Article })
  async findBySlug(@Param('slug') slug: string): Promise<Article> {
    return this.articlesService.findBySlug(slug);
  }

  @Get('all')
  @ApiOperation({ summary: 'لیست کامل مقالات برای ادمین (شامل پیش‌نویس)' })
  @ApiPaginatedResponse(Article)
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.ARTICLES_VIEW)
  async findAllAdmin(
    @Query() query: ArticleQueryDto,
  ): Promise<PaginatedResponse<Article>> {
    return this.articlesService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'جزئیات یک مقاله (فقط ادمین)' })
  @ApiParam({ name: 'id', description: 'شناسه مقاله' })
  @ApiResponse({ status: 200, description: 'جزئیات مقاله', type: Article })
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.ARTICLES_VIEW)
  async findOne(@Param('id') id: string): Promise<Article> {
    return this.articlesService.findOne(id);
  }

  @Put(':id')
  @ApiOperation({ summary: 'بروزرسانی مقاله (فقط ادمین)' })
  @ApiParam({ name: 'id', description: 'شناسه مقاله' })
  @ApiBody({ type: UpdateArticleDto })
  @ApiResponse({
    status: 200,
    description: 'مقاله بروزرسانی شد',
    type: Article,
  })
  @UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
  @Roles(UserRole.ADMIN)
  @Permissions(PERMISSIONS.ARTICLES_UPDATE)
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateArticleDto,
  ): Promise<Article> {
    return this.articlesService.update(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'حذف مقاله (فقط ادمین)' })
  @ApiParam({ name: 'id', description: 'شناسه مقاله' })
  @ApiResponse({ status: 200, description: 'مقاله حذف شد' })
  @UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
  @Roles(UserRole.ADMIN)
  @Permissions(PERMISSIONS.ARTICLES_DELETE)
  async remove(@Param('id') id: string): Promise<void> {
    return this.articlesService.remove(id);
  }

  @Post('upload-image')
  @ApiOperation({ summary: 'آپلود تصویر کاور مقاله (فقط ادمین)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'تصویر آپلود شد',
    schema: {
      type: 'object',
      properties: { imageUrl: { type: 'string' } },
    },
  })
  @UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
  @Roles(UserRole.ADMIN)
  @Permissions(PERMISSIONS.ARTICLES_CREATE)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_FILE_SIZE },
      fileFilter: (_request, file, callback) => {
        if (!file.mimetype.startsWith('image/')) {
          callback(new BadRequestException('فقط فایل تصویری مجاز است'), false);
          return;
        }
        callback(null, true);
      },
    }),
  )
  async uploadImage(
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<{ imageUrl: string }> {
    if (!file) {
      throw new BadRequestException('فایل تصویر را انتخاب کنید');
    }
    const filename = await processAndSaveImage(file, 'articles', this.storage, {
      width: 1920,
      height: 1080,
    });
    return { imageUrl: `/files/articles/${filename}` };
  }
}
