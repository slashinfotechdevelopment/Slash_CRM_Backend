-- Some databases already have both columns from the Task scheduling rollout.
-- Keep existing column values and add only missing nullable columns.
SET @task_start_missing = NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tasks' AND COLUMN_NAME = 'start_time'
);
SET @task_end_missing = NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tasks' AND COLUMN_NAME = 'end_time'
);

SET @task_time_ddl = CASE
    WHEN @task_start_missing AND @task_end_missing THEN
        'ALTER TABLE `tasks` ADD COLUMN `start_time` VARCHAR(20) NULL AFTER `start_date`, ADD COLUMN `end_time` VARCHAR(20) NULL AFTER `due_date`'
    WHEN @task_start_missing THEN
        'ALTER TABLE `tasks` ADD COLUMN `start_time` VARCHAR(20) NULL AFTER `start_date`'
    WHEN @task_end_missing THEN
        'ALTER TABLE `tasks` ADD COLUMN `end_time` VARCHAR(20) NULL AFTER `due_date`'
    ELSE 'SELECT 1'
END;

PREPARE task_time_statement FROM @task_time_ddl;
EXECUTE task_time_statement;
DEALLOCATE PREPARE task_time_statement;
