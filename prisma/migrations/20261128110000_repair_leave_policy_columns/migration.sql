-- Existing allocations are authoritative. Validate every existing definition before adding any columns.
WITH expected AS (
    SELECT 'accrual_frequency' AS name, 'enum(''ANNUAL'',''MONTHLY'',''QUARTERLY'')' AS type,
           'NO' AS nullable, 'ANNUAL' AS default_value
    UNION ALL SELECT 'carry_forward_expiry_months', 'int', 'YES', NULL
    UNION ALL SELECT 'max_days_per_month', 'decimal(4,2)', 'YES', NULL
    UNION ALL SELECT 'monthly_allocation', 'decimal(4,2)', 'YES', NULL
)
SELECT COUNT(*) INTO @phase88_unexpected
FROM expected
JOIN information_schema.COLUMNS AS actual
    ON actual.TABLE_SCHEMA = DATABASE()
    AND actual.TABLE_NAME = 'leave_policy_versions'
    AND actual.COLUMN_NAME = expected.name
WHERE CAST(actual.COLUMN_TYPE AS BINARY) <> CAST(expected.type AS BINARY)
   OR actual.IS_NULLABLE <> expected.nullable
   OR NOT (CAST(actual.COLUMN_DEFAULT AS BINARY) <=> CAST(expected.default_value AS BINARY))
   OR actual.EXTRA <> '';

SET @phase88_allocations = (
    SELECT GROUP_CONCAT(expected.ddl ORDER BY expected.ordinal SEPARATOR ', ')
    FROM (
        SELECT 1 AS ordinal, 'accrual_frequency' AS name,
               'ADD COLUMN `accrual_frequency` ENUM(''ANNUAL'', ''MONTHLY'', ''QUARTERLY'') NOT NULL DEFAULT ''ANNUAL''' AS ddl
        UNION ALL SELECT 2, 'carry_forward_expiry_months', 'ADD COLUMN `carry_forward_expiry_months` INTEGER NULL'
        UNION ALL SELECT 3, 'max_days_per_month', 'ADD COLUMN `max_days_per_month` DECIMAL(4, 2) NULL'
        UNION ALL SELECT 4, 'monthly_allocation', 'ADD COLUMN `monthly_allocation` DECIMAL(4, 2) NULL'
    ) AS expected
    LEFT JOIN information_schema.COLUMNS AS actual
        ON actual.TABLE_SCHEMA = DATABASE()
        AND actual.TABLE_NAME = 'leave_policy_versions'
        AND actual.COLUMN_NAME = expected.name
    WHERE actual.COLUMN_NAME IS NULL
);
SET @phase88_sql = CASE
    -- Deliberately fail PREPARE with a recognizable diagnostic when a definition disagrees.
    WHEN @phase88_unexpected > 0 THEN 'PHASE88_INCOMPATIBLE_LEAVE_POLICY_COLUMN_DEFINITION'
    WHEN @phase88_allocations IS NULL THEN 'DO 0'
    ELSE CONCAT('ALTER TABLE `leave_policy_versions` ', @phase88_allocations)
END;
PREPARE phase88_repair FROM @phase88_sql;
EXECUTE phase88_repair;
DEALLOCATE PREPARE phase88_repair;
