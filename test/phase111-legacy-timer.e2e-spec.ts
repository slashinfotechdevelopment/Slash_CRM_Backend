import { randomUUID } from 'node:crypto';
import { executionFixture, tasks, work } from './execution-fixture';

describe('Phase 11.1 legacy Task timer conflicts', () => {
  let f: Awaited<ReturnType<typeof executionFixture>>;
  beforeAll(async () => {
    f = await executionFixture();
    for (const action of ['play', 'pause', 'resume', 'stop']) {
      await f.grant(f.manager.id, 'tasks.timer.' + action);
    }
  }, 55000);
  afterAll(async () => { await f?.app.close(); });

  it('rejects legacy play and resume while a shared Work Log timer is running', async () => {
    const task = await f.task({ assigneeId: f.manager.id });
    const legacy = tasks + '/' + task.id + '/timer/';
    await f.api().post(legacy + 'play').send({}).expect(200);
    await f.api().post(legacy + 'pause').send({ reason: 'OTHER', customDescription: 'Isolated pause' }).expect(200);
    const timer = (await f.api().post(work + '/timers').send({
      workType: 'INTERNAL', description: 'Shared timer', operationKey: randomUUID(),
    }).expect(201)).body.data;
    try {
      for (const action of ['play', 'resume']) {
        const response = await f.api().post(legacy + action).send({}).expect(409);
        expect(response.body.message).toBe('A shared Work Log timer is already running');
      }
      expect(await f.prisma.taskTimeEntry.count({ where: { taskId: task.id } })).toBe(1);
      expect(await f.prisma.taskTimePause.count({ where: { taskId: task.id, resumedAt: null } })).toBe(1);
    } finally {
      await f.api().post(work + '/' + timer.id + '/timer').send({ version: timer.version, action: 'STOP' }).expect(201);
    }
    await f.api().post(legacy + 'resume').send({}).expect(200);
    await f.api().post(legacy + 'stop').send({}).expect(200);
  });

  it('directs Development Tasks to the shared Work Log timer', async () => {
    const project = await f.project();
    const task = await f.task({ workType: 'DEVELOPMENT', projectId: project.id, assigneeId: f.manager.id });
    for (const action of ['play', 'resume']) {
      const response = await f.api().post(tasks + '/' + task.id + '/timer/' + action).send({}).expect(409);
      expect(response.body.message).toBe('Use the shared Work Log timer for Development Tasks');
    }
    expect(await f.prisma.taskTimeEntry.count({ where: { taskId: task.id } })).toBe(0);
  });
});
