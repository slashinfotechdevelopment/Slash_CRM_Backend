import type { TrainingProgressService } from '../../training/services/training-progress.service';
import type { ReportContext } from '../utils/insight-query.util';
import { currentEligibility, eligibilityReport } from './training-workload.repository';

it('uses the shared portfolio pages for dashboard totals, detail paging and eligible contributors', async () => {
  const placements = (offset: number, size: number) => Array.from({ length: size }, (_, index) => ({
    placementId: 'placement-' + (offset + index), batchId: 'A', eligible: (offset + index) % 2 === 0, unmet: [],
  }));
  const activePortfolio = jest.fn(async function* () {
    yield placements(0, 100);
    yield placements(100, 12);
  });
  const ctx = { tx: { trainingEnrollment: { count: jest.fn().mockResolvedValue(7) } }, filters: {},
    actor: { sub: 'authorized-reviewer' }, personal: false, skip: 99, size: 3,
    access: { training: { where: jest.fn().mockResolvedValue({ departmentId: 'permitted' }) } },
  } as unknown as ReportContext;
  const progress = { activePortfolio } as unknown as TrainingProgressService;
  const report = await eligibilityReport(ctx, progress);
  expect(report.total).toBe(112);
  expect(report.rows.map(row => "Placement" in row ? row.Placement : null)).toEqual(['placement-99', 'placement-100', 'placement-101']);
  const ready = await eligibilityReport({ ...ctx, skip: 50, filters: { part: 'READY' } }, progress);
  expect(ready.total).toBe(56);
  expect(ready.rows.map(row => "Placement" in row ? row.Placement : null)).toEqual(['placement-100', 'placement-102', 'placement-104']);
  const metric = await currentEligibility({ ...ctx, widgets: [] }, { departmentId: 'permitted' }, progress);
  expect(metric.points.map(({ filter: _filter, ...point }) => point)).toEqual(report.summary);
});
