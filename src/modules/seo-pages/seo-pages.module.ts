import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SeoPagesController } from './seo-pages.controller';
import { SeoPagesService } from './seo-pages.service';
import { PageSeo } from './page-seo.entity';

@Module({
  imports: [TypeOrmModule.forFeature([PageSeo])],
  controllers: [SeoPagesController],
  providers: [SeoPagesService],
  exports: [SeoPagesService, TypeOrmModule],
})
export class SeoPagesModule {}
