-- Dev/test only: database used by the automated tests.
CREATE DATABASE IF NOT EXISTS pointage_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
GRANT ALL PRIVILEGES ON pointage_test.* TO 'pointage'@'%';
-- Prisma migrate dev needs a shadow database.
GRANT ALL PRIVILEGES ON `prisma_migrate_shadow_db_%`.* TO 'pointage'@'%';
GRANT CREATE, DROP ON *.* TO 'pointage'@'%';
FLUSH PRIVILEGES;
