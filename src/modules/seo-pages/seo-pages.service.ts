import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PageSeo } from './page-seo.entity';
import { UpdatePageSeoDto } from './dto/update-page-seo.dto';
import { isDuplicateEntryError } from '../../common/utils/typeorm-error.util';

@Injectable()
export class SeoPagesService {
  constructor(
    @InjectRepository(PageSeo)
    private readonly seoRepository: Repository<PageSeo>,
  ) {}

  findAll(): Promise<PageSeo[]> {
    return this.seoRepository.find({ order: { pageKey: 'ASC' } });
  }

  async upsert(pageKey: string, dto: UpdatePageSeoDto): Promise<PageSeo> {
    const key = pageKey.trim();

    let page = await this.seoRepository.findOne({ where: { pageKey: key } });
    const isNew = !page;
    if (!page) {
      page = this.seoRepository.create({ pageKey: key });
    }

    if (dto.title !== undefined) {
      page.title = dto.title.trim() || null;
    }
    if (dto.description !== undefined) {
      page.description = dto.description.trim() || null;
    }

    try {
      return await this.seoRepository.save(page);
    } catch (error) {
      // A concurrent insert won the unique key; reload and apply the update.
      if (!isNew || !isDuplicateEntryError(error)) {
        throw error;
      }
      const existing = await this.seoRepository.findOne({
        where: { pageKey: key },
      });
      if (!existing) throw error;
      if (dto.title !== undefined) {
        existing.title = dto.title.trim() || null;
      }
      if (dto.description !== undefined) {
        existing.description = dto.description.trim() || null;
      }
      return this.seoRepository.save(existing);
    }
  }
}
