import { PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsEnum, IsIn, IsNotEmpty, IsOptional, IsString, IsUrl, Matches, MaxLength, ValidateIf } from 'class-validator';
import { BusinessClientType, RecordStatus } from '../../../generated/prisma/enums';
import { CatalogPageDto } from '../../catalog/dto/catalog.dto';

const idPattern = /^[a-z0-9_-]{1,30}$/i;
const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
const upper = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim().toUpperCase() : value;
const manualActivities = ['NOTE', 'CALL', 'MEETING', 'FOLLOW_UP'] as const;
export const clientSortFields = ['displayName', 'code', 'createdAt', 'updatedAt'] as const;

export class ClientFieldsDto {
  @IsEnum(BusinessClientType) type: BusinessClientType;
  @IsNotEmpty() @Transform(trim) @IsString() @MaxLength(180) displayName: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(180) individualName?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(180) legalName?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(180) source?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(150) primaryContactName?: string | null;
  @IsOptional() @Transform(trim) @IsEmail() @MaxLength(191) email?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(30) phone?: string | null;
  @IsOptional() @Transform(trim) @IsEmail() @MaxLength(191) alternateEmail?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(30) alternatePhone?: string | null;
  @IsOptional() @Transform(trim) @IsUrl({ protocols: ['http', 'https'], require_protocol: true, require_valid_protocol: true }) @MaxLength(191) website?: string | null;
  @IsOptional() @Transform(upper) @Matches(/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/) gstin?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(5000) notes?: string | null;
}

export class ContactDto {
  @IsNotEmpty() @Transform(trim) @IsString() @MaxLength(150) name: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) designation?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(30) phone?: string | null;
  @IsOptional() @Transform(trim) @IsEmail() @MaxLength(191) email?: string | null;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() isPrimary?: boolean;
}

export class AddressDto {
  @IsNotEmpty() @Transform(trim) @IsString() @MaxLength(100) label: string;
  @IsNotEmpty() @Transform(trim) @IsString() @MaxLength(255) line1: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(255) line2?: string | null;
  @IsNotEmpty() @Transform(trim) @IsString() @MaxLength(100) city: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) state?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) postalCode?: string | null;
  @IsNotEmpty() @Transform(trim) @IsString() @MaxLength(100) country: string;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() billing?: boolean;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() shipping?: boolean;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() isPrimary?: boolean;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() defaultBilling?: boolean;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() defaultShipping?: boolean;
}

export class AssignmentDto {
  @Matches(idPattern) employeeId: string;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() isManager?: boolean;
}

export class UpdateAssignmentDto {
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() isManager?: boolean;
}

export class DepartmentDto {
  @Matches(idPattern) departmentId: string;
}


export class ManualActivityDto {
  @IsIn(manualActivities) type: (typeof manualActivities)[number];
  @IsNotEmpty() @Transform(trim) @IsString() @MaxLength(500) description: string;
}

export class CreateClientDto extends ClientFieldsDto {
  @Matches(idPattern) departmentId: string;
}

export class UpdateClientDto extends PartialType(ClientFieldsDto, { skipNullProperties: false }) {}
export class UpdateContactDto extends PartialType(ContactDto, { skipNullProperties: false }) {}
export class UpdateAddressDto extends PartialType(AddressDto, { skipNullProperties: false }) {}

export class ClientPageDto extends CatalogPageDto {
  @IsOptional() @IsEnum(BusinessClientType) type?: BusinessClientType;
  @IsOptional() @IsEnum(RecordStatus) status?: RecordStatus;
  @IsOptional() @Matches(idPattern) departmentId?: string;
  @IsOptional() @IsIn(clientSortFields) sortBy: (typeof clientSortFields)[number] = 'displayName';
  @IsOptional() @IsIn(['asc', 'desc']) sortOrder: 'asc' | 'desc' = 'asc';
}

const queryBool = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

export class ClientHistoryQuery extends CatalogPageDto {
  @IsOptional() @Transform(queryBool) @IsBoolean() archived?: boolean;
  @IsOptional() @Transform(queryBool) @IsBoolean() archivedClient?: boolean;
}

export class DepartmentQuery extends CatalogPageDto {
  @IsOptional() @Transform(queryBool) @IsBoolean() moving?: boolean;
}
