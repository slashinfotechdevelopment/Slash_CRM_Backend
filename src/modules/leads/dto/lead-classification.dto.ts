import { IsOptional, Matches } from 'class-validator';

const catalogId = /^[a-z0-9_-]{1,30}$/i;

export class LeadClassificationDto {
  @IsOptional() @Matches(catalogId) serviceCategoryId?: string | null;
  @IsOptional() @Matches(catalogId) serviceOfferingId?: string | null;
  @IsOptional() @Matches(catalogId) offeringPlanId?: string | null;
}
