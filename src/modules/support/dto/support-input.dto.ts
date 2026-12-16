import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Length, Matches, Min, ValidateIf } from 'class-validator';
import { SupportSource, SupportStatus, SupportType } from '../../../generated/prisma/enums';

const trim = Transform(({ value }) => typeof value === 'string' ? value.trim() : value);
const id = /^[a-z0-9_-]{1,30}$/i;

export class SupportSubmissionDto {
  @IsString() @Matches(/^[a-z0-9_-]{16,64}$/i)
  requestKey!: string;

  @trim @IsString() @Length(4, 180)
  subject!: string;

  @trim @IsString() @Length(10, 8000)
  description!: string;

  @trim @IsString() @Length(2, 120)
  requesterName!: string;

  @Matches(id)
  categoryId!: string;

  @IsOptional() @Matches(id)
  subcategoryId?: string;

  @Matches(id)
  priorityId!: string;
}

export class CreateSupportTicketDto extends SupportSubmissionDto {
  @IsEnum(SupportType)
  type!: SupportType;

  @IsEnum(SupportSource)
  source!: SupportSource;

  @IsOptional() @Matches(id)
  clientId?: string;

  @IsOptional() @Matches(id)
  contactId?: string;

  @IsOptional() @Matches(id)
  requesterId?: string;

  @IsOptional() @Matches(id)
  departmentId?: string;

  @IsOptional() @Matches(id)
  assigneeId?: string;
}

export class SupportVersionDto {
  @IsInt() @Min(1)
  version!: number;
}

export class SupportTransitionDto extends SupportVersionDto {
  @IsEnum(SupportStatus)
  status!: SupportStatus;

  @IsOptional() @trim @IsString() @Length(1, 4000)
  reason?: string;
}

export class SupportAssignDto extends SupportVersionDto {
  @ValidateIf((_object, value) => value !== null) @Matches(id)
  departmentId!: string | null;

  @ValidateIf((_object, value) => value !== null) @Matches(id)
  assigneeId!: string | null;

  @trim @IsString() @Length(3, 1000)
  reason!: string;
}

export class SupportReplyDto {
  @trim @IsString() @Length(1, 8000)
  body!: string;
}
