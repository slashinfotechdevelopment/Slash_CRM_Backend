import request from 'supertest';
import { RecordStatus, SessionStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerInactiveTestUserBlockEmp001(fixture: Fixture) {
  describe('Inactive Test User Block (EMP001)', () => {
    it('should reject access (401 Unauthorized) for inactive user', async () => {
      const inactiveUser = await fixture.prisma.user.findFirstOrThrow({
        where: { userCode: 'EMP001' },
      });

      expect(inactiveUser.status).toBe(RecordStatus.INACTIVE);

      // Create a temporary session to test guard behavior
      const session = await fixture.prisma.userSession.create({
        data: {
          userId: inactiveUser.id,
          refreshTokenHash: `inactive_test_${Date.now()}`,
          status: SessionStatus.ACTIVE,
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      });
      fixture.createdSessionIds.push(session.id);

      const token = await fixture.jwtService.signAsync(
        {
          sub: inactiveUser.id,
          email: inactiveUser.email,
          userCode: inactiveUser.userCode,
          userType: 'EMPLOYEE',
          roles: [],
          sessionId: session.id,
        },
        {
          expiresIn: '1h',
        },
      );

      await request(fixture.app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);
    });
  });
}
