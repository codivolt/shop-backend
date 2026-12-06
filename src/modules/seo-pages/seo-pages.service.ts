import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PageSeo } from './page-seo.entity';
import { UpdatePageSeoDto } from './dto/update-page-seo.dto';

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
    if (!page) {
      page = this.seoRepository.create({ pageKey: key });
    }

    if (dto.title !== undefined) {
      page.title = dto.title.trim() || null;
    }
    if (dto.description !== undefined) {
      page.description = dto.description.trim() || null;
    }

    return this.seoRepository.save(page);
  }
}
