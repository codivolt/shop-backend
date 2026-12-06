import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * `addresses` is queried and updated by `userId` (default-address handling),
 * but had no index on that column. InnoDB then scanned and locked the whole
 * table for `... WHERE userId = ?`, serializing address writes across all
 * users. This index scopes those locks to a single user.
 */
export class AddAddressesUserIdIndex1700000000008 implements MigrationInterface {
  name = 'AddAddressesUserIdIndex1700000000008';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (
      !(await this.hasIndex(queryRunner, 'addresses', 'IDX_addresses_userId'))
    ) {
      await queryRunner.query(
        'ALTER TABLE `addresses` ADD INDEX `IDX_addresses_userId` (`userId`)',
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await this.hasIndex(queryRunner, 'addresses', 'IDX_addresses_userId')) {
      await queryRunner.query(
        'ALTER TABLE `addresses` DROP INDEX `IDX_addresses_userId`',
      );
    }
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
