import { BadRequestException, Injectable } from '@nestjs/common';
import { type Deal, type OfferingPlan, type ServiceOffering } from '../../../generated/prisma/client';
import type { CatalogActor } from '../../catalog/services/catalog-access.service';
import type { Tx } from '../../clients/services/client-access.service';
import { LeadCatalogService } from '../../leads/services/lead-catalog.service';
import type { LeadClassificationDto } from '../../leads/dto/lead-classification.dto';
import { dealPricing } from '../utils/deal-pricing.util';
import type { DealPricingDto } from '../dto/deal.dto';

@Injectable()
export class DealCommercialService {
  constructor(private readonly catalog: LeadCatalogService) {}

  async selection(tx: Tx, actor: CatalogActor, input: LeadClassificationDto) {
    if (!input.serviceOfferingId) throw new BadRequestException('Select a catalog offering.');
    const selected = await this.catalog.resolve(tx, input, actor);
    const id = selected.serviceOfferingId!;
    const offering = await tx.serviceOffering.findUniqueOrThrow({ where: { id } });
    const plan = selected.offeringPlanId
      ? await tx.offeringPlan.findUniqueOrThrow({ where: { id: selected.offeringPlanId } })
      : null;
    if (offering.type !== 'DEVELOPMENT' && !plan)
      throw new BadRequestException('Select an applicable course or internship plan.');
    return { offering, plan };
  }

  terms(offering: ServiceOffering, plan: OfferingPlan | null, input?: DealPricingDto) {
    const terms = dealPricing(offering, plan, input);
    return {
      ...terms, serviceCategoryId: offering.categoryId, serviceOfferingId: offering.id, offeringPlanId: plan?.id ?? null,
      catalogSnapshot: {
        offering: { code: offering.code, title: offering.title },
        plan: plan ? { code: plan.code, title: plan.title } : null,
        businessType: offering.type,
        pricingKind: terms.pricingKind,
        durationValue: plan?.durationValue ?? offering.estimatedDurationValue,
        durationUnit: plan?.durationUnit ?? offering.estimatedDurationUnit,
        deliveryMode: plan?.mode ?? null,
      },
    };
  }

  confirmation(row: Deal) {
    const {
      currency, baseAmount, hourlyRate, estimatedHours, registrationFee, discountType, discountValue,
      discountAmount, taxTreatment, taxRate, taxAmount, customerPayable, stipendAmount, stipendFrequency,
    } = row;
    return {
      catalog: JSON.parse(JSON.stringify(row.catalogSnapshot)),
      description: row.description, requirements: row.requirements, agreedScope: row.agreedScope,
      expectedStart: row.expectedStart?.toISOString() ?? null, expectedEnd: row.expectedEnd?.toISOString() ?? null,
      currency, baseAmount: baseAmount.toFixed(2), hourlyRate: hourlyRate?.toFixed(2) ?? null,
      estimatedHours: estimatedHours?.toFixed(2) ?? null, registrationFee: registrationFee.toFixed(2), discountType,
      discountValue: discountValue?.toString() ?? null, discountAmount: discountAmount.toFixed(2), taxTreatment,
      taxRate: taxRate?.toString() ?? null, taxAmount: taxAmount.toFixed(2), customerPayable: customerPayable.toFixed(2),
      stipendAmount: stipendAmount?.toFixed(2) ?? null, stipendFrequency,
    };
  }
}
