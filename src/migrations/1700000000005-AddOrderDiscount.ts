import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOrderDiscount1700000000005 implements MigrationInterface {
  name = 'AddOrderDiscount1700000000005';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`orders\` ADD \`discountCode\` varchar(50) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`orders\` ADD \`discountAmount\` decimal(12,2) NOT NULL DEFAULT 0`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`orders\` DROP COLUMN \`discountAmount\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`orders\` DROP COLUMN \`discountCode\``,
    );
  }
}
