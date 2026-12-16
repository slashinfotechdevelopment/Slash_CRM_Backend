import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  CatalogStatus,
  DeliveryMode,
  DiscountType,
  DurationUnit,
  TaxTreatment,
} from '../../../generated/prisma/enums';
import { CatalogPageDto, OfferingQueryDto } from './catalog.dto';

const text = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const label = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;
const id = /^[a-z0-9_-]{1,30}$/i;
const money = /^\d{1,12}(?:\.\d{1,2})?$/;
const rate = /^\d{1,12}(?:\.\d{1,4})?$/;
const day = /^\d{4}-\d{2}-\d{2}$/;
const optionalNumber = (_: unknown, value: unknown) => value !== undefined;

export class CourseFieldsDto {
  @ApiProperty()
  @Transform(label)
  @IsString()
  @IsNotEmpty()
  @MaxLength(180)
  title: string;
  @ApiProperty() @Matches(id) categoryId: string;
  @ApiProperty() @Matches(id) departmentId: string;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(text)
  @IsString()
  @MaxLength(500)
  shortDescription?: string | null;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(text)
  @IsString()
  @MaxLength(10000)
  description?: string | null;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(text)
  @IsString()
  @MaxLength(5000)
  objectives?: string | null;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(text)
  @IsString()
  @MaxLength(5000)
  learningOutcomes?: string | null;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(text)
  @IsString()
  @MaxLength(5000)
  eligibility?: string | null;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(text)
  @IsString()
  @MaxLength(5000)
  prerequisites?: string | null;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(text)
  @IsString()
  @MaxLength(5000)
  targetAudience?: string | null;
  @ApiProperty({ enum: DeliveryMode })
  @IsEnum(DeliveryMode)
  courseMode: DeliveryMode;
  @ApiPropertyOptional()
  @ValidateIf(optionalNumber)
  @IsBoolean()
  certificateAvailable?: boolean;
  @ApiPropertyOptional()
  @ValidateIf(optionalNumber)
  @IsBoolean()
  demoAvailable?: boolean;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(text)
  @IsString()
  @MaxLength(5000)
  demoClassInformation?: string | null;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(text)
  @MaxLength(500)
  @IsUrl({
    protocols: ['https', 'http'],
    require_protocol: true,
    allow_fragments: true,
    disallow_auth: true,
  })
  demoVideoUrl?: string | null;
  @ApiPropertyOptional()
  @ValidateIf(optionalNumber)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  displayOrder?: number;
}
export class CreateCourseDto extends CourseFieldsDto {
  @ApiPropertyOptional({ type: [String] })
  @ValidateIf(optionalNumber)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @Matches(id, { each: true })
  technologyIds?: string[];
}
export class UpdateCourseDto extends PartialType(CourseFieldsDto, {
  skipNullProperties: false,
}) {}
export class CourseQueryDto extends OfferingQueryDto {
  @ApiPropertyOptional({ enum: DeliveryMode })
  @IsOptional()
  @IsEnum(DeliveryMode)
  mode?: DeliveryMode;
  @ApiPropertyOptional({ type: Boolean })
  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsOptional()
  @IsBoolean()
  certificateAvailable?: boolean;
}

export class CreateCoursePlanDto {
  @ApiProperty()
  @Transform(label)
  @IsString()
  @IsNotEmpty()
  @MaxLength(180)
  title: string;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(text)
  @IsString()
  @MaxLength(10000)
  description?: string | null;
  @ApiProperty() @IsInt() @Min(1) @Max(2147483647) durationValue: number;
  @ApiProperty({ enum: DurationUnit })
  @IsEnum(DurationUnit)
  durationUnit: DurationUnit;
  @ApiProperty({ enum: DeliveryMode }) @IsEnum(DeliveryMode) mode: DeliveryMode;
  @ApiProperty()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @Matches(/^[A-Z]{3}$/)
  currency: string;
  @ApiProperty({ type: String }) @Matches(money) fee: string;
  @ApiPropertyOptional({ type: String })
  @ValidateIf(optionalNumber)
  @Matches(money)
  registrationFee?: string;
  @ApiPropertyOptional({ enum: DiscountType, nullable: true })
  @IsOptional()
  @IsEnum(DiscountType)
  discountType?: DiscountType | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Matches(rate)
  discountValue?: string | null;
  @ApiPropertyOptional({ enum: TaxTreatment })
  @ValidateIf(optionalNumber)
  @IsEnum(TaxTreatment)
  taxTreatment?: TaxTreatment;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Matches(rate)
  taxRate?: string | null;
  @ApiPropertyOptional({ type: Boolean, nullable: true })
  @IsOptional()
  @IsBoolean()
  certificateAvailable?: boolean | null;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Matches(day)
  @IsDateString({ strict: true })
  startDate?: string | null;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Matches(day)
  @IsDateString({ strict: true })
  endDate?: string | null;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2147483647)
  capacity?: number | null;
  @ApiPropertyOptional()
  @ValidateIf(optionalNumber)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  displayOrder?: number;
}
export class UpdateCoursePlanDto extends PartialType(CreateCoursePlanDto, {
  skipNullProperties: false,
}) {}
export class CoursePlanQueryDto extends CatalogPageDto {
  @ApiPropertyOptional({ enum: CatalogStatus })
  @IsOptional()
  @IsEnum(CatalogStatus)
  status?: CatalogStatus;
  @ApiPropertyOptional({ enum: DeliveryMode })
  @IsOptional()
  @IsEnum(DeliveryMode)
  mode?: DeliveryMode;
  @ApiPropertyOptional({ enum: DurationUnit })
  @IsOptional()
  @IsEnum(DurationUnit)
  durationUnit?: DurationUnit;
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  durationValue?: number;
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @Matches(money)
  minFee?: string;
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @Matches(money)
  maxFee?: string;
  @ApiPropertyOptional({ enum: ['displayOrder', 'title', 'createdAt', 'fee'] })
  @IsOptional()
  @Matches(/^(displayOrder|title|createdAt|fee)$/)
  sortBy: 'displayOrder' | 'title' | 'createdAt' | 'fee' = 'displayOrder';
  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional()
  @Matches(/^(asc|desc)$/)
  sortOrder: 'asc' | 'desc' = 'asc';
}

export class SyllabusItemDto {
  @ApiProperty()
  @Transform(label)
  @IsString()
  @IsNotEmpty()
  @MaxLength(180)
  title: string;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(text)
  @IsString()
  @MaxLength(10000)
  description?: string | null;
  @ApiProperty() @IsInt() @Min(0) @Max(2147483647) position: number;
}
export class UpdateSyllabusItemDto extends PartialType(SyllabusItemDto, {
  skipNullProperties: false,
}) {}
export class SyllabusOrderDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(500)
  @ArrayUnique()
  @Matches(id, { each: true })
  ids: string[];
}
export class SyllabusOverrideDto {
  @ApiProperty() @IsBoolean() enabled: boolean;
}
