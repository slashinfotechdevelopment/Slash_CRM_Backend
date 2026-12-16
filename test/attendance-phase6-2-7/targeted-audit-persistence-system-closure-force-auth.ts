import type { Fixture } from './fixture';
import { registerTargetedAuditPersistenceSystemClosureForceAuthCases1 } from './targeted-audit-persistence-system-closure-force-auth-cases-1';
import { registerTargetedAuditPersistenceSystemClosureForceAuthCases2 } from './targeted-audit-persistence-system-closure-force-auth-cases-2';

export function registerTargetedAuditPersistenceSystemClosureForceAuth(fixture: Fixture) {
  describe('6. Targeted Audit: Persistence, System Closure & Force Auth', () => {
    registerTargetedAuditPersistenceSystemClosureForceAuthCases1(fixture);
    registerTargetedAuditPersistenceSystemClosureForceAuthCases2(fixture);
  });
}
