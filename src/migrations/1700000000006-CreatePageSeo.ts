import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePageSeo1700000000006 implements MigrationInterface {
  name = 'CreatePageSeo1700000000006';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE \`page_seo\` (
        \`id\` varchar(36) NOT NULL,
        \`pageKey\` varchar(100) NOT NULL,
        \`title\` varchar(200) NULL,
        \`description\` varchar(320) NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`IDX_page_seo_page_key\` (\`pageKey\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE \`page_seo\``);
  }
}
