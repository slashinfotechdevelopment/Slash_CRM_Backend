import { PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum, IsIn, IsISO8601, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, ValidateIf, ValidateNested,
} from 'class-validator';
import { DealStatus, DiscountType, OfferingType, StipendFrequency, TaxTreatment } from '../../../generated/prisma/enums';
import { CatalogPageDto } from '../../catalog/dto/catalog.dto';
import { CreateClientDto } from '../../clients/dto/client.dto';

const id = /^[a-z0-9_-]{1,30}$/i;
const amount = /^\d{1,14}(?:\.\d{1,2})?$/;
const rate = /^\d{1,3}(?:\.\d{1,4})?$/;
const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
const dateOnly = /^\d{4}-\d{2}-\d{2}$/;
const sortFields = ['createdAt', 'updatedAt', 'title', 'code', 'customerPayable'] as const;

export class DealPricingDto {
  @IsOptional() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @Matches(amount) baseAmount?: string;
  @IsOptional() @Matches(amount) hourlyRate?: string;
  @IsOptional() @Matches(/^\d{1,7}(?:\.\d{1,2})?$/) estimatedHours?: string;
  @IsOptional() @Matches(amount) registrationFee?: string;
  @IsOptional() @IsEnum(DiscountType) discountType?: DiscountType | null;
  @IsOptional() @Matches(/^\d{1,14}(?:\.\d{1,4})?$/) discountValue?: string | null;
  @IsOptional() @IsEnum(TaxTreatment) taxTreatment?: TaxTreatment;
  @IsOptional() @Matches(rate) taxRate?: string | null;
  @IsOptional() @Matches(amount) stipendAmount?: string;
  @IsOptional() @IsEnum(StipendFrequency) stipendFrequency?: StipendFrequency;
}

export class DealTextDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(180) title: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(10000) description?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(10000) requirements?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(10000) agreedScope?: string | null;
  @IsOptional() @Matches(dateOnly) @IsISO8601({ strict: true }) expectedStart?: string | null;
  @IsOptional() @Matches(dateOnly) @IsISO8601({ strict: true }) expectedEnd?: string | null;
}

export class UpdateDealDto extends PartialType(DealTextDto, { skipNullProperties: false }) {}

export class DealDraftDto extends DealTextDto {
  @Matches(id) departmentId: string;
  @IsOptional() @Matches(id) assignedToId?: string | null;
  @IsOptional() @Matches(id) serviceCategoryId?: string | null;
  @IsOptional() @Matches(id) serviceOfferingId?: string | null;
  @IsOptional() @Matches(id) offeringPlanId?: string | null;
  @IsOptional() @ValidateNested() @Type(() => DealPricingDto) pricing?: DealPricingDto;
}

export class CreateDealDto extends DealDraftDto {
  @Matches(id) clientId: string;
}

export class AssignDealDto {
  @Matches(id) departmentId: string;
  @ValidateIf((_, value) => value !== null) @Matches(id) assignedToId: string | null;
}

export class CancelDealDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(500) reason: string;
}

export class DealListDto extends CatalogPageDto {
  @IsOptional() @IsEnum(OfferingType) businessType?: OfferingType;
  @IsOptional() @IsEnum(DealStatus) status?: DealStatus;
  @IsOptional() @Matches(id) clientId?: string;
  @IsOptional() @Matches(id) serviceOfferingId?: string;
  @IsOptional() @Matches(id) sourceLeadId?: string;
  @IsOptional() @IsIn(['proposal', 'quotation']) commercialUse?: 'proposal' | 'quotation';
  @IsOptional() @IsIn(sortFields) sortBy: (typeof sortFields)[number] = 'createdAt';
  @IsOptional() @IsIn(['asc', 'desc']) sortOrder: 'asc' | 'desc' = 'desc';
}

export class DealEmployeeQueryDto extends CatalogPageDto {
  @Matches(id) departmentId: string;
}

export class DealHistoryDto extends CatalogPageDto {
  @IsOptional() @IsIn(['true', 'false']) archived?: string;
}

export class DealDepartmentDto extends CatalogPageDto {
  @IsOptional() @IsIn(['true', 'false']) assigning?: string;
}

export class DealClientSuggestionsDto extends CatalogPageDto {
  @IsOptional() @IsIn(['true', 'false']) reconcile?: string;
}

export class LeadConversionDealsDto extends CatalogPageDto {
  @Matches(id) clientId: string;
}

export class BusinessConvertLeadDto {
  @IsOptional() @Matches(id) clientId?: string;
  @IsOptional() @ValidateNested() @Type(() => CreateClientDto) newClient?: CreateClientDto;
  @IsOptional() @Matches(id) existingDealId?: string;
  @IsOptional() @ValidateNested() @Type(() => DealDraftDto) deal?: DealDraftDto;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) note?: string;
}

export class ReconcileLeadDto {
  @Matches(id) clientId: string;
  @IsOptional() @Matches(id) existingDealId?: string;
  @IsOptional() @ValidateNested() @Type(() => DealDraftDto) deal?: DealDraftDto;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(500) note: string;
}
