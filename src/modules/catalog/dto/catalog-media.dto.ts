import { Transform } from 'class-transformer';
import { IsBoolean, IsIn } from 'class-validator';
import { CatalogPageDto } from './catalog.dto';

export class MediaQueryDto extends CatalogPageDto {
  @IsIn(['displayOrder', 'createdAt', 'originalName'])
  sortBy: 'displayOrder' | 'createdAt' | 'originalName' = 'displayOrder';

  @IsIn(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'asc';

  @Transform(({ value }) => value === 'true' ? true : value === 'false' ? false : value)
  @IsBoolean()
  historical = false;
}
