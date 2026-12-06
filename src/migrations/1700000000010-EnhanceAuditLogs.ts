import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Audit entries used to store only the raw HTTP request, and only for
 * successful calls. This adds what the admin panel needs to answer
 * "who did what": a normalized action/resource/resourceId, sanitized request
 * details, the real response status and the failure message.
 */
export class EnhanceAuditLogs1700000000010 implements MigrationInterface {
  name = 'EnhanceAuditLogs1700000000010';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('audit_logs'))) {
      await queryRunner.query(`
        CREATE TABLE \`audit_logs\` (
          \`id\` char(36) NOT NULL,
          \`userId\` char(36) NULL,
          \`userName\` varchar(200) NULL,
          \`userPhone\` varchar(30) NULL,
          \`userRole\` varchar(50) NULL,
          \`method\` varchar(10) NOT NULL,
          \`path\` varchar(500) NOT NULL,
          \`action\` varchar(50) NULL,
          \`resource\` varchar(100) NULL,
          \`resourceId\` varchar(64) NULL,
          \`details\` json NULL,
          \`statusCode\` int NULL,
          \`errorMessage\` varchar(500) NULL,
          \`ip\` varchar(64) NULL,
          \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
          PRIMARY KEY (\`id\`),
          INDEX \`IDX_audit_logs_createdAt\` (\`createdAt\`),
          INDEX \`IDX_audit_logs_action_createdAt\` (\`action\`, \`createdAt\`),
          INDEX \`IDX_audit_logs_resource_createdAt\` (\`resource\`, \`createdAt\`),
          INDEX \`IDX_audit_logs_userId_createdAt\` (\`userId\`, \`createdAt\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      return;
    }

    if (!(await this.hasColumn(queryRunner, 'audit_logs', 'action'))) {
      await queryRunner.query(
        'ALTER TABLE `audit_logs` ADD COLUMN `action` varchar(50) NULL',
      );
    }
    if (!(await this.hasColumn(queryRunner, 'audit_logs', 'resource'))) {
      await queryRunner.query(
        'ALTER TABLE `audit_logs` ADD COLUMN `resource` varchar(100) NULL',
      );
    }
    if (!(await this.hasColumn(queryRunner, 'audit_logs', 'resourceId'))) {
      await queryRunner.query(
        'ALTER TABLE `audit_logs` ADD COLUMN `resourceId` varchar(64) NULL',
      );
    }
    if (!(await this.hasColumn(queryRunner, 'audit_logs', 'details'))) {
      await queryRunner.query(
        'ALTER TABLE `audit_logs` ADD COLUMN `details` json NULL',
      );
    }
    if (!(await this.hasColumn(queryRunner, 'audit_logs', 'errorMessage'))) {
      await queryRunner.query(
        'ALTER TABLE `audit_logs` ADD COLUMN `errorMessage` varchar(500) NULL',
      );
    }

    if (
      !(await this.hasIndex(
        queryRunner,
        'audit_logs',
        'IDX_audit_logs_action_createdAt',
      ))
    ) {
      await queryRunner.query(
        'ALTER TABLE `audit_logs` ADD INDEX `IDX_audit_logs_action_createdAt` (`action`, `createdAt`)',
      );
    }
    if (
      !(await this.hasIndex(
        queryRunner,
        'audit_logs',
        'IDX_audit_logs_resource_createdAt',
      ))
    ) {
      await queryRunner.query(
        'ALTER TABLE `audit_logs` ADD INDEX `IDX_audit_logs_resource_createdAt` (`resource`, `createdAt`)',
      );
    }
    if (
      !(await this.hasIndex(
        queryRunner,
        'audit_logs',
        'IDX_audit_logs_userId_createdAt',
      ))
    ) {
      await queryRunner.query(
        'ALTER TABLE `audit_logs` ADD INDEX `IDX_audit_logs_userId_createdAt` (`userId`, `createdAt`)',
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('audit_logs'))) return;
    for (const index of [
      'IDX_audit_logs_userId_createdAt',
      'IDX_audit_logs_resource_createdAt',
      'IDX_audit_logs_action_createdAt',
    ]) {
      if (await this.hasIndex(queryRunner, 'audit_logs', index)) {
        await queryRunner.query(
          `ALTER TABLE \`audit_logs\` DROP INDEX \`${index}\``,
        );
      }
    }
    for (const column of [
      'errorMessage',
      'details',
      'resourceId',
      'resource',
      'action',
    ]) {
      if (await this.hasColumn(queryRunner, 'audit_logs', column)) {
        await queryRunner.query(
          `ALTER TABLE \`audit_logs\` DROP COLUMN \`${column}\``,
        );
      }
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

  private async hasIndex(
    queryRunner: QueryRunner,
    table: string,
    index: string,
  ): Promise<boolean> {
    const rows: unknown[] = await queryRunner.query(
      `SELECT 1 FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
      [table, index],
    );
    return rows.length > 0;
  }
}
