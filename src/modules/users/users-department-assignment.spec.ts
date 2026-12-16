import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { createUsersServiceFixture } from './utils/user-test-fixture.util';

describe('UsersService - Stage 1 & Stage 2', () => {
  let services: Awaited<ReturnType<typeof createUsersServiceFixture>>['services'];
  let prisma: any;
  let auditService: any;

  beforeEach(async () => {
    ({ services, prisma, auditService } = await createUsersServiceFixture());
  });

  describe('Stage 4 - Department Assignment Management', () => {
    describe('replaceDepartments', () => {
      it('should replace user departments with exactly one primary department', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-target',
          userType: { code: 'EMPLOYEE' },
        });
        prisma.department.findMany.mockResolvedValue([
          {
            id: 'dept-dev',
            code: 'DEVELOPMENT',
            name: 'Development',
          },
          {
            id: 'dept-qa',
            code: 'QA',
            name: 'Quality Assurance',
          },
        ]);
        prisma.userDepartment.findMany.mockResolvedValue([]);

        const result = await services.userDepartmentAssignmentService.replaceDepartments(
          'u-target',
          {
            departments: [
              { code: 'DEVELOPMENT', isPrimary: true },
              { code: 'QA', isPrimary: false },
            ],
          },
          'sa-id',
          'SUPER_ADMIN',
        );

        expect(result.departments).toHaveLength(2);
        expect(result.departments[0].isPrimary).toBe(true);
        expect(result.departments[1].isPrimary).toBe(false);
        expect(auditService.logAudit).toHaveBeenCalled();
      });

      it('should allow clearing all departments by providing empty array', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-target',
          userType: { code: 'EMPLOYEE' },
        });
        prisma.userDepartment.findMany.mockResolvedValue([]);

        const result = await services.userDepartmentAssignmentService.replaceDepartments(
          'u-target',
          { departments: [] },
          'sa-id',
          'SUPER_ADMIN',
        );

        expect(result.departments).toHaveLength(0);
      });

      it('should throw BadRequestException if multiple primary departments are provided', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-target',
          userType: { code: 'EMPLOYEE' },
        });

        await expect(
          services.userDepartmentAssignmentService.replaceDepartments(
            'u-target',
            {
              departments: [
                { code: 'DEVELOPMENT', isPrimary: true },
                { code: 'QA', isPrimary: true },
              ],
            },
            'sa-id',
            'SUPER_ADMIN',
          ),
        ).rejects.toThrow(BadRequestException);
      });

      it('should throw BadRequestException if no primary department is provided when assigning departments', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-target',
          userType: { code: 'EMPLOYEE' },
        });

        await expect(
          services.userDepartmentAssignmentService.replaceDepartments(
            'u-target',
            {
              departments: [
                { code: 'DEVELOPMENT', isPrimary: false },
                { code: 'QA', isPrimary: false },
              ],
            },
            'sa-id',
            'SUPER_ADMIN',
          ),
        ).rejects.toThrow(BadRequestException);
      });

      it('should throw ForbiddenException if Admin tries to modify Super Admin departments', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-sa',
          userType: { code: 'SUPER_ADMIN' },
        });

        await expect(
          services.userDepartmentAssignmentService.replaceDepartments(
            'u-sa',
            { departments: [{ code: 'DEVELOPMENT', isPrimary: true }] },
            'admin-id',
            'EMPLOYEE',
          ),
        ).rejects.toThrow(ForbiddenException);
      });

      it('should throw BadRequestException if any department does not exist', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-target',
          userType: { code: 'EMPLOYEE' },
        });
        prisma.department.findMany.mockResolvedValue([]); // not found

        await expect(
          services.userDepartmentAssignmentService.replaceDepartments(
            'u-target',
            { departments: [{ code: 'UNKNOWN_DEPT', isPrimary: true }] },
            'sa-id',
            'SUPER_ADMIN',
          ),
        ).rejects.toThrow(BadRequestException);
      });
    });
  });
});
