import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { calculateSessionDurationSeconds, formatDurationHuman, ONLINE_THRESHOLD_MS, resolveAdminDateRange } from '../utils/admin-dashboard.util';
import { QueryEmployeeActivityDto, QueryEmployeeSessionsDto } from '../dto/admin-dashboard.dto';
import { Prisma, SessionStatus } from '../../../generated/prisma/client';

@Injectable()
export class AdminDashboardEmployeeActivityService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Retrieves high-level login/logout activity and active duration per employee in range.
   * Online status = ACTIVE session with lastUsedAt within the last 20 minutes (ONLINE_THRESHOLD_MS).
   * Session duration = (revokedAt ?? lastUsedAt) - createdAt.
   */
  async getEmployeeActivity(query: QueryEmployeeActivityDto) {
    const { from, to } = resolveAdminDateRange(query.from, query.to);
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const userWhere: Prisma.UserWhereInput = {
      deletedAt: null,
      authenticationRetiredAt: null,
      userType: { code: { in: ['SUPER_ADMIN', 'EMPLOYEE'] } },
    };

    if (query.employeeId) {
      userWhere.id = query.employeeId;
    }

    const [total, users] = await Promise.all([
      this.prisma.user.count({ where: userWhere }),
      this.prisma.user.findMany({
        where: userWhere,
        skip,
        take: limit,
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          email: true,
          userCode: true,
          employeeProfile: {
            select: { designation: true },
          },
          departments: {
            select: {
              department: { select: { id: true, name: true, code: true } },
            },
          },
        },
      }),
    ]);

    const userIds = users.map((u) => u.id);

    // 1. Fetch active sessions within the 20-minute cutoff to determine online status
    const onlineCutoff = new Date(Date.now() - ONLINE_THRESHOLD_MS);
    const activeOnlineSessions = await this.prisma.userSession.findMany({
      where: {
        userId: { in: userIds },
        status: SessionStatus.ACTIVE,
        OR: [
          { lastUsedAt: { gte: onlineCutoff } },
          { AND: [{ lastUsedAt: null }, { createdAt: { gte: onlineCutoff } }] },
        ],
      },
      select: { userId: true },
    });
    const onlineUserIds = new Set(activeOnlineSessions.map((s) => s.userId));

    // 2. Fetch all sessions in range for duration and count aggregations
    const sessionsInRange = await this.prisma.userSession.findMany({
      where: {
        userId: { in: userIds },
        createdAt: { gte: from, lte: to },
      },
      select: {
        userId: true,
        createdAt: true,
        revokedAt: true,
        lastUsedAt: true,
        status: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    // 3. Fetch absolute latest session per user for lastLogin / lastLogout
    const latestSessions = await this.prisma.userSession.findMany({
      where: { userId: { in: userIds } },
      orderBy: { createdAt: 'desc' },
      distinct: ['userId'],
      select: {
        userId: true,
        createdAt: true,
        revokedAt: true,
        lastUsedAt: true,
        status: true,
      },
    });
    const latestSessionMap = new Map(latestSessions.map((s) => [s.userId, s]));

    // Group sessions in range by user
    const userSessionsMap = new Map<string, typeof sessionsInRange>();
    for (const session of sessionsInRange) {
      const list = userSessionsMap.get(session.userId) || [];
      list.push(session);
      userSessionsMap.set(session.userId, list);
    }

    const items = users.map((user) => {
      const userSessions = userSessionsMap.get(user.id) || [];
      const latest = latestSessionMap.get(user.id);

      let totalDurationSecs = 0;
      for (const s of userSessions) {
        totalDurationSecs += calculateSessionDurationSeconds(s);
      }

      return {
        employeeId: user.id,
        employeeName: user.name,
        employeeCode: user.userCode,
        email: user.email,
        department: user.departments[0]?.department?.name || null,
        designation: user.employeeProfile?.designation || null,
        status: onlineUserIds.has(user.id) ? ('online' as const) : ('offline' as const),
        lastLogin: latest?.createdAt ? latest.createdAt.toISOString() : null,
        lastLogout: latest?.revokedAt ? latest.revokedAt.toISOString() : null,
        totalSessions: userSessions.length,
        totalActiveDurationSeconds: totalDurationSecs,
        totalActiveDurationFormatted: formatDurationHuman(totalDurationSecs),
      };
    });

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      dateRange: {
        from: from.toISOString(),
        to: to.toISOString(),
      },
    };
  }

  /**
   * Retrieves full paginated login/logout session history for a specific employee.
   */
  async getEmployeeSessions(employeeId: string, query: QueryEmployeeSessionsDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: employeeId },
      select: {
        id: true,
        name: true,
        email: true,
        userCode: true,
      },
    });

    if (!user) {
      throw new NotFoundException(`Employee with ID "${employeeId}" not found.`);
    }

    const { from, to } = resolveAdminDateRange(query.from, query.to);
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.UserSessionWhereInput = {
      userId: employeeId,
      createdAt: { gte: from, lte: to },
    };

    const [total, sessions] = await Promise.all([
      this.prisma.userSession.count({ where }),
      this.prisma.userSession.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          createdAt: true,
          revokedAt: true,
          lastUsedAt: true,
          expiresAt: true,
          status: true,
          ipAddress: true,
          userAgent: true,
          deviceName: true,
        },
      }),
    ]);

    const items = sessions.map((s) => {
      const durationSeconds = calculateSessionDurationSeconds(s);
      return {
        sessionId: s.id,
        loginAt: s.createdAt.toISOString(),
        logoutAt: s.revokedAt ? s.revokedAt.toISOString() : null,
        lastUsedAt: s.lastUsedAt ? s.lastUsedAt.toISOString() : null,
        expiresAt: s.expiresAt.toISOString(),
        status: s.status,
        ipAddress: s.ipAddress,
        userAgent: s.userAgent,
        deviceName: s.deviceName,
        durationSeconds,
        durationFormatted: formatDurationHuman(durationSeconds),
      };
    });

    return {
      employee: {
        id: user.id,
        name: user.name,
        email: user.email,
        code: user.userCode,
      },
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      dateRange: {
        from: from.toISOString(),
        to: to.toISOString(),
      },
    };
  }
}
