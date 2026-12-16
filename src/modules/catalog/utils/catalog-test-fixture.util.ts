import { AuditService } from '../../../common/audit/audit.service';
import type { PrismaService } from '../../../database/prisma.service';
import { Prisma } from '../../../generated/prisma/client';
import {
  CatalogStatus,
  DataScope,
  OfferingType,
  PricingModel,
  RecordStatus,
} from '../../../generated/prisma/enums';
import { CatalogAccessService } from '../services/catalog-access.service';
import { CatalogCodeService } from '../services/catalog-code.service';
import { CatalogMastersService } from '../services/catalog-masters.service';
import { CatalogOfferingsService } from '../services/catalog-offerings.service';
import { CatalogPersistenceService } from '../services/catalog-persistence.service';

export const staff = { sub: 'employee-1', userType: 'EMPLOYEE' };
export const primary = { sub: 'protected-admin', userType: 'SUPER_ADMIN' };
export const dbTx = (tx: object) => tx as Prisma.TransactionClient;
export const offering = {
  id: 'service-1',
  categoryId: 'cat-1',
  departmentId: 'dept-1',
  type: OfferingType.DEVELOPMENT,
  status: CatalogStatus.DRAFT,
  startingPrice: null,
  maximumEstimatedPrice: null,
  priceCurrency: null,
  estimatedDurationValue: null,
  estimatedDurationUnit: null,
  deletedAt: null,
};
export const category = {
  id: 'cat-1',
  name: 'Development',
  code: 'DEV',
  status: RecordStatus.ACTIVE,
  deletedAt: null,
};
export const draft = {
  title: 'Website development',
  categoryId: category.id,
  departmentId: 'dept-1',
  pricingModel: PricingModel.CUSTOM_QUOTE,
};

export function fixture() {
  const serviceCategory = {
    create: jest.fn().mockResolvedValue(category),
    findFirst: jest.fn().mockResolvedValue(category),
    findMany: jest.fn().mockResolvedValue([category]),
    count: jest.fn().mockResolvedValue(1),
    update: jest.fn(async ({ data }) => ({ ...category, ...data })),
  };
  const technologyCategory = {
    ...serviceCategory,
    create: jest.fn().mockResolvedValue({ ...category, id: 'tech-1' }),
    update: jest.fn(async ({ data }) => ({
      ...category,
      id: 'tech-1',
      ...data,
    })),
  };
  const serviceOffering = {
    create: jest.fn().mockResolvedValue(offering),
    findFirst: jest.fn().mockResolvedValue(offering),
    findMany: jest.fn().mockResolvedValue([offering]),
    count: jest.fn().mockResolvedValue(1),
    findUniqueOrThrow: jest.fn().mockResolvedValue(offering),
    update: jest.fn(async ({ data }) => ({ ...offering, ...data })),
  };
  const tx = {
    serviceCategory,
    technologyCategory,
    serviceOffering,
    offeringTechnology: {
      createMany: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
      findMany: jest
        .fn()
        .mockResolvedValue([{ technologyId: 'tech-old', removedAt: null }]),
    },
    department: { findFirst: jest.fn().mockResolvedValue({ id: 'dept-1' }) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    userPermission: { findFirst: jest.fn().mockResolvedValue(null) },
    rolePermission: {
      findMany: jest.fn().mockResolvedValue([{ dataScope: DataScope.OWN }]),
    },
    userDepartment: {
      findMany: jest.fn().mockResolvedValue([{ departmentId: 'dept-1' }]),
    },
    businessCodeSequence: {
      findUniqueOrThrow: jest.fn().mockResolvedValue({ lastNumber: 1 }),
    },
    $queryRaw: jest.fn().mockResolvedValue([]),
    $executeRaw: jest.fn().mockResolvedValue(1),
  };
  const prisma = {
    $transaction: jest.fn((work) => work(tx)),
  } as unknown as PrismaService;
  const access = new CatalogAccessService();
  const db = new CatalogPersistenceService(prisma, new AuditService(prisma));
  const masters = new CatalogMastersService(db, access);
  const offerings = new CatalogOfferingsService(
    db,
    access,
    new CatalogCodeService(),
  );
  return { tx, access, db, masters, offerings, prisma };
}
