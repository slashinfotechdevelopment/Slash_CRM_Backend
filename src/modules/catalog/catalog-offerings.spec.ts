import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  ValidationPipe,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import {
  CatalogStatus,
  OfferingType,
  RecordStatus,
} from '../../generated/prisma/enums';
import {
  CatalogMaster,
  CreateCatalogMasterDto,
  CreateDevelopmentOfferingDto,
  OfferingQueryDto,
  OfferingTechnologiesDto,
  UpdateDevelopmentOfferingDto,
} from './dto/catalog.dto';

import { draft, fixture, offering, staff } from './utils/catalog-test-fixture.util';

describe('Development catalog offering workflows', () => {
  it('allocates a code and creates a quotation-only draft and its mapping', async () => {
    const { offerings, tx } = fixture();
    await offerings.create({ ...draft, technologyIds: ['tech-1'] }, staff);
    expect(tx.$executeRaw).toHaveBeenCalledWith(
      expect.arrayContaining([expect.stringContaining('last_number + 1')]),
      'DEV',
    );
    expect(tx.serviceOffering.create).toHaveBeenCalledWith({
      data: {
        ...draft,
        type: OfferingType.DEVELOPMENT,
        code: 'DEV001',
        createdById: staff.sub,
      },
    });
    expect(tx.offeringTechnology.createMany).toHaveBeenCalledWith({
      data: [{ offeringId: offering.id, technologyId: 'tech-1' }],
    });
  });

  it('rejects an unauthorized department move and inactive or missing parents', async () => {
    const { offerings, tx } = fixture();
    await expect(
      offerings.update(offering.id, { departmentId: 'dept-2' }, staff),
    ).rejects.toBeInstanceOf(ForbiddenException);
    tx.department.findFirst.mockResolvedValue(null);
    await expect(offerings.create(draft, staff)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });

  it('validates merged pricing and lifecycle for offering updates', async () => {
    const { offerings, tx } = fixture();
    await expect(
      offerings.update(offering.id, { startingPrice: '10.00' }, staff),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      offerings.update(
        offering.id,
        {
          priceCurrency: 'INR',
          startingPrice: '10.00',
          maximumEstimatedPrice: '9.00',
        },
        staff,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await offerings.update(
      offering.id,
      { priceCurrency: 'INR', startingPrice: '10.00' },
      staff,
    );
    await offerings.status(offering.id, CatalogStatus.ACTIVE, staff);
    expect(tx.serviceOffering.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: { status: CatalogStatus.ACTIVE, updatedById: staff.sub },
      }),
    );
    await offerings.archive(offering.id, staff);
    expect(tx.serviceOffering.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: {
          deletedAt: expect.any(Date),
          deletedById: staff.sub,
          updatedById: staff.sub,
        },
      }),
    );
    await offerings.restore(offering.id, staff);
    expect(tx.serviceOffering.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: { deletedAt: null, deletedById: null, updatedById: staff.sub },
      }),
    );
  });

  it('preserves removed mapping rows and records the complete mapping change', async () => {
    const { offerings, tx } = fixture();
    await offerings.mapTechnologies(offering.id, ['tech-new'], staff);
    expect(tx.offeringTechnology.updateMany).toHaveBeenCalledWith({
      where: { offeringId: offering.id, technologyId: { in: ['tech-old'] } },
      data: { removedAt: expect.any(Date) },
    });
    expect(tx.offeringTechnology.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { removedAt: null } }),
    );
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        oldValues: { technologyIds: ['tech-old'] },
        newValues: { technologyIds: ['tech-new'] },
      }),
    });
  });

  it('filters active lookup results and counts using the same parent checks', async () => {
    const { offerings, tx } = fixture();
    const result = await offerings.lookup(new OfferingQueryDto(), staff);
    const [{ where }] = tx.serviceOffering.count.mock.calls[0];
    expect(where).toMatchObject({
      deletedAt: null,
      status: CatalogStatus.ACTIVE,
      category: { deletedAt: null, status: RecordStatus.ACTIVE },
      department: { deletedAt: null, status: RecordStatus.ACTIVE },
    });
    expect(tx.serviceOffering.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where }),
    );
    expect(result.pagination.total).toBe(1);
  });

  it('propagates a mandatory audit failure inside the mutation transaction', async () => {
    const { masters, tx, prisma } = fixture();
    let committed = false;
    (prisma.$transaction as jest.Mock).mockImplementation(async (work) => {
      const data = await work(tx);
      committed = true;
      return data;
    });
    tx.auditLog.create.mockRejectedValue(new Error('History write failed'));
    await expect(
      masters.create(
        CatalogMaster.Categories,
        { name: 'Development', code: 'DEV' },
        staff,
      ),
    ).rejects.toThrow('History write failed');
    expect(committed).toBe(false);
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'Serializable',
    });
  });

  it('retries a transaction write conflict as a whole', async () => {
    const { db, prisma } = fixture();
    (prisma.$transaction as jest.Mock)
      .mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('Deadlock', {
          code: 'P2034',
          clientVersion: 'test',
        }),
      )
      .mockResolvedValueOnce('DEV002');
    await expect(db.write(async () => 'DEV002')).resolves.toBe('DEV002');
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
  });

  it('normalizes codes and validates malformed HTTP payloads and pagination', async () => {
    const pipe = new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    const normalized = await pipe.transform(
      { name: '  Web  Apps ', code: ' web_app ' },
      { type: 'body', metatype: CreateCatalogMasterDto },
    );
    expect(normalized).toMatchObject({ name: 'Web Apps', code: 'WEB_APP' });
    await expect(
      pipe.transform(
        { ...draft, type: OfferingType.COURSE },
        { type: 'body', metatype: CreateDevelopmentOfferingDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform(
        { ...draft, startingPrice: -1.25 },
        { type: 'body', metatype: CreateDevelopmentOfferingDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform(
        { title: null },
        { type: 'body', metatype: UpdateDevelopmentOfferingDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform(
        { technologyIds: ['tech-1', 'tech-1'] },
        { type: 'body', metatype: OfferingTechnologiesDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform(
        { limit: '101' },
        { type: 'query', metatype: OfferingQueryDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform(
        { sortBy: 'description' },
        { type: 'query', metatype: OfferingQueryDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
