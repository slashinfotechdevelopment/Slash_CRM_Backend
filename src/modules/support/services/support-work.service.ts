import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { SupportTicket } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { WorkContextService } from '../../projects/services/work-context.service';
import { nullableText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { TaskCreateService } from '../../tasks/services/task-create.service';
import { SupportAccessService } from './support-access.service';
import { recordSupportEvent } from '../repositories/support-events.repository';
import { supportPermissions as p } from '../constants/support-permissions.constants';
import { supportLock } from './support-tickets.service';

const taskFields = { id: true, taskCode: true, title: true, status: true, departmentId: true, assigneeId: true,
  project: { select: { clientId: true } }, trainingPlacement: { select: { enrollment: { select: { clientId: true } } } },
  batchId: true, deletedAt: true } as const;

@Injectable()
export class SupportWorkService {
  constructor(private readonly db: PrismaService, private readonly access: SupportAccessService,
    private readonly tasks: TaskCreateService, private readonly work: WorkContextService) {}

  list(actor: Actor, ticketId: string) {
    return this.db.$transaction(async tx => {
      const ticket = await this.access.ticket(tx, actor, ticketId);
      const links = await tx.supportTaskLink.findMany({ where: { ticketId }, select: { taskId: true }, take: 100 });
      const taskRows = await Promise.all(links.map(async ({ taskId }) => {
        try {
          await this.access.grant(tx, actor, 'tasks.view');
          await this.work.requireTask(tx, actor, taskId);
          const task = await tx.task.findUniqueOrThrow({ where: { id: taskId }, select: taskFields });
          this.checkTicketContext(ticket, task);
          return { id: task.id, code: task.taskCode, title: task.title, status: task.status };
        } catch (error) {
          if (error instanceof ForbiddenException || error instanceof NotFoundException || error instanceof ConflictException) return null;
          throw error;
        }
      }));
      const visible = taskRows.filter(row => row !== null);
      const scope = await this.work.where(tx, actor).catch(error => {
        if (!(error instanceof ForbiddenException)) throw error;
        return { OR: [] };
      });
      const work = await tx.workLog.findMany({
        where: { AND: [scope, { taskId: { in: visible.map(task => task.id) } }] },
        orderBy: [{ workDate: 'desc' }, { id: 'desc' }], take: 100,
        select: { id: true, taskId: true, workDate: true, status: true, recordedSeconds: true },
      });
      return { tasks: visible, work };
    });
  }

  link(actor: Actor, ticketId: string, taskId: string) {
    return this.db.$transaction(async tx => {
      const ticket = await this.access.ticket(tx, actor, ticketId, p.task, true);
      await tx.$queryRaw`SELECT id FROM tasks WHERE id = ${taskId} FOR UPDATE`;
      await this.access.grant(tx, actor, 'tasks.view');
      await this.work.requireTask(tx, actor, taskId);
      const task = await tx.task.findUniqueOrThrow({ where: { id: taskId }, select: taskFields });
      this.checkTicketContext(ticket, task);
      return this.save(tx, actor, ticket, taskId);
    }, supportLock);
  }

  async create(actor: Actor, ticketId: string, input: unknown) {
    const body = object(input, ['title', 'description', 'assigneeId']);
    const title = requiredText(body.title, 'Task title', 255);
    const description = requiredText(body.description, 'Task description', 8000);
    const assigneeId = nullableText(body.assigneeId, 'assignee', 30, /^[a-z0-9]+$/i) ?? undefined;
    const dto = { title, description, assigneeId };
    const task = await this.tasks.createTask(actor.sub, actor.userType, dto, async (tx, row) => {
      const grant = await this.access.grant(tx, actor, 'tasks.create');
      const ticket = await this.access.ticket(tx, actor, ticketId, p.task, true);
      if (!grant.scopes.includes('ALL') &&
          !(grant.scopes.includes('OWN') && row.assigneeId === actor.sub) &&
          !(grant.scopes.includes('DEPARTMENT') && grant.departmentIds.includes(row.departmentId)) &&
          !(grant.scopes.includes('ASSIGNED') && row.assigneeId === actor.sub)) {
        throw new ForbiddenException('The Task is outside your creation scope.');
      }
      await this.access.grant(tx, actor, 'tasks.view');
      await this.work.requireTask(tx, actor, row.id);
      this.checkTicketContext(ticket, { ...row, trainingPlacement: null, project: null });
      await this.save(tx, actor, ticket, row.id);
    });
    return { id: task.id, code: task.taskCode, title: task.title, status: task.status };
  }

  private checkTicketContext(ticket: SupportTicket, task: {
    project: { clientId: string } | null; batchId: string | null;
    trainingPlacement: { enrollment: { clientId: string } } | null; deletedAt: Date | null; departmentId: string;
  }) {
    const clientId = task.project?.clientId ?? task.trainingPlacement?.enrollment.clientId;
    if (task.deletedAt || (task.batchId && !task.trainingPlacement) || (clientId && clientId !== ticket.clientId) ||
        (ticket.departmentId && task.departmentId !== ticket.departmentId)) {
      throw new ConflictException('Task context is unavailable for this ticket.');
    }
  }

  private async save(tx: Tx, actor: Actor, ticket: SupportTicket, taskId: string) {
    if (['CLOSED', 'CANCELLED'].includes(ticket.status)) throw new ConflictException('This ticket is closed to Task links.');
    const existing = await tx.supportTaskLink.findUnique({ where: { taskId } });
    if (existing?.ticketId === ticket.id) return { taskId };
    if (existing) throw new ConflictException('This Task is already attributed to another ticket.');
    await tx.supportTaskLink.create({ data: { ticketId: ticket.id, taskId } });
    await recordSupportEvent(tx, ticket.id, 'TASK_LINKED', actor, {});
    return { taskId };
  }
}
