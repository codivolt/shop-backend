import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateWarehouses1700000000012 implements MigrationInterface {
  name = 'CreateWarehouses1700000000012';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE \`warehouses\` (
        \`id\` varchar(36) NOT NULL,
        \`name\` varchar(150) NOT NULL,
        \`address\` varchar(300) NULL,
        \`description\` text NULL,
        \`isActive\` tinyint NOT NULL DEFAULT 1,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`IDX_warehouses_name\` (\`name\`),
        INDEX \`IDX_warehouses_isActive\` (\`isActive\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
    );

    await queryRunner.query(
      `CREATE TABLE \`warehouse_products\` (
        \`id\` varchar(36) NOT NULL,
        \`warehouseId\` varchar(36) NOT NULL,
        \`productId\` varchar(36) NOT NULL,
        \`quantity\` int NOT NULL DEFAULT 0,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`IDX_warehouse_products_warehouse_product\` (\`warehouseId\`, \`productId\`),
        INDEX \`IDX_warehouse_products_warehouseId\` (\`warehouseId\`),
        INDEX \`IDX_warehouse_products_productId\` (\`productId\`),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_warehouse_products_warehouse\` FOREIGN KEY (\`warehouseId\`) REFERENCES \`warehouses\`(\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT \`FK_warehouse_products_product\` FOREIGN KEY (\`productId\`) REFERENCES \`products\`(\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE \`warehouse_products\``);
    await queryRunner.query(`DROP TABLE \`warehouses\``);
  }
}
