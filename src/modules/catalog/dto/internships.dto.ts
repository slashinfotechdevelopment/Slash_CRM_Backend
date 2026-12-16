import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { DeliveryMode, InternshipFinancialType, StipendFrequency } from '../../../generated/prisma/enums';
import { CreateCourseDto, CreateCoursePlanDto, CoursePlanQueryDto } from './courses.dto';

function InternshipText() {
  return applyDecorators(
    ApiPropertyOptional({ nullable: true }),
    IsOptional(),
    Transform(({ value }) => typeof value === 'string' ? value.trim() : value),
    IsString(),
    MaxLength(5000),
  );
}

export class CreateInternshipDto extends OmitType(CreateCourseDto, [
  'courseMode', 'demoAvailable', 'demoClassInformation',
] as const) {
  @ApiProperty({ enum: DeliveryMode }) @IsEnum(DeliveryMode) mode: DeliveryMode;
  @InternshipText() qualifications?: string | null;
  @InternshipText() requiredSkills?: string | null;
  @InternshipText() responsibilities?: string | null;
  @InternshipText() demoDescription?: string | null;
  @InternshipText() orientation?: string | null;
}

export class UpdateInternshipDto extends PartialType(
  OmitType(CreateInternshipDto, ['technologyIds'] as const),
  { skipNullProperties: false },
) {}

export class CreateInternshipPlanDto extends CreateCoursePlanDto {
  @ApiProperty({ enum: InternshipFinancialType })
  @IsEnum(InternshipFinancialType)
  financialType: InternshipFinancialType;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Matches(/^\d{1,12}(?:\.\d{1,2})?$/)
  stipendAmount?: string | null;

  @ApiPropertyOptional({ enum: StipendFrequency, nullable: true })
  @IsOptional()
  @IsEnum(StipendFrequency)
  stipendFrequency?: StipendFrequency | null;
}

export class UpdateInternshipPlanDto extends PartialType(CreateInternshipPlanDto, {
  skipNullProperties: false,
}) {}

export class InternshipPlanQueryDto extends CoursePlanQueryDto {
  @ApiPropertyOptional({ enum: InternshipFinancialType })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(InternshipFinancialType)
  financialType?: InternshipFinancialType;
}
