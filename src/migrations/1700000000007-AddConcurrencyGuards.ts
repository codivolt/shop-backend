import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds the database-level guards the concurrency audit relies on:
 * unique keys that turn races into conflicts, per-user discount usage
 * tracking, order idempotency keys and the receipt-expiry lookup index.
 *
 * Every step is guarded because the schema may already contain some of these
 * objects: `synchronize` creates them from the entities in development, and
 * `AddRefreshTokenPrefix` already owns the `tokenPrefix` index.
 */
export class AddConcurrencyGuards1700000000007 implements MigrationInterface {
  name = 'AddConcurrencyGuards1700000000007';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // --- Orders: idempotency key + receipt expiry index -------------------
    if (!(await this.hasColumn(queryRunner, 'orders', 'clientRequestId'))) {
      await queryRunner.query(
        'ALTER TABLE `orders` ADD COLUMN `clientRequestId` varchar(64) NULL',
      );
    }
    if (
      !(await this.hasIndex(
        queryRunner,
        'orders',
        'UQ_orders_user_client_request',
      ))
    ) {
      await queryRunner.query(
        'ALTER TABLE `orders` ADD UNIQUE KEY `UQ_orders_user_client_request` (`userId`, `clientRequestId`)',
      );
    }
    if (
      !(await this.hasIndex(
        queryRunner,
        'orders',
        'IDX_orders_payment_deadline',
      ))
    ) {
      await queryRunner.query(
        'ALTER TABLE `orders` ADD INDEX `IDX_orders_payment_deadline` (`paymentStatus`, `receiptDeadline`, `status`)',
      );
    }

    // --- Discount usages (per-user limit enforcement) ---------------------
    if (!(await queryRunner.hasTable('discount_usages'))) {
      await queryRunner.query(`
        CREATE TABLE \`discount_usages\` (
          \`id\` varchar(36) NOT NULL,
          \`discountId\` char(36) NOT NULL,
          \`userId\` char(36) NOT NULL,
          \`orderId\` char(36) NOT NULL,
          \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`UQ_discount_usages_orderId\` (\`orderId\`),
          KEY \`IDX_discount_usages_discount_user\` (\`discountId\`, \`userId\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    }

    // --- Cart: dedupe existing rows, then enforce one row per user/product -
    if (
      !(await this.hasIndex(
        queryRunner,
        'cart_items',
        'UQ_cart_items_user_product',
      ))
    ) {
      await queryRunner.query(`
        CREATE TEMPORARY TABLE \`tmp_cart_dupes\` AS
        SELECT \`userId\`, \`productId\`, MIN(\`id\`) AS keepId, SUM(\`quantity\`) AS totalQuantity
        FROM \`cart_items\`
        GROUP BY \`userId\`, \`productId\`
      `);
      await queryRunner.query(`
        UPDATE \`cart_items\` c
        JOIN \`tmp_cart_dupes\` t ON c.id = t.keepId
        SET c.quantity = t.totalQuantity
      `);
      await queryRunner.query(`
        DELETE c FROM \`cart_items\` c
        JOIN \`tmp_cart_dupes\` t ON c.userId = t.userId AND c.productId = t.productId
        WHERE c.id <> t.keepId
      `);
      await queryRunner.query('DROP TEMPORARY TABLE `tmp_cart_dupes`');
      await queryRunner.query(
        'ALTER TABLE `cart_items` ADD UNIQUE KEY `UQ_cart_items_user_product` (`userId`, `productId`)',
      );
    }

    // --- Verification codes: dedupe, then one active code per phone -------
    if (
      !(await this.hasIndex(
        queryRunner,
        'verification_codes',
        'UQ_verification_codes_phone',
      ))
    ) {
      await queryRunner.query(`
        CREATE TEMPORARY TABLE \`tmp_verification_dupes\` AS
        SELECT v.\`id\` AS id
        FROM \`verification_codes\` v
        JOIN (
          SELECT \`phone\`, MAX(\`createdAt\`) AS maxCreatedAt, MAX(\`id\`) AS maxId
          FROM \`verification_codes\`
          GROUP BY \`phone\`
          HAVING COUNT(*) > 1
        ) g ON v.phone = g.phone
        WHERE v.\`createdAt\` < g.maxCreatedAt
           OR (v.\`createdAt\` = g.maxCreatedAt AND v.\`id\` < g.maxId)
      `);
      await queryRunner.query(`
        DELETE v FROM \`verification_codes\` v
        JOIN \`tmp_verification_dupes\` t ON v.id = t.id
      `);
      await queryRunner.query('DROP TEMPORARY TABLE `tmp_verification_dupes`');
      await queryRunner.query(
        'ALTER TABLE `verification_codes` ADD UNIQUE KEY `UQ_verification_codes_phone` (`phone`)',
      );
    }

