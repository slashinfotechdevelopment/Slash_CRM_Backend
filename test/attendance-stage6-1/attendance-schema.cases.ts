import type { PrismaService } from '../../src/database/prisma.service';

export function registerAttendanceSchemaCases(getPrisma: () => PrismaService) {
  describe('1. MySQL Schema & Virtual Generated Columns Verification', () => {
    it('should detect all 9 attendance tables in information_schema', async () => {
      const tables: any[] = await getPrisma().$queryRawUnsafe(`
        SELECT TABLE_NAME 
        FROM information_schema.TABLES 
        WHERE TABLE_SCHEMA = DATABASE() 
          AND (TABLE_NAME LIKE 'attendance%' OR TABLE_NAME LIKE 'shift%' OR TABLE_NAME LIKE 'employee_shift%')
        ORDER BY TABLE_NAME;
      `);
      const tableNames = tables.map((t) => t.TABLE_NAME);
      expect(tableNames).toContain('shift_definitions');
      expect(tableNames).toContain('employee_shift_assignments');
      expect(tableNames).toContain('attendance_records');
      expect(tableNames).toContain('attendance_sessions');
      expect(tableNames).toContain('attendance_breaks');
      expect(tableNames).toContain('attendance_correction_requests');
      expect(tableNames).toContain('attendance_evidence_verifications');
      expect(tableNames).toContain('attendance_overtime_requests');
      expect(tableNames).toContain('attendance_wfh_requests');
    });

    it('should confirm active_session_user_id and active_break_user_id are VIRTUAL generated columns in MySQL', async () => {
      const virtualCols: any[] = await getPrisma().$queryRawUnsafe(`
        SELECT TABLE_NAME, COLUMN_NAME, GENERATION_EXPRESSION, EXTRA 
        FROM information_schema.COLUMNS 
        WHERE TABLE_SCHEMA = DATABASE() 
          AND EXTRA LIKE '%VIRTUAL%'
        ORDER BY TABLE_NAME, COLUMN_NAME;
      `);

      const sessionCol = virtualCols.find(
        (c) => c.TABLE_NAME === 'attendance_sessions' && c.COLUMN_NAME === 'active_session_user_id',
      );
      const breakCol = virtualCols.find(
        (c) => c.TABLE_NAME === 'attendance_breaks' && c.COLUMN_NAME === 'active_break_user_id',
      );

      expect(sessionCol).toBeDefined();
      expect(sessionCol.EXTRA).toContain('VIRTUAL');
      expect(sessionCol.GENERATION_EXPRESSION).toContain('ACTIVE');

      expect(breakCol).toBeDefined();
      expect(breakCol.EXTRA).toContain('VIRTUAL');
      expect(breakCol.GENERATION_EXPRESSION).toContain('ended_at');
    });

    it('should confirm active unique indexes exist in MySQL statistics', async () => {
      const uniqueIdxs: any[] = await getPrisma().$queryRawUnsafe(`
        SELECT TABLE_NAME, INDEX_NAME, COLUMN_NAME, NON_UNIQUE 
        FROM information_schema.STATISTICS 
        WHERE TABLE_SCHEMA = DATABASE() 
          AND INDEX_NAME IN ('unique_active_session_per_user', 'unique_active_break_per_user')
        ORDER BY TABLE_NAME, INDEX_NAME;
      `);

      const sessionIdx = uniqueIdxs.find(
        (i) => i.INDEX_NAME === 'unique_active_session_per_user',
      );
      const breakIdx = uniqueIdxs.find(
        (i) => i.INDEX_NAME === 'unique_active_break_per_user',
      );

      expect(sessionIdx).toBeDefined();
      expect(sessionIdx.NON_UNIQUE).toBe(0); // 0 means UNIQUE index

      expect(breakIdx).toBeDefined();
      expect(breakIdx.NON_UNIQUE).toBe(0); // 0 means UNIQUE index
    });
  });
}
