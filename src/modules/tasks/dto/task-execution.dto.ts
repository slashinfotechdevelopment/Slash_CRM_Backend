import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

import { workTypes } from '../../training/services/training-work-context.service';

export class TaskExecutionDto {
  @ApiPropertyOptional({ enum: [...workTypes] })
  @IsOptional()
  @IsIn(workTypes)
  workType?: typeof workTypes[number];

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Matches(/^[A-Za-z0-9]+$/)
  projectId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Matches(/^[A-Za-z0-9]+$/)
  milestoneId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Matches(/^[A-Za-z0-9]{1,30}$/)
  offeringId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Matches(/^[A-Za-z0-9]{1,30}$/)
  batchId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Matches(/^[A-Za-z0-9]{1,30}$/)
  sessionId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Matches(/^[A-Za-z0-9]{1,30}$/)
  topicId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Matches(/^[A-Za-z0-9]{1,30}$/)
  placementId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Matches(/^[A-Za-z0-9]{1,30}$/)
  activityId?: string | null;
}