    // --- Product attributes: dedupe, then one value per product/attribute --
    if (
      !(await this.hasIndex(
        queryRunner,
        'product_attribute_values',
        'UQ_product_attribute_values_product_attribute',
      ))
    ) {
      await queryRunner.query(`
        CREATE TEMPORARY TABLE \`tmp_pav_dupes\` AS
        SELECT \`productId\`, \`attributeId\`, MAX(\`id\`) AS keepId
        FROM \`product_attribute_values\`
        GROUP BY \`productId\`, \`attributeId\`
        HAVING COUNT(*) > 1
      `);
      await queryRunner.query(`
        DELETE p FROM \`product_attribute_values\` p
        JOIN \`tmp_pav_dupes\` t
          ON p.productId = t.productId AND p.attributeId = t.attributeId
        WHERE p.id <> t.keepId
      `);
      await queryRunner.query('DROP TEMPORARY TABLE `tmp_pav_dupes`');
      await queryRunner.query(
        'ALTER TABLE `product_attribute_values` ADD UNIQUE KEY `UQ_product_attribute_values_product_attribute` (`productId`, `attributeId`)',
      );
    }

    // --- Refresh tokens: prefix lookups (refresh rotation) ----------------
    // `AddRefreshTokenPrefix` normally owns this index; create it only when a
    // baselined database skipped that step.
    if (
      !(await this.hasIndex(
        queryRunner,
        'refresh_tokens',
        'IDX_refresh_tokens_tokenPrefix',
      ))
    ) {
      await queryRunner.query(
        'ALTER TABLE `refresh_tokens` ADD INDEX `IDX_refresh_tokens_tokenPrefix` (`tokenPrefix`)',
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (
      await this.hasIndex(
        queryRunner,
        'refresh_tokens',
        'IDX_refresh_tokens_tokenPrefix',
      )
    ) {
      await queryRunner.query(
        'ALTER TABLE `refresh_tokens` DROP INDEX `IDX_refresh_tokens_tokenPrefix`',
      );
    }
    if (
      await this.hasIndex(
        queryRunner,
        'product_attribute_values',
        'UQ_product_attribute_values_product_attribute',
      )
    ) {
      await queryRunner.query(
        'ALTER TABLE `product_attribute_values` DROP INDEX `UQ_product_attribute_values_product_attribute`',
      );
    }
    if (
      await this.hasIndex(
        queryRunner,
        'verification_codes',
        'UQ_verification_codes_phone',
      )
    ) {
      await queryRunner.query(
        'ALTER TABLE `verification_codes` DROP INDEX `UQ_verification_codes_phone`',
      );
    }
    if (
      await this.hasIndex(
        queryRunner,
        'cart_items',
        'UQ_cart_items_user_product',
      )
    ) {
      await queryRunner.query(
        'ALTER TABLE `cart_items` DROP INDEX `UQ_cart_items_user_product`',
      );
    }
    if (await queryRunner.hasTable('discount_usages')) {
      await queryRunner.query('DROP TABLE `discount_usages`');
    }
    if (
      await this.hasIndex(queryRunner, 'orders', 'IDX_orders_payment_deadline')
    ) {
      await queryRunner.query(
        'ALTER TABLE `orders` DROP INDEX `IDX_orders_payment_deadline`',
      );
    }
    if (
      await this.hasIndex(
        queryRunner,
        'orders',
        'UQ_orders_user_client_request',
      )
    ) {
      await queryRunner.query(
        'ALTER TABLE `orders` DROP INDEX `UQ_orders_user_client_request`',
      );
    }
    if (await this.hasColumn(queryRunner, 'orders', 'clientRequestId')) {
      await queryRunner.query(
        'ALTER TABLE `orders` DROP COLUMN `clientRequestId`',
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
