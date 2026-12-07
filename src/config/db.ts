import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

// Di Vercel setiap instance fungsi punya pool sendiri. Postgres Aiven di plan
// ini hanya punya 20 koneksi (dipakai juga oleh worker internal), jadi pool
// serverless dibatasi 1 koneksi dan koneksi idle ditutup cepat.
const isServerless = Boolean(process.env.VERCEL);

const queryClient = postgres(process.env.DATABASE_URL!, {
  max: isServerless ? 1 : 10,
  idle_timeout: isServerless ? 20 : undefined,
  connect_timeout: 10,
  max_lifetime: 60 * 5,
});

export const db = drizzle(queryClient);

export default db;
