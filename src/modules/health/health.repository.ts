import "server-only";
import { db } from "@/db";

/** The cheapest real query: proves the database is up and counts as activity. */
export async function ping() {
  await db.siteSetting.count();
}
