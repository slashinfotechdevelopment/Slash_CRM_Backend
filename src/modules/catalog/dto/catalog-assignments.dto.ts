import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  OfferingAssignmentResponsibility,
  RecordStatus,
} from '../../../generated/prisma/enums';
import { CatalogPageDto } from './catalog.dto';

const idPattern = /^[a-z0-9_-]{1,30}$/i;
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class AssignmentQueryDto extends CatalogPageDto {
  @ApiPropertyOptional({ enum: OfferingAssignmentResponsibility })
  @IsOptional()
  @IsEnum(OfferingAssignmentResponsibility)
  responsibility?: OfferingAssignmentResponsibility;

  @ApiPropertyOptional({ enum: RecordStatus })
  @IsOptional()
  @IsEnum(RecordStatus)
  status?: RecordStatus;
}

export class EligibleEmployeeQueryDto extends CatalogPageDto {
  @ApiProperty({ enum: OfferingAssignmentResponsibility })
  @IsEnum(OfferingAssignmentResponsibility)
  responsibility: OfferingAssignmentResponsibility;
}

export class AssignmentFieldsDto {
  @ApiPropertyOptional({ nullable: true, maxLength: 500 })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date', nullable: true })
  @IsOptional()
  @IsDateString({ strict: true })
  startDate?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date', nullable: true })
  @IsOptional()
  @IsDateString({ strict: true })
  endDate?: string | null;
}

export class CreateAssignmentDto extends AssignmentFieldsDto {
  @ApiProperty()
  @Matches(idPattern)
  employeeId: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class UpdateOfferingEmployeeAssignmentDto extends PartialType(AssignmentFieldsDto, {
  skipNullProperties: false,
}) {}

export class AssignmentStatusDto {
  @ApiProperty({ enum: RecordStatus })
  @IsEnum(RecordStatus)
  status: RecordStatus;
}

export class AssignmentRouteDto {
  @ApiProperty({ enum: ['courses', 'internships'] })
  @IsString()
  @IsNotEmpty()
  kind: string;

  @ApiProperty({ enum: ['trainers', 'mentors'] })
  @IsString()
  @IsNotEmpty()
  responsibility: string;
}
