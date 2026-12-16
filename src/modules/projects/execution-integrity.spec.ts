import { createHash } from 'node:crypto';
import { assertAcyclic } from './services/project-milestones.service';
import { businessWorkDay, manualInterval, maxWorkSeconds } from './repositories/work-intervals.repository';
import { records } from '../commercial-engagement/utils/acceptance-values.util';

describe('Phase 11.1 pure execution invariants', () => {
  it('rejects a deep dependency cycle and accepts disjoint predecessors', () => {
    expect(() => assertAcyclic('release', 'testing', [['testing', 'build'], ['build', 'release']])).toThrow('cycle');
    expect(() => assertAcyclic('release', 'testing', [['testing', 'build'], ['build', 'requirements']])).not.toThrow();
    expect(() => assertAcyclic('release', 'release', [])).toThrow('cycle');
  });

  it('validates real past work intervals and derives both the end and business day', () => {
    const now = new Date('2026-10-15T18:40:00Z'), startedAt = '2026-10-15T18:31:00Z';
    const record = manualInterval({ startedAt, durationSeconds: 120 }, now);
    expect(record.endedAt.toISOString()).toBe('2026-10-15T18:33:00.000Z');
    expect(businessWorkDay(record.startedAt).toISOString()).toBe('2026-10-16T00:00:00.000Z');
    expect(() => manualInterval({ startedAt, endedAt: '2026-10-15T18:41:00Z' }, now)).toThrow('past');
    expect(() => manualInterval({ startedAt: '2026-02-30T07:00:00Z', durationSeconds: 5 }, now)).toThrow('timestamp');
    expect(() => manualInterval({ startedAt, durationSeconds: maxWorkSeconds + 1 }, now)).toThrow('duration seconds');
    expect(() => manualInterval({ durationSeconds: 60 }, now)).toThrow('timestamp');
  });

  it('canonicalizes exact commercial snapshots independently of field ordering', () => {
    const digest = (value: object) => createHash('sha256').update(records(value)).digest('hex');
    const a = { terms: 'One milestone', items: [{ key: 'base', net: '10.00' }] };
    const b = { items: [{ net: '10.00', key: 'base' }], terms: 'One milestone' };
    expect(digest(a)).toBe(digest(b));
    expect(digest(a)).not.toBe(digest({ ...a, terms: 'Two milestones' }));
  });
});
