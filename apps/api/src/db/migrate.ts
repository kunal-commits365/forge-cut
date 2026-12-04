import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { fileURLToPath } from 'node:url';
import { db, connection } from './client.js';
try {
  await migrate(db, { migrationsFolder:fileURLToPath(new URL('../../drizzle',import.meta.url)) });
} finally { await connection.end(); }

