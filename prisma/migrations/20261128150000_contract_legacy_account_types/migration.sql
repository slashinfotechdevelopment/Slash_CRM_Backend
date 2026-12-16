-- Require reviewed retirement and field-for-field retention before irreversible contraction.
CREATE TEMPORARY TABLE phase9c_contract_guard (ok INT NOT NULL CHECK (ok = 1));

INSERT INTO phase9c_contract_guard (ok)
SELECT IF(
  NOT EXISTS (SELECT 1 FROM users u JOIN user_types t ON t.id=u.user_type_id WHERE t.code IN ('CLIENT','ADMIN'))
  AND NOT EXISTS (SELECT 1 FROM clients WHERE client_profile_id IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM client_profiles p LEFT JOIN legacy_client_profile_archives a ON a.id=p.id
    WHERE a.id IS NULL OR NOT ((BINARY a.id <=> BINARY p.id) AND (BINARY a.user_id <=> BINARY p.user_id) AND (BINARY a.company_name <=> BINARY p.company_name) AND (BINARY a.website <=> BINARY p.website) AND (BINARY a.tax_number <=> BINARY p.tax_number) AND (BINARY a.address_line_1 <=> BINARY p.address_line_1) AND (BINARY a.address_line_2 <=> BINARY p.address_line_2) AND (BINARY a.city <=> BINARY p.city) AND (BINARY a.state <=> BINARY p.state) AND (BINARY a.postal_code <=> BINARY p.postal_code) AND (BINARY a.country <=> BINARY p.country) AND (BINARY a.logo_media_id <=> BINARY p.logo_media_id) AND (BINARY a.created_at <=> BINARY p.created_at) AND (BINARY a.updated_at <=> BINARY p.updated_at)))
  AND (SELECT COUNT(*) FROM client_profiles)=(SELECT COUNT(*) FROM legacy_client_profile_archives)
  AND NOT EXISTS (SELECT 1 FROM user_code_sequences WHERE user_type_code IN ('CLIENT','ADMIN') AND retired_at IS NULL)
  AND NOT EXISTS (SELECT 1 FROM role_permissions r JOIN permissions p ON p.id=r.permission_id WHERE p.code='clients.manage_login')
  AND NOT EXISTS (SELECT 1 FROM user_permissions u JOIN permissions p ON p.id=u.permission_id WHERE p.code='clients.manage_login'),
  1, 0
);

DELETE FROM permissions WHERE code='clients.manage_login';
DELETE FROM user_types WHERE code IN ('CLIENT','ADMIN');
DROP TEMPORARY TABLE phase9c_contract_guard;

-- DropForeignKey
ALTER TABLE `client_profiles` DROP FOREIGN KEY `client_profiles_user_id_fkey`;

-- DropForeignKey
ALTER TABLE `client_profiles` DROP FOREIGN KEY `client_profiles_logo_media_id_fkey`;

-- DropForeignKey
ALTER TABLE `clients` DROP FOREIGN KEY `clients_client_profile_id_fkey`;

-- DropIndex
DROP INDEX `clients_client_profile_id_key` ON `clients`;

-- AlterTable
ALTER TABLE `clients` DROP COLUMN `client_profile_id`;

-- DropTable
DROP TABLE `client_profiles`;
