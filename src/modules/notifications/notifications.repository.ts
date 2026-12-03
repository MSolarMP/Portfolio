import "server-only";
import { db } from "@/db";

/** Delivery log (`Notification` rows): one per email/SMS alert attempt. Prisma queries only. */

type Status = "QUEUED" | "SENT" | "DELIVERED" | "FAILED";

export function create(data: {
  channel: "EMAIL" | "SMS";
  template: string;
  to: string;
  provider: string;
  messageId: string | null;
}) {
  return db.notification.create({ data, select: { id: true } });
}

/** The provider accepted it. */
export async function markSent(id: string, providerId: string | null) {
  await db.notification.update({
    where: { id },
    data: { status: "SENT", providerId, error: null, attempts: { increment: 1 } },
  });
}

/** One attempt failed; `final` when there will be no retry. */
export async function markAttemptFailed(id: string, error: string, final: boolean) {
  await db.notification.update({
    where: { id },
    data: {
      error: error.slice(0, 500),
      attempts: { increment: 1 },
      ...(final && { status: "FAILED" }),
    },
  });
}

/** Marks a notification that was never attempted (e.g. SMS daily cap reached). */
export async function markSkipped(id: string, reason: string) {
  await db.notification.update({ where: { id }, data: { status: "FAILED", error: reason } });
}

/**
 * Applies a provider's delivery report. A DELIVERED row is never moved back (reports can
 * arrive out of order). Returns how many rows matched.
 */
export async function applyReport(
  where: { id: string } | { provider: string; providerId: string },
  status: Status,
  error: string | null,
) {
  const { count } = await db.notification.updateMany({
    where: { ...where, status: { not: "DELIVERED" } },
    data: { status, ...(error !== null && { error: error.slice(0, 500) }) },
  });
  return count;
}

export function findRecent(take: number) {
  return db.notification.findMany({
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      channel: true,
      template: true,
      to: true,
      provider: true,
      status: true,
      attempts: true,
      error: true,
      createdAt: true,
      updatedAt: true,
      message: { select: { id: true, name: true } },
    },
  });
}
