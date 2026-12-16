-- DropForeignKey
ALTER TABLE `users` DROP FOREIGN KEY `users_user_type_id_fkey`;

-- AlterTable
ALTER TABLE `users` ADD COLUMN `authentication_retired_at` DATETIME(3) NULL,
    MODIFY `user_type_id` VARCHAR(30) NULL;

-- AlterTable
ALTER TABLE `user_code_sequences` ADD COLUMN `retired_at` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `legacy_client_profile_archives` (
    `id` VARCHAR(30) NOT NULL,
    `user_id` VARCHAR(30) NOT NULL,
    `company_name` VARCHAR(180) NULL,
    `website` VARCHAR(191) NULL,
    `tax_number` VARCHAR(40) NULL,
    `address_line_1` VARCHAR(255) NULL,
    `address_line_2` VARCHAR(255) NULL,
    `city` VARCHAR(100) NULL,
    `state` VARCHAR(100) NULL,
    `postal_code` VARCHAR(20) NULL,
    `country` VARCHAR(100) NULL,
    `logo_media_id` VARCHAR(30) NULL,
    `created_at` DATETIME(3) NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,
    `archived_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `legacy_client_profile_archives_user_id_key`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_user_type_id_fkey` FOREIGN KEY (`user_type_id`) REFERENCES `user_types`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `legacy_client_profile_archives` ADD CONSTRAINT `legacy_client_profile_archives_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE users ADD CONSTRAINT users_retired_authentication_check CHECK (
  (user_type_id IS NOT NULL AND authentication_retired_at IS NULL) OR
  (user_type_id IS NULL AND authentication_retired_at IS NOT NULL AND status='INACTIVE' AND deleted_at IS NOT NULL)
);
