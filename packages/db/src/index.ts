import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export * from "./schema";

let cachedDb: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function getDb() {
  if (cachedDb) return cachedDb;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured.");
  }
  const client = postgres(connectionString, {
    prepare: false, // Required for Neon / Supabase transaction poolers on Vercel
    max: 1,
  });
  cachedDb = drizzle(client, { schema });
  return cachedDb;
}
