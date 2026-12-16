import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  CatalogStatus,
  DurationUnit,
  OfferingType,
  PricingModel,
  RecordStatus,
} from '../../../generated/prisma/enums';

export enum CatalogMaster {
  Categories = 'categories',
  Technologies = 'technologies',
}

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const name = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;
const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
const idPattern = /^[a-z0-9_-]{1,30}$/i;
const amountPattern = /^\d{1,12}(?:\.\d{1,2})?$/;

export class CatalogPageDto {
  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 1000000 })
  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @ApiPropertyOptional({ maxLength: 120 })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}

const sortFields = ['displayOrder', 'label', 'code', 'createdAt'] as const;

class CatalogListDto extends CatalogPageDto {
  @ApiPropertyOptional({ enum: sortFields, default: 'displayOrder' })
  @IsOptional()
  @IsIn(sortFields)
  sortBy: (typeof sortFields)[number] = 'displayOrder';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'asc';
}

export class CatalogMasterQueryDto extends CatalogListDto {
  @ApiPropertyOptional({ enum: RecordStatus })
  @IsOptional()
  @IsEnum(RecordStatus)
  status?: RecordStatus;
}

export class OfferingQueryDto extends CatalogListDto {
  @ApiPropertyOptional({ enum: CatalogStatus })
  @IsOptional()
  @IsEnum(CatalogStatus)
  status?: CatalogStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(idPattern)
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(idPattern)
  departmentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(idPattern)
  technologyId?: string;
}

export class CatalogMasterFieldsDto {
  @ApiProperty({ maxLength: 150, example: 'Software Development' })
  @Transform(name)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 5000 })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @ApiPropertyOptional({ minimum: 0, maximum: 2147483647 })
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  displayOrder?: number;
}

export class CreateCatalogMasterDto extends CatalogMasterFieldsDto {
  @ApiProperty({ example: 'SOFTWARE_DEV' })
  @Transform(upper)
  @Matches(/^[A-Z0-9][A-Z0-9_-]{0,29}$/)
  code: string;
}

export class UpdateCatalogMasterDto extends PartialType(
  CatalogMasterFieldsDto,
  { skipNullProperties: false },
) {}

export class CatalogStatusDto {
  @ApiProperty({ enum: RecordStatus })
  @IsEnum(RecordStatus)
  status: RecordStatus;
}

export class OfferingStatusDto {
  @ApiProperty({ enum: CatalogStatus })
  @IsEnum(CatalogStatus)
  status: CatalogStatus;
}

export class OfferingTechnologiesDto {
  @ApiProperty({ type: [String], maxItems: 100 })
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @Matches(idPattern, { each: true })
  technologyIds: string[];
}

class DevelopmentOfferingFieldsDto {
  @ApiProperty({ maxLength: 180, example: 'Website Development' })
  @Transform(name)
  @IsString()
  @IsNotEmpty()
  @MaxLength(180)
  title: string;

  @ApiProperty()
  @Matches(idPattern)
  categoryId: string;

  @ApiProperty()
  @Matches(idPattern)
  departmentId: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 500 })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  shortDescription?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 10000 })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  description?: string | null;

  @ApiProperty({ enum: PricingModel })
  @IsEnum(PricingModel)
  pricingModel: PricingModel;

  @ApiPropertyOptional({ type: String, nullable: true, example: '15000.00' })
  @IsOptional()
  @Matches(amountPattern)
  startingPrice?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '25000.00' })
  @IsOptional()
  @Matches(amountPattern)
  maximumEstimatedPrice?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'INR' })
  @Transform(upper)
  @IsOptional()
  @Matches(/^[A-Z]{3}$/)
  priceCurrency?: string | null;

  @ApiPropertyOptional({ nullable: true, minimum: 1, maximum: 2147483647 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  estimatedDurationValue?: number | null;

  @ApiPropertyOptional({ enum: DurationUnit, nullable: true })
  @IsOptional()
  @IsEnum(DurationUnit)
  estimatedDurationUnit?: DurationUnit | null;

  @ApiPropertyOptional({ minimum: 0, maximum: 2147483647 })
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  displayOrder?: number;
}

export class CreateDevelopmentOfferingDto extends DevelopmentOfferingFieldsDto {
  @ApiPropertyOptional({ enum: [OfferingType.DEVELOPMENT] })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn([OfferingType.DEVELOPMENT])
  type?: typeof OfferingType.DEVELOPMENT;

  @ApiPropertyOptional({ type: [String], maxItems: 100 })
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @Matches(idPattern, { each: true })
  technologyIds?: string[];
}

export class UpdateDevelopmentOfferingDto extends PartialType(
  DevelopmentOfferingFieldsDto,
  { skipNullProperties: false },
) {}
