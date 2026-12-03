import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";
import { env } from "../env";

declare global {
  var __mjaPool: Pool | undefined;
}

export const pool =
  global.__mjaPool ??
  new Pool({
    connectionString: env.databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
  });

if (!env.isProduction) {
  global.__mjaPool = pool;
}

export const db = drizzle(pool, { schema });
export type DB = typeof db;
export { schema };
