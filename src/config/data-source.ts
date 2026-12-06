import * as dotenv from 'dotenv';
import * as path from 'path';
import { DataSource } from 'typeorm';

dotenv.config({ path: ['.env.local', '.env'] });

/**
 * TypeORM CLI data source (used by `pnpm migration:run`), mirroring the
 * runtime configuration in database.config.ts.
 */
export default new DataSource({
  type: 'mysql',
  host: process.env.DB_HOST ?? 'localhost',
  port: Number(process.env.DB_PORT ?? 3306),
  username: process.env.DB_USERNAME ?? 'shop_user',
  password: process.env.DB_PASSWORD ?? 'shop_password',
  database: process.env.DB_DATABASE ?? 'shop_db',
  entities: [path.join(__dirname, '../modules/**/*.entity{.ts,.js}')],
  migrations: [path.join(__dirname, '../migrations/*{.ts,.js}')],
  charset: 'utf8mb4',
  timezone: '+00:00',
});
