import { NotFoundException } from '@nestjs/common';
import { createTasksServiceFixture } from './utils/task-record-fixture.util';

describe('TasksService (Unit Tests)', () => {
  let services: Awaited<ReturnType<typeof createTasksServiceFixture>>['services'];
  let prismaMock: any;

  beforeEach(async () => {
    ({ services, prismaMock } = await createTasksServiceFixture());
  });

  describe('Tag Management Functionality', () => {
    it('listTags should return tags with association count', async () => {
      prismaMock.taskTag.findMany.mockResolvedValue([
        { id: 'tag_1', name: 'backend', color: '#123456', _count: { tasks: 5 } },
      ]);

      const tags = await services.taskTagService.listTags();
      expect(tags.length).toBe(1);
      expect(tags[0].name).toBe('backend');
    });

    it('createTag should format tag name to trimmed lowercase and upsert', async () => {
      prismaMock.taskTag.upsert.mockResolvedValue({
        id: 'tag_new',
        name: 'database',
        color: '#00FF00',
      });

      const tag = await services.taskTagService.createTag({
        name: '  DATABASE  ',
        color: '#00FF00',
      });

      expect(tag.name).toBe('database');
      expect(prismaMock.taskTag.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { name: 'database' },
          create: { name: 'database', color: '#00FF00' },
        }),
      );
    });

    it('deleteTag should delete existing tag', async () => {
      prismaMock.taskTag.findUnique.mockResolvedValue({
        id: 'tag_1',
        name: 'old_tag',
      });
      prismaMock.taskTag.delete.mockResolvedValue({ id: 'tag_1' });

      const res = await services.taskTagService.deleteTag('tag_1');
      expect(res.success).toBe(true);
      expect(prismaMock.taskTag.delete).toHaveBeenCalledWith({
        where: { id: 'tag_1' },
      });
    });

    it('deleteTag should throw NotFoundException for non-existent tag', async () => {
      prismaMock.taskTag.findUnique.mockResolvedValue(null);

      await expect(services.taskTagService.deleteTag('tag_missing')).rejects.toThrow(NotFoundException);
    });
  });
});
