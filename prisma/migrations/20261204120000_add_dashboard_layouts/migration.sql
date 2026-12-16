CREATE TABLE dashboard_layouts (
  target_type ENUM('SYSTEM', 'ROLE', 'DEPARTMENT', 'EMPLOYEE') NOT NULL,
  target_id VARCHAR(30) NOT NULL,
  priority INT NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT FALSE,
  section VARCHAR(30) NULL,
  widgets JSON NOT NULL,
  revision INT NOT NULL DEFAULT 1,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (target_type, target_id),
  CONSTRAINT dashboard_layout_target CHECK ((target_type = 'SYSTEM' AND target_id = '') OR (target_type <> 'SYSTEM' AND target_id <> '')),
  CONSTRAINT dashboard_layout_priority CHECK (priority BETWEEN -1000 AND 1000)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE dashboard_preferences (
  user_id VARCHAR(30) NOT NULL,
  section VARCHAR(30) NULL,
  widgets JSON NOT NULL,
  revision INT NOT NULL DEFAULT 1,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (user_id),
  CONSTRAINT dashboard_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO permissions (id, code, name, module, action, description, status, created_at, updated_at)
VALUES
  ('phase16_dashboard_manage', 'insights.manage', 'Manage dashboard layouts', 'insights', 'manage', 'Configure installation-wide dashboard layouts.', 'ACTIVE', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
  ('phase16_reports_view', 'insights.reports', 'View centralized reports', 'insights', 'reports', 'Open reports subject to source record permissions.', 'ACTIVE', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
  ('phase16_reports_export', 'insights.export', 'Export centralized reports', 'insights', 'export', 'Export authorized report rows.', 'ACTIVE', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3));
