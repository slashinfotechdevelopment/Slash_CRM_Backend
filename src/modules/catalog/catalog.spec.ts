import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  AuditAction,
  DataScope,
  PermissionEffect,
  RecordStatus,
} from '../../generated/prisma/enums';
import { catalogPermissions } from './services/catalog-access.service';
import { CatalogMaster, CatalogMasterQueryDto } from './dto/catalog.dto';

import {
  category,
  dbTx,
  fixture,
  offering,
  primary,
  staff,
} from './utils/catalog-test-fixture.util';

describe('Phase 8.1 catalog', () => {
  it.each([CatalogMaster.Categories, CatalogMaster.Technologies])(
    'creates, updates, archives and restores %s with audit history',
    async (master) => {
      const { tx, masters } = fixture();
      const records =
        master === CatalogMaster.Categories
          ? tx.serviceCategory
          : tx.technologyCategory;
      await masters.create(master, { name: 'Development', code: 'DEV' }, staff);
      expect(records.create).toHaveBeenCalledWith({
        data: { name: 'Development', code: 'DEV', createdById: staff.sub },
      });
      await masters.update(master, 'cat-1', { description: 'Updated' }, staff);
      if (master === CatalogMaster.Categories)
        tx.serviceOffering.count.mockResolvedValue(0);
      const archived = await masters.archive(master, 'cat-1', staff);
      expect(archived).toMatchObject({
        status: RecordStatus.ACTIVE,
        deletedAt: expect.any(Date),
        deletedById: staff.sub,
      });
      await masters.restore(master, 'cat-1', staff);
      expect(records.update).toHaveBeenLastCalledWith({
        where: { id: 'cat-1' },
        data: { deletedAt: null, deletedById: null, updatedById: staff.sub },
      });
      expect(
        tx.auditLog.create.mock.calls.map(([entry]) => entry.data.action),
      ).toEqual([
        AuditAction.CREATE,
        AuditAction.UPDATE,
        AuditAction.DELETE,
        AuditAction.RESTORE,
      ]);
    },
  );

  it('refuses to archive a service category while an unarchived offering depends on it', async () => {
    const { masters, tx } = fixture();
    await expect(
      masters.archive(CatalogMaster.Categories, category.id, staff),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.serviceCategory.update).not.toHaveBeenCalled();
    expect(tx.serviceOffering.count).toHaveBeenCalledWith({
      where: { categoryId: category.id, deletedAt: null },
    });
  });

  it('uses the identical scope for archived counts and paginated rows', async () => {
    const { masters, tx } = fixture();
    const query = Object.assign(new CatalogMasterQueryDto(), {
      page: 2,
      limit: 10,
      search: 'dev',
    });
    const result = await masters.list(
      CatalogMaster.Categories,
      query,
      staff,
      true,
    );
    const [{ where }] = tx.serviceCategory.count.mock.calls[0];
    expect(where).toMatchObject({
      deletedAt: { not: null },
      AND: [{ createdById: staff.sub }, { createdById: staff.sub }],
    });
    expect(tx.serviceCategory.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where, skip: 10, take: 10 }),
    );
    expect(result.pagination).toEqual({
      page: 2,
      limit: 10,
      total: 1,
      totalPages: 1,
    });
  });

  it('returns a scoped 404 for a record the actor cannot read', async () => {
    const { offerings, tx } = fixture();
    tx.serviceOffering.findFirst.mockResolvedValue(null);
    await expect(
      offerings.detail(offering.id, staff, false),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.serviceOffering.findFirst.mock.calls[0][0].where).toMatchObject({
      deletedAt: null,
      AND: [{ OR: [{ createdById: staff.sub }] }],
    });
  });

  it('applies explicit denial ahead of role scope and scopes archive separately', async () => {
    const { masters, tx } = fixture();
    tx.userPermission.findFirst.mockImplementation(async ({ where }) =>
      where.permission.code === catalogPermissions.archive
        ? { effect: PermissionEffect.DENY }
        : null,
    );
    await expect(
      masters.archive(CatalogMaster.Technologies, 'tech-1', staff),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.technologyCategory.update).not.toHaveBeenCalled();
  });

  it('uses explicit department memberships and fails closed for ASSIGNED', async () => {
    const { access, tx } = fixture();
    tx.rolePermission.findMany.mockResolvedValue([
      { dataScope: DataScope.DEPARTMENT },
      { dataScope: DataScope.OWN },
    ]);
    const scoped = await access.resolve(
      dbTx(tx),
      staff,
      catalogPermissions.development,
    );
    expect(access.offeringWhere(scoped)).toEqual({
      OR: [{ createdById: staff.sub }, { departmentId: { in: ['dept-1'] } }],
    });
    expect(() => access.assertDepartment(scoped, 'child-department')).toThrow(
      ForbiddenException,
    );
    tx.userPermission.findFirst.mockResolvedValue({
      effect: PermissionEffect.ALLOW,
      dataScope: DataScope.ASSIGNED,
    });
    const assigned = await access.resolve(
      dbTx(tx),
      staff,
      catalogPermissions.development,
    );
    expect(access.offeringWhere(assigned)).toEqual({ OR: [] });
    expect(access.masterWhere(assigned)).toEqual({ OR: [] });
    expect(access.departmentWhere(assigned)).toEqual({ id: { in: [] } });
    expect(
      access.offeringWhere(
        await access.resolve(dbTx(tx), primary, catalogPermissions.development),
      ),
    ).toEqual({});
  });
});
