-- AlterTable
ALTER TABLE `Journal` ADD COLUMN `commentaireTraitement` VARCHAR(500) NULL,
    ADD COLUMN `traiteLe` DATETIME(3) NULL,
    ADD COLUMN `traitePar` VARCHAR(191) NULL;
