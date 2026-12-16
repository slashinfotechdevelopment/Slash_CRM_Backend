import { TaskTimerStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerTasktimepauseRelationshipIntegrityDatabaseConstraints(fixture: Fixture) {
  describe('10. TaskTimePause Relationship Integrity & Database Constraints', () => {
    let testEntryAId: string;

    beforeAll(async () => {
      // Create a closed test work entry on taskA for emp1
      const started = new Date(Date.now() - 3600000);
      const ended = new Date(Date.now() - 1800000);
      const entry = await fixture.prisma.taskTimeEntry.create({
        data: {
          taskId: fixture.taskAId,
          userId: fixture.emp1DeptAId,
          workDate: new Date(),
          startedAt: started,
          endedAt: ended,
          durationSeconds: 1800,
          status: TaskTimerStatus.PAUSED,
        },
      });
      testEntryAId = entry.id;
    });

    it('Scenario 16a: Raw SQL - Cross-Employee pause link is rejected by Composite FK constraint', async () => {
      // Attempt to link a pause belonging to emp2 to a work entry belonging to emp1
      const invalidPauseId = `p_bad_usr_${Date.now()}`.substring(0, 30);
      let errorThrown: any = null;

      try {
        await fixture.prisma.$executeRaw`
          INSERT INTO task_time_pauses (
            id, task_id, user_id, preceding_time_entry_id, paused_at, reason, created_at, updated_at
          ) VALUES (
            ${invalidPauseId}, ${fixture.taskAId}, ${fixture.emp2DeptAId}, ${testEntryAId}, NOW(), 'TEA_BREAK', NOW(), NOW()
          )
        `;
      } catch (err: any) {
        errorThrown = err;
      }

      expect(errorThrown).not.toBeNull();
      // MySQL Error 1452: foreign key constraint fails
      expect(errorThrown.message).toMatch(/(1452|foreign key constraint fails)/i);
    });

    it('Scenario 16b: Raw SQL - Cross-Task pause link is rejected by Composite FK constraint', async () => {
      // Attempt to link a pause for taskB to a work entry on taskA (both emp1)
      const invalidPauseId = `p_bad_tsk_${Date.now()}`.substring(0, 30);
      let errorThrown: any = null;

      try {
        await fixture.prisma.$executeRaw`
          INSERT INTO task_time_pauses (
            id, task_id, user_id, preceding_time_entry_id, paused_at, reason, created_at, updated_at
          ) VALUES (
            ${invalidPauseId}, ${fixture.taskBId}, ${fixture.emp1DeptAId}, ${testEntryAId}, NOW(), 'TEA_BREAK', NOW(), NOW()
          )
        `;
      } catch (err: any) {
        errorThrown = err;
      }

      expect(errorThrown).not.toBeNull();
      expect(errorThrown.message).toMatch(/(1452|foreign key constraint fails)/i);
    });

    it('Scenario 16c: Raw SQL - Pause cannot point to unclosed work entry (Trigger check)', async () => {
      // Create an open running entry
      const openEntry = await fixture.prisma.taskTimeEntry.create({
        data: {
          taskId: fixture.taskAId,
          userId: fixture.emp1DeptAId,
          workDate: new Date(),
          startedAt: new Date(),
          endedAt: null,
          status: TaskTimerStatus.RUNNING,
        },
      });

      const invalidPauseId = `p_bad_opn_${Date.now()}`.substring(0, 30);
      let errorThrown: any = null;

      try {
        await fixture.prisma.$executeRaw`
          INSERT INTO task_time_pauses (
            id, task_id, user_id, preceding_time_entry_id, paused_at, reason, created_at, updated_at
          ) VALUES (
            ${invalidPauseId}, ${fixture.taskAId}, ${fixture.emp1DeptAId}, ${openEntry.id}, NOW(), 'TEA_BREAK', NOW(), NOW()
          )
        `;
      } catch (err: any) {
        errorThrown = err;
      }

      // Cleanup open entry
      await fixture.prisma.taskTimeEntry.delete({ where: { id: openEntry.id } });

      expect(errorThrown).not.toBeNull();
      expect(errorThrown.message).toMatch(/(Preceding work entry must be closed|45000)/i);
    });

    it('Scenario 16d: Raw SQL - Pause cannot start before preceding entry ended (Trigger check)', async () => {
      // testEntryAId ended at Date.now() - 1800000. Attempt pause starting at Date.now() - 2500000
      const earlierDate = new Date(Date.now() - 2500000);
      const invalidPauseId = `p_bad_tim_${Date.now()}`.substring(0, 30);
      let errorThrown: any = null;

      try {
        await fixture.prisma.$executeRaw`
          INSERT INTO task_time_pauses (
            id, task_id, user_id, preceding_time_entry_id, paused_at, reason, created_at, updated_at
          ) VALUES (
            ${invalidPauseId}, ${fixture.taskAId}, ${fixture.emp1DeptAId}, ${testEntryAId}, ${earlierDate}, 'TEA_BREAK', NOW(), NOW()
          )
        `;
      } catch (err: any) {
        errorThrown = err;
      }

      expect(errorThrown).not.toBeNull();
      expect(errorThrown.message).toMatch(/(Pause cannot begin before preceding work entry ended|45000)/i);
    });

    it('Scenario 16e: Raw SQL - Valid matching pause succeeds and links accurately', async () => {
      const validPauseId = `p_valid_${Date.now()}`.substring(0, 30);
      const validPauseTime = new Date();

      await fixture.prisma.$executeRaw`
        INSERT INTO task_time_pauses (
          id, task_id, user_id, preceding_time_entry_id, paused_at, reason, created_at, updated_at
        ) VALUES (
          ${validPauseId}, ${fixture.taskAId}, ${fixture.emp1DeptAId}, ${testEntryAId}, ${validPauseTime}, 'TEA_BREAK', NOW(), NOW()
        )
      `;

      const pause = await fixture.prisma.taskTimePause.findUnique({
        where: { id: validPauseId },
      });
      expect(pause).toBeDefined();
      expect(pause?.taskId).toBe(fixture.taskAId);
      expect(pause?.userId).toBe(fixture.emp1DeptAId);

      // Cleanup
      await fixture.prisma.taskTimePause.delete({ where: { id: validPauseId } });
    });
  });
}
