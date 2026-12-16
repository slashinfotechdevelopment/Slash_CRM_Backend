import { insightPeriod } from './utils/insight-period.util';
import { layoutChanges, resolveLayout, type Layout } from './utils/insight-layout-resolution.util';
import { widgetByKey } from './constants/insight-widget-registry.constants';

const attendance = widgetByKey.get('my-work.attendance')!;
const tasks = widgetByKey.get('my-work.my-tasks')!;
const dashboard = (data: Partial<Layout>): Layout => ({
  targetType: 'SYSTEM', targetId: '', priority: 0, active: true, section: null, widgets: [], revision: 1, ...data,
});

describe('dashboard rules', () => {
  it('resolves individual, department, and role order and removes unauthorized preferences', () => {
    const result = resolveLayout([attendance, tasks], [
      dashboard({ widgets: [{ key: attendance.key, availability: 'optional' }] }),
      dashboard({ targetType: 'ROLE', targetId: 'roleA', priority: 200, widgets: [{ key: tasks.key, availability: 'mandatory' }] }),
      dashboard({ targetType: 'DEPARTMENT', targetId: 'deptB', priority: 5, widgets: [{ key: tasks.key, availability: 'mandatory' }] }),
      dashboard({ targetType: 'DEPARTMENT', targetId: 'deptA', priority: 5, widgets: [{ key: tasks.key, availability: 'disabled' }] }),
      dashboard({ targetType: 'EMPLOYEE', targetId: 'employee', active: false, widgets: [{ key: tasks.key, availability: 'optional' }] }),
      dashboard({ targetType: 'EMPLOYEE', targetId: 'employee', widgets: [{ key: attendance.key, availability: 'mandatory' }] }),
    ], { section: 'finance', widgets: [{ key: attendance.key, visible: false }, { key: tasks.key, visible: true },
      { key: 'finance.outstanding-balances', visible: true }] });
    expect(result.widgets.map(({ key, mandatory, visible }) => ({ key, mandatory, visible }))).toEqual([
      { key: attendance.key, mandatory: true, visible: true },
    ]);
    expect(result.section).toBe('my-work');
  });

  it('rejects unknown keys, duplicate entries and out-of-bounds priorities', () => {
    const input = { active: true, revision: 0, priority: 0, section: null,
      widgets: [{ key: attendance.key, availability: 'optional' }] };
    expect(() => layoutChanges({ ...input, priority: 1001 })).toThrow();
    expect(() => layoutChanges({ ...input, widgets: [...input.widgets, ...input.widgets] })).toThrow();
    expect(() => layoutChanges({ ...input, widgets: [{ key: 'unknown', availability: 'optional' }] })).toThrow();
  });

  it('uses organization day boundaries and complete comparable calendar periods', () => {
    const now = new Date('2026-04-01T01:03:00Z');
    const result = insightPeriod({ period: 'financial-year' }, 'Asia/Kolkata', 4, 1, now);
    expect(result.labels).toEqual({ from: '2026-04-01', to: '2027-03-31', previousFrom: '2025-04-01', previousTo: '2026-03-31' });
    expect(result.timestamps.gte.toISOString()).toBe('2026-03-31T18:30:00.000Z');
  });

  it('handles daylight-saving days, leap dates and invalid bounds', () => {
    const period = insightPeriod({ period: 'custom', from: '2026-03-08', to: '2026-03-08' }, 'America/New_York', 4, 1);
    expect(period.timestamps.lt.getTime() - period.timestamps.gte.getTime()).toBe(23 * 3600000);
    expect(period.labels.previousFrom).toBe('2026-03-07');
    expect(() => insightPeriod({ period: 'custom', from: '2026-02-29', to: '2026-03-01' }, 'UTC', 4, 1)).toThrow();
    expect(() => insightPeriod({ period: 'custom', from: '2000-01-01', to: '2026-01-01' }, 'UTC', 4, 1)).toThrow();
  });
});
