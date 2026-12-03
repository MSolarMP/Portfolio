import "server-only";
import * as repo from "./health.repository";

/**
 * Touches the database once. Supabase's free plan pauses a project after a week with no
 * activity; the daily Vercel Cron job calls this so the site never wakes up to a paused DB.
 */
export async function keepDatabaseAwake() {
  const started = Date.now();
  await repo.ping();
  return { ms: Date.now() - started };
}
