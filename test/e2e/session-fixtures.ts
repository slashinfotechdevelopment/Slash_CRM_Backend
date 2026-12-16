import { randomUUID } from 'node:crypto';
import type { JwtService } from '@nestjs/jwt';
import type { PrismaService } from '../../src/database/prisma.service';

interface FixtureClaims {
  sub: string;
  email: string;
  userCode?: string;
  userType: string;
  roles?: string[];
}

export async function createFixtureSession(
  prisma: PrismaService,
  jwt: JwtService,
  claims: FixtureClaims,
  expiresIn: '15m' | '1h' = '1h',
) {
  const session = await prisma.userSession.create({
    data: {
      userId: claims.sub,
      refreshTokenHash: 'fixture-' + randomUUID(),
      status: 'ACTIVE',
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });
  const token = await jwt.signAsync(
    { ...claims, sessionId: session.id },
    { expiresIn },
  );
  return { session, token };
}

export async function createTaskTestUser(
  prisma: PrismaService,
  jwt: JwtService,
  prefix: string,
  userType: 'SUPER_ADMIN' | 'EMPLOYEE' | 'CLIENT',
  departmentId: string | undefined,
  roleCode?: string,
) {
  const code = 'E2E_' + prefix + '_' + randomUUID().slice(0, 8);
  const user = await prisma.user.create({
    data: {
      userCode: code.slice(0, 30),
      name: 'Test ' + prefix,
      email: code.toLowerCase() + '@example.invalid',
      emailVerifiedAt: new Date(),
      ...(userType === 'CLIENT' ? { status: 'INACTIVE', deletedAt: new Date(), authenticationRetiredAt: new Date() }
        : { userType: { connect: { code: userType } } }),
      departments: departmentId
        ? { create: { departmentId, isPrimary: true } }
        : undefined,
      userRoles: roleCode
        ? { create: { role: { connect: { code: roleCode } } } }
        : undefined,
    },
  });
  const { session, token } = await createFixtureSession(prisma, jwt, {
    sub: user.id,
    email: user.email,
    userCode: user.userCode,
    userType,
    roles: roleCode ? [roleCode] : [],
  });
  return { id: user.id, user, token, session, sessionId: session.id };
}
