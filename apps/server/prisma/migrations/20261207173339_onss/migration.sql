-- AlterTable
ALTER TABLE `Organisation` ADD COLUMN `onssClientId` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `Pointage` ADD COLUMN `alerteRetardLe` DATETIME(3) NULL,
    ADD COLUMN `onssEnv` VARCHAR(191) NULL,
    ADD COLUMN `onssEnvoyeLe` DATETIME(3) NULL,
    ADD COLUMN `prochainEssai` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `RemarqueOnss` (
    `code` VARCHAR(191) NOT NULL,
    `labels` JSON NOT NULL,
    `majLe` DATETIME(3) NOT NULL,

    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Pointage_statut_prochainControleOnss_idx` ON `Pointage`(`statut`, `prochainControleOnss`);
