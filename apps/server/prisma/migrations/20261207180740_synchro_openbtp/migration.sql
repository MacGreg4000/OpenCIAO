-- AlterTable
ALTER TABLE `Autorisation` ADD COLUMN `actif` BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE `Connecteur` ADD COLUMN `derniereSynchroReussie` DATETIME(3) NULL,
    MODIFY `curseurs` JSON NOT NULL;

-- AlterTable
ALTER TABLE `Intervenant` MODIFY `nissChiffre` VARCHAR(255) NULL,
    MODIFY `nissHash` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `Journal` MODIFY `details` JSON NULL;

-- AlterTable
ALTER TABLE `Organisation` MODIFY `parametres` JSON NOT NULL;

-- AlterTable
ALTER TABLE `Pointage` MODIFY `onssRemarques` JSON NULL,
    MODIFY `onssErreurs` JSON NULL;

-- AlterTable
ALTER TABLE `RemarqueOnss` MODIFY `labels` JSON NOT NULL;

-- AlterTable
ALTER TABLE `SynchroEvenement` MODIFY `payload` JSON NOT NULL;

-- CreateIndex
CREATE INDEX `Autorisation_sourceExterne_idExterne_idx` ON `Autorisation`(`sourceExterne`, `idExterne`);

-- CreateIndex
CREATE UNIQUE INDEX `Autorisation_chantierId_sourceExterne_idExterne_key` ON `Autorisation`(`chantierId`, `sourceExterne`, `idExterne`);

-- CreateIndex
CREATE UNIQUE INDEX `Intervenant_organisationId_sourceExterne_idExterne_key` ON `Intervenant`(`organisationId`, `sourceExterne`, `idExterne`);

