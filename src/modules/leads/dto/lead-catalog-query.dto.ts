import { IsEnum, IsOptional, Matches } from 'class-validator';
import { OfferingType } from '../../../generated/prisma/enums';
import { CatalogPageDto } from '../../catalog/dto/catalog.dto';

export class LeadCatalogQueryDto extends CatalogPageDto {
  @IsOptional() @IsEnum(OfferingType) type?: OfferingType;
  @IsOptional() @Matches(/^[a-z0-9_-]{1,30}$/i) categoryId?: string;
}
