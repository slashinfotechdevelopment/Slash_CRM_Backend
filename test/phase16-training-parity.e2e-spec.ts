import { trainingPermissions } from '../src/modules/training/constants/training-permissions.constants';
import { batchRoute, relativeDay, trainingFixture } from './phase112-fixture';

jest.setTimeout(120000);
const root = '/api/insights/dashboard/training';
type Point = { label: string; value: string | number };
type Widget = { key: string; metric?: { points: Point[] }; error?: string };

function metric(list: Widget[], key: string) {
  const widget = list.find(item => item.key === 'training.' + key);
  expect(widget?.error).toBeUndefined();
  expect(widget?.metric).toBeDefined();
  return widget!.metric!.points;
}

it('counts a transferred enrollment once and separates private stipend obligations from fees', async () => {
  expect(process.env.DB_NAME).toMatch(/^slash_legacy_test_phase16_restore_[a-f0-9]{12}$/);
  const f = await trainingFixture();
  try {
    const a = await f.createBatch(), b = await f.createBatch();
    const person = await f.enrollParticipant(a.id);
    const section = async (filters: object, token = f.manager.token): Promise<Widget[]> =>
      (await f.api(token).get(root).query(filters).expect(200)).body.data.items;
    const count = async (filters: object) => metric(await section({ training: 'courses', ...filters }),
      'enrollment-analytics').find(point => point.label === 'Active enrollments')?.value;
    expect(await count({ offering: f.course.id })).toBe(1);
    await f.api().post(batchRoute(a.id, 'enrollments/' + person.placementId + '/change')).send({
      kind: 'TRANSFER', destinationId: b.id, effectiveOn: relativeDay(2), reason: 'Isolated analytics transfer',
    }).expect(201);
    expect(await count({ offering: f.course.id })).toBe(1);
    expect(await count({ batch: a.id })).toBe(0);
    expect(await count({ batch: b.id })).toBe(1);

    const batch = await f.createBatch({ kind: 'INTERNSHIP', offeringId: f.internship.id, planId: f.stipend.id,
      attendanceBasis: 'DAILY' });
    const intern = await f.enrollParticipant(batch.id, { startsOn: relativeDay(-12), endsOn: relativeDay(1),
      source: { type: 'DIRECT', clientId: f.quoteClient.id, terms: { currency: 'INR', gross: '0', discount: '0',
        tax: '0', advance: '0', terms: 'Isolated stipend-based placement', stipendAmount: '500',
        stipendFrequency: 'WEEKLY', stipendConditions: 'Mentor review' } } });
    const route = batchRoute(batch.id, 'enrollments/' + intern.placementId);
    await f.api().post(batchRoute(batch.id, 'attendance')).send({ day: relativeDay(-11),
      entries: [{ placementId: intern.placementId, status: 'PRESENT' }] }).expect(201);
    await f.api().post(route + '/stipend-policy').send({ startsOn: relativeDay(-12), eligible: true, minimumAttendance: 80,
      conditions: 'Mentor review complete', reason: 'Isolated stipend eligibility' }).expect(201);
    const record = (await f.api().post(route + '/stipends').send({ periodStart: relativeDay(-12) }).expect(201)).body.data;
    await f.api().post(route + '/stipends/' + record.id).send({ action: 'APPROVE', reason: 'Approved fixture' }).expect(201);
    await f.api().post(route + '/stipends/' + record.id).send({ action: 'ADJUST', amount: '-25', reason: 'Approved adjustment' }).expect(201);

    for (const filters of [{ batch: batch.id }, { offering: f.internship.id }, { plan: f.stipend.id }]) {
      const overview = await section(filters);
      expect(metric(overview, 'internship-financials')).toEqual([{ label: 'STIPEND_BASED', value: 1 }]);
      expect(overview.map(widget => widget.error).filter(Boolean)).toEqual([]);
    }
    const internship = await section({ training: 'internships', batch: batch.id });
    expect(metric(internship, 'internship-financials')).toEqual([{ label: 'STIPEND_BASED', value: 1 }]);
    expect(metric(internship, 'stipend-overview')).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: 'Stipend · APPROVED', value: '475.00' }),
    ]));
    await f.grant(f.scoped.id, trainingPermissions.stipend_view, 'ALL', 'DENY');
    const restricted = await section({ training: 'internships', batch: batch.id }, f.scoped.token);
    expect(restricted.map(widget => widget.key)).not.toContain('training.stipend-overview');
  } finally {
    await f.app.close();
  }
});
