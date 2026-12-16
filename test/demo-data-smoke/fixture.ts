import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../src/database/prisma.service';
import { SessionStatus } from '../../src/generated/prisma/enums';

export class Fixture {
  app!: INestApplication;
  prisma!: PrismaService;
  jwtService!: JwtService;
  demoData?: Awaited<ReturnType<typeof import('./demo-fixtures').createDemoSmokeFixtures>>;
  createdSessionIds: string[] = [];

  async getAuthTokenForUserCode(userCode: string) {
    const user = await this.prisma.user.findFirstOrThrow({
      where: { userCode },
      include: {
        userType: true,
        userRoles: { include: { role: true } },
      },
    });

    if (!user.userType && !user.authenticationRetiredAt) {
      throw new Error('Fixture user has no active or retired identity type.');
    }

    const session = await this.prisma.userSession.create({
      data: {
        userId: user.id,
        refreshTokenHash: `smoke_test_hash_${Date.now()}_${Math.random()}`,
        status: SessionStatus.ACTIVE,
        expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000), // 2 hours
      },
    });
    this.createdSessionIds.push(session.id);

    const roleCodes = user.userRoles.map((ur) => ur.role.code);
    const token = await this.jwtService.signAsync(
      {
        sub: user.id,
        email: user.email,
        userCode: user.userCode,
        userType: user.userType?.code ?? 'CLIENT',
        roles: roleCodes,
        sessionId: session.id,
      },
      {
        expiresIn: '2h',
      },
    );

    return { user, token };
  }
}
