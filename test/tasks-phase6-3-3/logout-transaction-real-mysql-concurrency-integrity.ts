import type { Fixture } from './fixture';
import { registerLogoutTransactionRealMysqlConcurrencyIntegrityCases1 } from './logout-transaction-real-mysql-concurrency-integrity-cases-1';
import { registerLogoutTransactionRealMysqlConcurrencyIntegrityCases2 } from './logout-transaction-real-mysql-concurrency-integrity-cases-2';
import { LogoutTransactionRealMysqlConcurrencyIntegrityState } from './logout-transaction-real-mysql-concurrency-integrity-state';

export function registerLogoutTransactionRealMysqlConcurrencyIntegrity(fixture: Fixture) {
  describe('11. Logout Transaction & Real MySQL Concurrency Integrity', () => {
    const scenario = new LogoutTransactionRealMysqlConcurrencyIntegrityState();
    registerLogoutTransactionRealMysqlConcurrencyIntegrityCases1(fixture, scenario);
    registerLogoutTransactionRealMysqlConcurrencyIntegrityCases2(fixture, scenario);
  });
}
