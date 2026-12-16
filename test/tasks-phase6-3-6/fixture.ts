import { createTaskTestUser } from '../e2e/session-fixtures';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as path from 'path';
import { PrismaService } from '../../src/database/prisma.service';
import { TaskPriority, TaskStatus } from '../../src/generated/prisma/client';
import { TasksStorageReconciliationService } from '../../src/modules/tasks/storage/services/tasks-storage-reconciliation.service';

export class Fixture {
  app!: INestApplication;
  prisma!: PrismaService;
  jwtService!: JwtService;
  reconciliationService!: TasksStorageReconciliationService;
  createdUserIds: string[] = [];
  createdTaskIds: string[] = [];
  createdMediaIds: string[] = [];
  deptAId!: string;
  deptBId!: string;
  superAdminToken!: string;
  superAdminId!: string;
  managerDeptAToken!: string;
  managerDeptAId!: string;
  managerDeptBToken!: string;
  managerDeptBId!: string;
  emp1DeptAToken!: string;
  emp1DeptAId!: string;
  clientToken!: string;
  clientUserId!: string;
  testTaskId!: string;
  testTaskDeptBId!: string;
  storageDir = path.resolve(process.env.STORAGE_LOCAL_ROOT!);
  tmpFixturesDir = path.join(process.env.TMPDIR!, 'task-media-fixtures');

  buildTestZipBuffer(
    entries: Array<{
      name: string;
      content: string;
      gpFlag?: number;
      externalAttr?: number;
      overrideCompressedSize?: number;
      overrideUncompressedSize?: number;
    }>,
  ): Buffer {
    const parts: Buffer[] = [];
    const cdEntries: Buffer[] = [];
    let offset = 0;

    for (const ent of entries) {
      const nameBuf = Buffer.from(ent.name, 'utf8');
      const dataBuf = Buffer.from(ent.content, 'utf8');
      const lfhOffset = offset;
      const gpFlag = ent.gpFlag || 0;
      const uncompSize = ent.overrideUncompressedSize !== undefined ? ent.overrideUncompressedSize : dataBuf.length;
      const compSize = ent.overrideCompressedSize !== undefined ? ent.overrideCompressedSize : dataBuf.length;

      const lfh = Buffer.alloc(30);
      lfh.writeUInt32LE(0x04034b50, 0);
      lfh.writeUInt16LE(20, 4);
      lfh.writeUInt16LE(gpFlag, 6);
      lfh.writeUInt16LE(0, 8);
      lfh.writeUInt16LE(0, 10);
      lfh.writeUInt16LE(0, 12);
      lfh.writeUInt32LE(0, 14);
      lfh.writeUInt32LE(compSize, 18);
      lfh.writeUInt32LE(uncompSize, 22);
      lfh.writeUInt16LE(nameBuf.length, 26);
      lfh.writeUInt16LE(0, 28);

      parts.push(lfh, nameBuf, dataBuf);
      offset += 30 + nameBuf.length + dataBuf.length;

      const cdh = Buffer.alloc(46);
      cdh.writeUInt32LE(0x02014b50, 0);
      cdh.writeUInt16LE(20, 4);
      cdh.writeUInt16LE(20, 6);
      cdh.writeUInt16LE(gpFlag, 8);
      cdh.writeUInt16LE(0, 10);
      cdh.writeUInt16LE(0, 12);
      cdh.writeUInt16LE(0, 14);
      cdh.writeUInt32LE(0, 16);
      cdh.writeUInt32LE(compSize, 20);
      cdh.writeUInt32LE(uncompSize, 24);
      cdh.writeUInt16LE(nameBuf.length, 28);
      cdh.writeUInt16LE(0, 30);
      cdh.writeUInt16LE(0, 32);
      cdh.writeUInt16LE(0, 34);
      cdh.writeUInt16LE(0, 36);
      const unsignedAttr = ent.externalAttr !== undefined ? ent.externalAttr >>> 0 : 0;
      cdh.writeUInt32LE(unsignedAttr, 38);
      cdh.writeUInt32LE(lfhOffset, 42);

      cdEntries.push(cdh, nameBuf);
    }

    const cdStart = offset;
    let cdSize = 0;
    for (const b of cdEntries) {
      parts.push(b);
      cdSize += b.length;
    }

    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(cdSize, 12);
    eocd.writeUInt32LE(cdStart, 16);
    eocd.writeUInt16LE(0, 20);
    parts.push(eocd);

    return Buffer.concat(parts);
  }

  async createTestTaskDirect(params: {
    title: string;
    createdById: string;
    assigneeId?: string;
    departmentId: string;
    status?: TaskStatus;
  }) {
    const taskCount = await this.prisma.task.count();
    const taskCode = `TSK-${String(taskCount + 1).padStart(5, '0')}`;

    const task = await this.prisma.task.create({
      data: {
        taskCode,
        title: params.title,
        description: 'Task for attachment and storage verification',
        status: params.status || TaskStatus.IN_PROGRESS,
        priority: TaskPriority.MEDIUM,
        progress: 0,
        startDate: new Date(),
        createdById: params.createdById,
        assigneeId: params.assigneeId,
        departmentId: params.departmentId,
      },
    });
    this.createdTaskIds.push(task.id);
    return task;
  }

  async createTestUser(
    prefix: string,
    userTypeCode: 'SUPER_ADMIN' | 'EMPLOYEE' | 'CLIENT',
    deptId: string,
    roleCode?: string,
  ) {
      const result = await createTaskTestUser(this.prisma, this.jwtService, prefix, userTypeCode, deptId, roleCode);
      this.createdUserIds.push(result.user.id);
      return result;
    }
}
