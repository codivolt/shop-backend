import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Security hardening columns:
 * - users: login lockout counters (brute-force protection).
 * - refresh_tokens: soft revocation so a replayed token can be detected and
 *   the whole token family invalidated.
 * - sms_send_counters: per-phone daily SMS budget that survives code rows
 *   being deleted on successful verification.
 */
export class AddSecurityHardening1700000000009 implements MigrationInterface {
  name = 'AddSecurityHardening1700000000009';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await this.hasColumn(queryRunner, 'users', 'failedLoginAttempts'))) {
      await queryRunner.query(
        'ALTER TABLE `users` ADD COLUMN `failedLoginAttempts` int NOT NULL DEFAULT 0',
      );
    }
    if (!(await this.hasColumn(queryRunner, 'users', 'lockedUntil'))) {
      await queryRunner.query(
        'ALTER TABLE `users` ADD COLUMN `lockedUntil` datetime NULL',
      );
    }
    if (!(await this.hasColumn(queryRunner, 'refresh_tokens', 'revokedAt'))) {
      await queryRunner.query(
        'ALTER TABLE `refresh_tokens` ADD COLUMN `revokedAt` timestamp NULL',
      );
    }
    if (!(await queryRunner.hasTable('sms_send_counters'))) {
      await queryRunner.query(`
        CREATE TABLE \`sms_send_counters\` (
          \`phone\` varchar(20) NOT NULL,
          \`count\` int NOT NULL DEFAULT 0,
          \`windowStartedAt\` timestamp NOT NULL,
          PRIMARY KEY (\`phone\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('sms_send_counters')) {
      await queryRunner.query('DROP TABLE `sms_send_counters`');
    }
    if (await this.hasColumn(queryRunner, 'refresh_tokens', 'revokedAt')) {
      await queryRunner.query(
        'ALTER TABLE `refresh_tokens` DROP COLUMN `revokedAt`',
      );
    }
    if (await this.hasColumn(queryRunner, 'users', 'lockedUntil')) {
      await queryRunner.query('ALTER TABLE `users` DROP COLUMN `lockedUntil`');
    }
    if (await this.hasColumn(queryRunner, 'users', 'failedLoginAttempts')) {
      await queryRunner.query(
        'ALTER TABLE `users` DROP COLUMN `failedLoginAttempts`',
      );
    }
  }

  private async hasColumn(
    queryRunner: QueryRunner,
    table: string,
    column: string,
  ): Promise<boolean> {
    const rows: unknown[] = await queryRunner.query(
      `SELECT 1 FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [table, column],
    );
    return rows.length > 0;
  }
}
