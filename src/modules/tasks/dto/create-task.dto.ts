import { TaskExecutionDto } from './task-execution.dto';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { TaskPriority } from '../../../generated/prisma/enums';

export class CreateTaskDto extends TaskExecutionDto {
  @ApiProperty({
    description: 'Task title.',
    example: 'Implement task assignment notification handler',
    maxLength: 255,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title: string;

  @ApiProperty({
    description: 'Detailed description of the task.',
    example: 'Build email and webhook notification triggers for newly assigned tasks.',
  })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiPropertyOptional({
    description: 'Task priority level.',
    enum: TaskPriority,
    default: TaskPriority.MEDIUM,
    example: TaskPriority.HIGH,
  })
  @IsOptional()
  @IsEnum(TaskPriority, {
    message: 'priority must be one of: LOW, MEDIUM, HIGH, URGENT.',
  })
  priority?: TaskPriority = TaskPriority.MEDIUM;

  @ApiPropertyOptional({
    description: 'Task category classification.',
    default: 'GENERAL',
    example: 'DEVELOPMENT',
    maxLength: 50,
  })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  category?: string = 'GENERAL';

  @ApiPropertyOptional({
    description: 'Task start date in YYYY-MM-DD format. Defaults to current date if omitted.',
    example: '2026-11-05',
  })
  @IsOptional()
  @IsDateString({}, { message: 'startDate must be a valid ISO date string (YYYY-MM-DD).' })
  startDate?: string;

  @ApiPropertyOptional({
    description: 'Task start time (e.g. "09:30" or "09:30 AM").',
    example: '09:30',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  startTime?: string;

  @ApiPropertyOptional({
    description: 'Task due date in YYYY-MM-DD format.',
    example: '2026-11-12',
  })
  @IsOptional()
  @IsDateString({}, { message: 'dueDate must be a valid ISO date string (YYYY-MM-DD).' })
  dueDate?: string;

  @ApiPropertyOptional({
    description: 'Task end time (e.g. "17:30" or "05:30 PM").',
    example: '17:30',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  endTime?: string;

  @ApiPropertyOptional({
    description: 'Estimated effort in hours (up to 2 decimal places).',
    example: 8.5,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  estimatedHours?: number;

  @ApiPropertyOptional({
    description:
      'Target assignee User ID. If omitted by an employee creating a personal task, defaults to the creator.',
    example: 'clx01user000123',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  assigneeId?: string;

  @ApiPropertyOptional({
    description:
      'Array of target assignee User IDs for team/multi-person task creation. Creates linked task for each assignee.',
    example: ['clx01user0001', 'clx01user0002'],
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  assigneeIds?: string[];

  @ApiPropertyOptional({
    description: 'Array of tag names to associate with the task.',
    example: ['backend', 'nestjs', 'urgent'],
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}

