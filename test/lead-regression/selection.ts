import { randomUUID } from 'node:crypto';
import type { LeadRegressionContext } from './context';

export function createConversionSelection(prisma: LeadRegressionContext['prisma'], actorId: string) {
  const suffix = randomUUID().slice(0, 8);
  return prisma.$transaction(async (tx) => {
    const department = await tx.department.findFirstOrThrow({
      where: { status: 'ACTIVE', deletedAt: null },
    });
    const category = await tx.serviceCategory.create({
      data: { code: 'CAT-' + suffix, name: 'Conversion ' + suffix, status: 'ACTIVE', createdById: actorId },
    });
    const offering = await tx.serviceOffering.create({
      data: {
        code: 'OFF-' + suffix, title: 'Conversion ' + suffix, type: 'DEVELOPMENT',
        status: 'ACTIVE', pricingModel: 'FIXED', startingPrice: '100', priceCurrency: 'INR',
        categoryId: category.id, departmentId: department.id, createdById: actorId,
      },
    });
    const client = await tx.client.create({
      data: {
        code: 'CL-' + suffix, displayName: 'Conversion ' + suffix, type: 'INDIVIDUAL',
        individualName: 'Conversion ' + suffix, departmentId: department.id, createdById: actorId,
      },
    });
    return { category, offering, client };
  });
}
