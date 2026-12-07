import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Indexes for the hot read paths that were doing full table scans:
 * - orders: list/dashboard filters (status, paymentStatus), sorting by
 *   createdAt, courier lookup by orderCode, and the receipt-expiry scheduler.
 * - products: storefront listing filters (category/brand/active/featured)
 *   sorted by createdAt.
 * - articles: published listing sorted by publishedAt.
 * - notifications: inbox listing and unread counter.
 * - users/discounts: admin listing sorted by createdAt.
 * - receipt_histories: per-order history lookups and receipt ownership checks.
 */
export class AddQueryPathIndexes1700000000011 implements MigrationInterface {
  name = 'AddQueryPathIndexes1700000000011';

  private readonly indexes: Array<{
    table: string;
    index: string;
    columns: string;
  }> = [
    { table: 'orders', index: 'IDX_orders_createdAt', columns: '`createdAt`' },
    {
      table: 'orders',
      index: 'IDX_orders_status_createdAt',
      columns: '`status`, `createdAt`',
    },
    {
      table: 'orders',
      index: 'IDX_orders_payment_createdAt',
      columns: '`paymentStatus`, `createdAt`',
    },
    {
      table: 'orders',
      index: 'IDX_orders_user_createdAt',
      columns: '`userId`, `createdAt`',
    },
    {
      table: 'orders',
      index: 'IDX_orders_orderCode',
      columns: '`orderCode`',
    },
    {
      table: 'products',
      index: 'IDX_products_active_createdAt',
      columns: '`isActive`, `createdAt`',
    },
    {
      table: 'products',
      index: 'IDX_products_category_createdAt',
      columns: '`categoryId`, `createdAt`',
    },
    {
      table: 'products',
      index: 'IDX_products_brand_createdAt',
      columns: '`brandId`, `createdAt`',
    },
    {
      table: 'products',
      index: 'IDX_products_featured_active_createdAt',
      columns: '`isFeatured`, `isActive`, `createdAt`',
    },
    {
      table: 'articles',
      index: 'IDX_articles_status_publishedAt',
      columns: '`status`, `publishedAt`',
    },
    {
      table: 'notifications',
      index: 'IDX_notifications_createdAt',
      columns: '`createdAt`',
    },
    {
      table: 'notifications',
      index: 'IDX_notifications_read',
      columns: '`read`',
    },
    {
      table: 'users',
      index: 'IDX_users_createdAt',
      columns: '`createdAt`',
    },
    {
      table: 'discount_codes',
      index: 'IDX_discount_codes_createdAt',
      columns: '`createdAt`',
    },
    {
      table: 'receipt_histories',
      index: 'IDX_receipt_histories_order_createdAt',
      columns: '`orderId`, `createdAt`',
    },
  ];

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const { table, index, columns } of this.indexes) {
      if (!(await queryRunner.hasTable(table))) continue;
      if (await this.hasIndex(queryRunner, table, index)) continue;
      await queryRunner.query(
        `ALTER TABLE \`${table}\` ADD INDEX \`${index}\` (${columns})`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const { table, index } of [...this.indexes].reverse()) {
      if (!(await queryRunner.hasTable(table))) continue;
      if (!(await this.hasIndex(queryRunner, table, index))) continue;
      await queryRunner.query(
        `ALTER TABLE \`${table}\` DROP INDEX \`${index}\``,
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
