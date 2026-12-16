import type { CreateUserDto } from './dto/create-user.dto';
import { BadRequestException } from '@nestjs/common';
import { RecordStatus } from '../../generated/prisma/enums';
import { createUsersServiceFixture } from './utils/user-test-fixture.util';

describe('UsersService - Stage 1 & Stage 2', () => {
  let services: Awaited<ReturnType<typeof createUsersServiceFixture>>['services'];
  let prisma: any;
  let userCodeService: any;

  beforeEach(async () => {
    ({ services, prisma, userCodeService } = await createUsersServiceFixture());
  });

  describe('create - Super Admin & Admin Create Client', () => {
    it('should reject CLIENT account creation by staff', async () => {
      await expect(services.userCreateService.create({
        userType: 'CLIENT', name: 'Legacy Account', email: 'legacy@example.com',
      } as unknown as CreateUserDto, 'actor-id', 'EMPLOYEE')).rejects.toThrow(BadRequestException);
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(userCodeService.generateNextCode).not.toHaveBeenCalled();
    });

    it('should reject the retired CLIENT type without a legacy profile', async () => {
      prisma.userType.findFirst.mockResolvedValue({
        id: 'ut-cli',
        code: 'CLIENT',
        status: RecordStatus.ACTIVE,
      });
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        services.userCreateService.create(
          {
            userType: 'CLIENT',
            name: 'Arun Kumar',
            email: 'arun@example.com',
          } as unknown as CreateUserDto,
          'sa-id',
          'SUPER_ADMIN',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject the retired CLIENT type with a legacy profile', async () => {
      prisma.userType.findFirst.mockResolvedValue({
        id: 'ut-cli',
        code: 'CLIENT',
        status: RecordStatus.ACTIVE,
      });
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.media.findFirst.mockResolvedValue(null);

      await expect(
        services.userCreateService.create(
          {
            userType: 'CLIENT',
            name: 'Arun Kumar',
            email: 'arun@example.com',
            profile: { companyName: 'ABC Corp', logoMediaId: 'bad-media' },
          } as unknown as CreateUserDto,
          'sa-id',
          'SUPER_ADMIN',
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
