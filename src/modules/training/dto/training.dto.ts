import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { trainingKinds } from '../constants/training-permissions.constants';

export const trainingBatchStatuses = ['DRAFT', 'PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CLOSED', 'CANCELLED'] as const;
const date = /^\d{4}-\d{2}-\d{2}$/;

export class TrainingBatchQueryDto {
  @ApiPropertyOptional({ enum: [...trainingKinds] })
  @IsOptional()
  @IsIn(trainingKinds)
  kind?: typeof trainingKinds[number];

  @ApiPropertyOptional({ enum: [...trainingBatchStatuses] })
  @IsOptional()
  @IsIn(trainingBatchStatuses)
  status?: typeof trainingBatchStatuses[number];

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @Matches(/^\d{1,5}$/)
  page?: string;

  @IsOptional()
  @Matches(/^\d{1,3}$/)
  limit?: string;
}

export class TrainingEnrollmentDto {
  @ApiProperty()
  @Matches(/^[a-zA-Z0-9]{1,30}$/)
  participantId!: string;

  @ApiProperty()
  @Matches(/^[A-Za-z0-9_-]{16,64}$/)
  operationKey!: string;

  @ApiProperty({ format: 'date' })
  @Matches(date)
  startsOn!: string;

  @ApiProperty({ format: 'date' })
  @Matches(date)
  endsOn!: string;

  @ApiProperty({ type: Object })
  @IsObject()
  source!: object;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  paymentOverrideReason?: string;
}
