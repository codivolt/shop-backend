import { IsEnum, IsOptional } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { ArticleStatus } from '../article.entity';

export class ArticleQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(ArticleStatus)
  status?: ArticleStatus;
}
