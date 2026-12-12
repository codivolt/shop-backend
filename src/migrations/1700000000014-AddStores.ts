import { MigrationInterface, QueryRunner } from 'typeorm';

const DEFAULT_STORE_ID = '11111111-1111-4111-8111-111111111111';

export class AddStores1700000000014 implements MigrationInterface {
  name = 'AddStores1700000000014';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE IF NOT EXISTS \`stores\` (
        \`id\` char(36) NOT NULL,
        \`name\` varchar(150) NOT NULL,
        \`code\` varchar(50) NULL,
        \`phone\` varchar(30) NULL,
        \`address\` varchar(300) NULL,
        \`isActive\` tinyint(1) NOT NULL DEFAULT 1,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`UQ_stores_name\` (\`name\`),
        UNIQUE KEY \`UQ_stores_code\` (\`code\`),
        KEY \`IDX_stores_isActive\` (\`isActive\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    );

    await queryRunner.query(
      `INSERT INTO \`stores\` (\`id\`, \`name\`, \`code\`, \`isActive\`)
       SELECT '${DEFAULT_STORE_ID}', 'مغازه یک', 'STORE-1', 1
       WHERE NOT EXISTS (SELECT 1 FROM \`stores\` WHERE \`id\` = '${DEFAULT_STORE_ID}')`,
    );

    await queryRunner.query(
      `ALTER TABLE \`users\` ADD COLUMN \`storeId\` char(36) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`products\` ADD COLUMN \`storeId\` char(36) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`orders\` ADD COLUMN \`storeId\` char(36) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`warehouses\` ADD COLUMN \`storeId\` char(36) NULL`,
    );

    await queryRunner.query(
      `UPDATE \`users\` SET \`storeId\` = '${DEFAULT_STORE_ID}' WHERE \`role\` <> 'super_admin'`,
    );
    await queryRunner.query(
      `UPDATE \`users\` SET \`storeId\` = NULL WHERE \`role\` = 'super_admin'`,
    );
    await queryRunner.query(
      `UPDATE \`products\` SET \`storeId\` = '${DEFAULT_STORE_ID}'`,
    );
    await queryRunner.query(
      `UPDATE \`orders\` SET \`storeId\` = '${DEFAULT_STORE_ID}'`,
    );
    await queryRunner.query(
      `UPDATE \`warehouses\` SET \`storeId\` = '${DEFAULT_STORE_ID}'`,
    );

    await queryRunner.query(
      `ALTER TABLE \`products\` MODIFY COLUMN \`storeId\` char(36) NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`orders\` MODIFY COLUMN \`storeId\` char(36) NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`warehouses\` MODIFY COLUMN \`storeId\` char(36) NOT NULL`,
    );

    await queryRunner.query(
      `CREATE INDEX \`IDX_users_storeId\` ON \`users\` (\`storeId\`)`,
    );
    await queryRunner.query(
      `CREATE INDEX \`IDX_products_store_createdAt\` ON \`products\` (\`storeId\`, \`createdAt\`)`,
    );
    await queryRunner.query(
      `CREATE INDEX \`IDX_orders_store_createdAt\` ON \`orders\` (\`storeId\`, \`createdAt\`)`,
    );
    await queryRunner.query(
      `CREATE INDEX \`IDX_warehouses_storeId\` ON \`warehouses\` (\`storeId\`)`,
    );

    await queryRunner.query(
      `ALTER TABLE \`users\`
        ADD CONSTRAINT \`FK_users_store\` FOREIGN KEY (\`storeId\`) REFERENCES \`stores\`(\`id\`) ON DELETE SET NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`products\`
        ADD CONSTRAINT \`FK_products_store\` FOREIGN KEY (\`storeId\`) REFERENCES \`stores\`(\`id\`) ON DELETE RESTRICT`,
    );
    await queryRunner.query(
      `ALTER TABLE \`orders\`
        ADD CONSTRAINT \`FK_orders_store\` FOREIGN KEY (\`storeId\`) REFERENCES \`stores\`(\`id\`) ON DELETE RESTRICT`,
    );
    await queryRunner.query(
      `ALTER TABLE \`warehouses\`
        ADD CONSTRAINT \`FK_warehouses_store\` FOREIGN KEY (\`storeId\`) REFERENCES \`stores\`(\`id\`) ON DELETE RESTRICT`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`warehouses\` DROP FOREIGN KEY \`FK_warehouses_store\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`orders\` DROP FOREIGN KEY \`FK_orders_store\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`products\` DROP FOREIGN KEY \`FK_products_store\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`users\` DROP FOREIGN KEY \`FK_users_store\``,
    );

    await queryRunner.query(
      `DROP INDEX \`IDX_warehouses_storeId\` ON \`warehouses\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_orders_store_createdAt\` ON \`orders\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_products_store_createdAt\` ON \`products\``,
    );
    await queryRunner.query(`DROP INDEX \`IDX_users_storeId\` ON \`users\``);

    await queryRunner.query(
      `ALTER TABLE \`warehouses\` DROP COLUMN \`storeId\``,
    );
    await queryRunner.query(`ALTER TABLE \`orders\` DROP COLUMN \`storeId\``);
    await queryRunner.query(
      `ALTER TABLE \`products\` DROP COLUMN \`storeId\``,
    );
    await queryRunner.query(`ALTER TABLE \`users\` DROP COLUMN \`storeId\``);
    await queryRunner.query(`DROP TABLE \`stores\``);
  }
}
