import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
export const connection = postgres(process.env.DATABASE_URL || `postgres://forgecut:forgecut@localhost:${process.env.POSTGRES_PORT || 5433}/forgecut`, { max:10 });
export const db = drizzle(connection);

