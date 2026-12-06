import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Like, Repository } from 'typeorm';
import { Article, ArticleStatus } from './article.entity';
import { CreateArticleDto, UpdateArticleDto } from './dto/article.dto';
import { ArticleQueryDto } from './dto/article-query.dto';
import { PaginatedResponse } from '../../common/dto/pagination.dto';
import {
  buildPaginatedResponse,
  resolvePagination,
} from '../../common/utils/pagination.util';
import { slugify } from '../../common/utils/slug.util';
import { sanitizeRichText } from '../../common/utils/sanitize.util';

@Injectable()
export class ArticlesService {
  constructor(
    @InjectRepository(Article)
    private readonly articlesRepository: Repository<Article>,
  ) {}

  async create(createArticleDto: CreateArticleDto): Promise<Article> {
    const slug = slugify(
      createArticleDto.slug?.trim()
        ? createArticleDto.slug
        : createArticleDto.title,
    );
    await this.assertSlugAvailable(slug);

    const status = createArticleDto.status ?? ArticleStatus.DRAFT;

    const article = this.articlesRepository.create({
      ...createArticleDto,
      content: sanitizeRichText(createArticleDto.content),
      slug,
      status,
      publishedAt: status === ArticleStatus.PUBLISHED ? new Date() : null,
    });

    return this.articlesRepository.save(article);
  }

  async findAll(query: ArticleQueryDto): Promise<PaginatedResponse<Article>> {
    const pagination = resolvePagination(query);
    const search = query.search?.trim();

    const baseWhere: FindOptionsWhere<Article> = {};
    if (query.status !== undefined) {
      baseWhere.status = query.status;
    }

    const where: FindOptionsWhere<Article>[] | FindOptionsWhere<Article> =
      search
        ? [
            { ...baseWhere, title: Like(`%${search}%`) },
            { ...baseWhere, excerpt: Like(`%${search}%`) },
          ]
        : baseWhere;

    const [data, total] = await this.articlesRepository.findAndCount({
      where,
      skip: pagination.skip,
      take: pagination.limit,
      order: { publishedAt: 'DESC', createdAt: 'DESC' },
    });

    return buildPaginatedResponse(data, total, pagination);
  }

  async findPublished(
    query: ArticleQueryDto,
  ): Promise<PaginatedResponse<Article>> {
    return this.findAll({ ...query, status: ArticleStatus.PUBLISHED });
  }

  async findOne(id: string): Promise<Article> {
    const article = await this.articlesRepository.findOne({ where: { id } });
    if (!article) {
      throw new NotFoundException('مقاله یافت نشد');
    }
    return article;
  }

  async findBySlug(slug: string): Promise<Article> {
    const article = await this.articlesRepository.findOne({
      where: { slug, status: ArticleStatus.PUBLISHED },
    });
    if (!article) {
      throw new NotFoundException('مقاله یافت نشد');
    }
    return article;
  }

  async update(
    id: string,
    updateArticleDto: UpdateArticleDto,
  ): Promise<Article> {
    const article = await this.findOne(id);

    if (updateArticleDto.slug !== undefined) {
      const slug = slugify(
        updateArticleDto.slug.trim() ? updateArticleDto.slug : article.title,
      );
      await this.assertSlugAvailable(slug, id);
      article.slug = slug;
    }

    const { slug: _slug, ...rest } = updateArticleDto;
    if (rest.content !== undefined) {
      rest.content = sanitizeRichText(rest.content);
    }
    this.articlesRepository.merge(article, rest);

    if (rest.status !== undefined) {
      if (rest.status === ArticleStatus.PUBLISHED && !article.publishedAt) {
        article.publishedAt = new Date();
      }
      if (rest.status === ArticleStatus.DRAFT) {
        article.publishedAt = null;
      }
    }

    return this.articlesRepository.save(article);
  }

  async remove(id: string): Promise<void> {
    await this.findOne(id);

    const result = await this.articlesRepository.delete(id);
    if (result.affected === 0) {
      throw new NotFoundException('مقاله یافت نشد');
    }
  }

  async incrementView(id: string): Promise<void> {
    await this.articlesRepository.increment({ id }, 'viewCount', 1);
  }

  private async assertSlugAvailable(
    slug: string,
    excludeId?: string,
  ): Promise<void> {
    const existing = await this.articlesRepository.findOne({ where: { slug } });
    if (existing && existing.id !== excludeId) {
      throw new ConflictException('نامک مقاله قبلاً استفاده شده است');
    }
  }
}
