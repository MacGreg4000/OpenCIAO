-- CreateTable
CREATE TABLE `Organisation` (
    `id` VARCHAR(191) NOT NULL,
    `nom` VARCHAR(191) NOT NULL,
    `numeroBce` VARCHAR(191) NOT NULL,
    `parametres` JSON NOT NULL,
    `onssEnv` VARCHAR(191) NOT NULL DEFAULT 'SIMULATION',
    `certificatRef` VARCHAR(191) NULL,
    `certificatExpireLe` DATETIME(3) NULL,
    `actif` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `UtilisateurAdmin` (
    `id` VARCHAR(191) NOT NULL,
    `organisationId` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `nom` VARCHAR(191) NULL,
    `motDePasseHash` VARCHAR(191) NOT NULL,
    `totpSecretChiffre` VARCHAR(255) NULL,
    `totpActif` BOOLEAN NOT NULL DEFAULT false,
    `totpDernierPas` INTEGER NULL,
    `role` VARCHAR(191) NOT NULL,
    `actif` BOOLEAN NOT NULL DEFAULT true,
    `derniereConnexion` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `UtilisateurAdmin_email_key`(`email`),
    INDEX `UtilisateurAdmin_organisationId_idx`(`organisationId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Session` (
    `id` VARCHAR(191) NOT NULL,
    `utilisateurId` VARCHAR(191) NOT NULL,
    `jetonHash` VARCHAR(191) NOT NULL,
    `totpValide` BOOLEAN NOT NULL DEFAULT false,
    `expireLe` DATETIME(3) NOT NULL,
    `derniereActivite` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `ip` VARCHAR(191) NULL,
    `userAgent` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `Session_jetonHash_key`(`jetonHash`),
    INDEX `Session_utilisateurId_idx`(`utilisateurId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Employeur` (
    `id` VARCHAR(191) NOT NULL,
    `organisationId` VARCHAR(191) NOT NULL,
    `raisonSociale` VARCHAR(191) NOT NULL,
    `type` VARCHAR(191) NOT NULL,
    `numeroBce` VARCHAR(191) NULL,
    `numeroTvaEtranger` VARCHAR(191) NULL,
    `pays` VARCHAR(191) NULL,
    `emailContact` VARCHAR(191) NULL,
    `langue` VARCHAR(191) NOT NULL DEFAULT 'fr',
    `actif` BOOLEAN NOT NULL DEFAULT true,
    `sourceExterne` VARCHAR(191) NULL,
    `idExterne` VARCHAR(191) NULL,
    `majExterneLe` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Employeur_organisationId_idx`(`organisationId`),
    UNIQUE INDEX `Employeur_organisationId_sourceExterne_idExterne_key`(`organisationId`, `sourceExterne`, `idExterne`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Intervenant` (
    `id` VARCHAR(191) NOT NULL,
    `organisationId` VARCHAR(191) NOT NULL,
    `employeurId` VARCHAR(191) NOT NULL,
    `nom` VARCHAR(191) NOT NULL,
    `prenom` VARCHAR(191) NOT NULL,
    `nissChiffre` VARCHAR(255) NOT NULL,
    `nissHash` VARCHAR(191) NOT NULL,
    `qualite` VARCHAR(191) NOT NULL,
    `limosaReference` VARCHAR(191) NULL,
    `limosaDebut` DATETIME(3) NULL,
    `limosaFin` DATETIME(3) NULL,
    `telephone` VARCHAR(191) NULL,
    `email` VARCHAR(191) NULL,
    `langue` VARCHAR(191) NOT NULL DEFAULT 'fr',
    `actif` BOOLEAN NOT NULL DEFAULT true,
    `sourceExterne` VARCHAR(191) NULL,
    `idExterne` VARCHAR(191) NULL,
    `majExterneLe` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Intervenant_employeurId_idx`(`employeurId`),
    UNIQUE INDEX `Intervenant_organisationId_nissHash_key`(`organisationId`, `nissHash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Chantier` (
    `id` VARCHAR(191) NOT NULL,
    `organisationId` VARCHAR(191) NOT NULL,
    `nom` VARCHAR(191) NOT NULL,
    `client` VARCHAR(191) NULL,
    `adresse` VARCHAR(191) NULL,
    `statut` VARCHAR(191) NOT NULL,
    `montantHtva` DECIMAL(14, 2) NULL,
    `ciaoActif` BOOLEAN NOT NULL DEFAULT false,
    `envoiOnss` BOOLEAN NOT NULL DEFAULT true,
    `referenceCatena` VARCHAR(13) NULL,
    `numeroDeclaration` VARCHAR(191) NULL,
    `geoLatitude` DOUBLE NULL,
    `geoLongitude` DOUBLE NULL,
    `geoRayonMetres` INTEGER NOT NULL DEFAULT 150,
    `ciaoDebut` DATETIME(3) NULL,
    `ciaoFin` DATETIME(3) NULL,
    `actif` BOOLEAN NOT NULL DEFAULT true,
    `sourceExterne` VARCHAR(191) NULL,
    `idExterne` VARCHAR(191) NULL,
    `majExterneLe` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Chantier_organisationId_statut_idx`(`organisationId`, `statut`),
    UNIQUE INDEX `Chantier_organisationId_sourceExterne_idExterne_key`(`organisationId`, `sourceExterne`, `idExterne`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Autorisation` (
    `id` VARCHAR(191) NOT NULL,
    `chantierId` VARCHAR(191) NOT NULL,
    `intervenantId` VARCHAR(191) NULL,
    `employeurId` VARCHAR(191) NULL,
    `origine` VARCHAR(191) NOT NULL,
    `debut` DATETIME(3) NULL,
    `fin` DATETIME(3) NULL,
    `sourceExterne` VARCHAR(191) NULL,
    `idExterne` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Autorisation_chantierId_idx`(`chantierId`),
    INDEX `Autorisation_intervenantId_idx`(`intervenantId`),
    INDEX `Autorisation_employeurId_idx`(`employeurId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Appareil` (
    `id` VARCHAR(191) NOT NULL,
    `intervenantId` VARCHAR(191) NOT NULL,
    `plateforme` VARCHAR(191) NOT NULL,
    `modele` VARCHAR(191) NULL,
    `versionApp` VARCHAR(191) NULL,
    `jetonHash` VARCHAR(191) NOT NULL,
    `pushToken` VARCHAR(300) NULL,
    `revoque` BOOLEAN NOT NULL DEFAULT false,
    `dernierContact` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `Appareil_jetonHash_key`(`jetonHash`),
    INDEX `Appareil_intervenantId_idx`(`intervenantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CodeActivation` (
    `id` VARCHAR(191) NOT NULL,
    `intervenantId` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `expireLe` DATETIME(3) NOT NULL,
    `utiliseLe` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CodeActivation_code_key`(`code`),
    INDEX `CodeActivation_intervenantId_idx`(`intervenantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Pointage` (
    `id` VARCHAR(191) NOT NULL,
    `organisationId` VARCHAR(191) NOT NULL,
    `idLocal` VARCHAR(191) NOT NULL,
    `intervenantId` VARCHAR(191) NOT NULL,
    `chantierId` VARCHAR(191) NOT NULL,
    `appareilId` VARCHAR(191) NOT NULL,
    `type` VARCHAR(191) NOT NULL,
    `horodatage` DATETIME(3) NOT NULL,
    `horodatageTelephone` DATETIME(3) NOT NULL,
    `recuServeurLe` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `latitude` DOUBLE NOT NULL,
    `longitude` DOUBLE NOT NULL,
    `precisionMetres` DOUBLE NOT NULL,
    `distanceCentreMetres` DOUBLE NOT NULL,
    `source` VARCHAR(191) NOT NULL,
    `statut` VARCHAR(191) NOT NULL,
    `motifStatut` VARCHAR(191) NULL,
    `onssId` VARCHAR(191) NULL,
    `onssValidite` VARCHAR(191) NULL,
    `onssRemarques` JSON NULL,
    `onssErreurs` JSON NULL,
    `tentatives` INTEGER NOT NULL DEFAULT 0,
    `prochainControleOnss` DATETIME(3) NULL,
    `synchroOpenbtpLe` DATETIME(3) NULL,

    UNIQUE INDEX `Pointage_idLocal_key`(`idLocal`),
    INDEX `Pointage_intervenantId_horodatage_idx`(`intervenantId`, `horodatage`),
    INDEX `Pointage_chantierId_horodatage_idx`(`chantierId`, `horodatage`),
    INDEX `Pointage_organisationId_statut_idx`(`organisationId`, `statut`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Journal` (
    `id` VARCHAR(191) NOT NULL,
    `organisationId` VARCHAR(191) NOT NULL,
    `acteur` VARCHAR(191) NOT NULL,
    `action` VARCHAR(191) NOT NULL,
    `cible` VARCHAR(191) NULL,
    `alerte` BOOLEAN NOT NULL DEFAULT false,
    `details` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Journal_organisationId_createdAt_idx`(`organisationId`, `createdAt`),
    INDEX `Journal_organisationId_alerte_idx`(`organisationId`, `alerte`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Connecteur` (
    `id` VARCHAR(191) NOT NULL,
    `organisationId` VARCHAR(191) NOT NULL,
    `type` VARCHAR(191) NOT NULL,
    `urlBase` VARCHAR(191) NOT NULL,
    `cleApiChiffree` VARCHAR(500) NOT NULL,
    `secretWebhookChiffre` VARCHAR(500) NOT NULL,
    `actif` BOOLEAN NOT NULL DEFAULT true,
    `derniereSynchroComplete` DATETIME(3) NULL,
    `curseurs` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Connecteur_organisationId_type_key`(`organisationId`, `type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SynchroEvenement` (
    `id` VARCHAR(191) NOT NULL,
    `connecteurId` VARCHAR(191) NOT NULL,
    `evenementId` VARCHAR(191) NOT NULL,
    `sens` VARCHAR(191) NOT NULL,
    `entite` VARCHAR(191) NOT NULL,
    `idEntite` VARCHAR(191) NOT NULL,
    `operation` VARCHAR(191) NOT NULL,
    `payload` JSON NOT NULL,
    `statut` VARCHAR(191) NOT NULL,
    `tentatives` INTEGER NOT NULL DEFAULT 0,
    `prochainEssai` DATETIME(3) NULL,
    `erreur` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `traiteLe` DATETIME(3) NULL,

    UNIQUE INDEX `SynchroEvenement_evenementId_key`(`evenementId`),
    INDEX `SynchroEvenement_connecteurId_sens_statut_idx`(`connecteurId`, `sens`, `statut`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `UtilisateurAdmin` ADD CONSTRAINT `UtilisateurAdmin_organisationId_fkey` FOREIGN KEY (`organisationId`) REFERENCES `Organisation`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Session` ADD CONSTRAINT `Session_utilisateurId_fkey` FOREIGN KEY (`utilisateurId`) REFERENCES `UtilisateurAdmin`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Employeur` ADD CONSTRAINT `Employeur_organisationId_fkey` FOREIGN KEY (`organisationId`) REFERENCES `Organisation`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Intervenant` ADD CONSTRAINT `Intervenant_organisationId_fkey` FOREIGN KEY (`organisationId`) REFERENCES `Organisation`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Intervenant` ADD CONSTRAINT `Intervenant_employeurId_fkey` FOREIGN KEY (`employeurId`) REFERENCES `Employeur`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Chantier` ADD CONSTRAINT `Chantier_organisationId_fkey` FOREIGN KEY (`organisationId`) REFERENCES `Organisation`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Autorisation` ADD CONSTRAINT `Autorisation_chantierId_fkey` FOREIGN KEY (`chantierId`) REFERENCES `Chantier`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Autorisation` ADD CONSTRAINT `Autorisation_intervenantId_fkey` FOREIGN KEY (`intervenantId`) REFERENCES `Intervenant`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Autorisation` ADD CONSTRAINT `Autorisation_employeurId_fkey` FOREIGN KEY (`employeurId`) REFERENCES `Employeur`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Appareil` ADD CONSTRAINT `Appareil_intervenantId_fkey` FOREIGN KEY (`intervenantId`) REFERENCES `Intervenant`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CodeActivation` ADD CONSTRAINT `CodeActivation_intervenantId_fkey` FOREIGN KEY (`intervenantId`) REFERENCES `Intervenant`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Pointage` ADD CONSTRAINT `Pointage_organisationId_fkey` FOREIGN KEY (`organisationId`) REFERENCES `Organisation`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Pointage` ADD CONSTRAINT `Pointage_intervenantId_fkey` FOREIGN KEY (`intervenantId`) REFERENCES `Intervenant`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Pointage` ADD CONSTRAINT `Pointage_chantierId_fkey` FOREIGN KEY (`chantierId`) REFERENCES `Chantier`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Pointage` ADD CONSTRAINT `Pointage_appareilId_fkey` FOREIGN KEY (`appareilId`) REFERENCES `Appareil`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Journal` ADD CONSTRAINT `Journal_organisationId_fkey` FOREIGN KEY (`organisationId`) REFERENCES `Organisation`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Connecteur` ADD CONSTRAINT `Connecteur_organisationId_fkey` FOREIGN KEY (`organisationId`) REFERENCES `Organisation`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SynchroEvenement` ADD CONSTRAINT `SynchroEvenement_connecteurId_fkey` FOREIGN KEY (`connecteurId`) REFERENCES `Connecteur`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
