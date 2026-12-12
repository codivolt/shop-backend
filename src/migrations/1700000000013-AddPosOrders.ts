import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPosOrders1700000000013 implements MigrationInterface {
  name = 'AddPosOrders1700000000013';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`orders\`
        ADD COLUMN \`channel\` varchar(20) NOT NULL DEFAULT 'online',
        MODIFY COLUMN \`userId\` varchar(36) NULL,
        MODIFY COLUMN \`addressId\` char(36) NULL`,
    );

    await queryRunner.query(
      `CREATE INDEX \`IDX_orders_channel_createdAt\` ON \`orders\` (\`channel\`, \`createdAt\`)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM \`order_items\` WHERE \`orderId\` IN (SELECT \`id\` FROM \`orders\` WHERE \`channel\` = 'pos')`,
    );
    await queryRunner.query(
      `DELETE FROM \`orders\` WHERE \`channel\` = 'pos'`,
    );

    await queryRunner.query(
      `DROP INDEX \`IDX_orders_channel_createdAt\` ON \`orders\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`orders\`
        MODIFY COLUMN \`addressId\` char(36) NOT NULL,
        MODIFY COLUMN \`userId\` varchar(36) NOT NULL,
        DROP COLUMN \`channel\``,
    );
  }
}
