import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/admin/content-skeleton";
import { PageHeader } from "@/components/admin/page-header";
import { formatDateTime } from "@/lib/format";
import { listDeliveryLog } from "@/modules/notifications";

export const metadata: Metadata = { title: "Delivery log" };

const STATUS = {
  QUEUED: { label: "Queued", className: "bg-aged text-ink-faded border-rule" },
  SENT: { label: "Sent", className: "bg-lake-bg text-lake border-lake/40" },
  DELIVERED: { label: "Delivered", className: "bg-moss-bg text-moss-text border-moss/40" },
  FAILED: { label: "Failed", className: "bg-oxblood-bg text-oxblood border-oxblood/40" },
} as const;

export default function DeliveryLogAdmin() {
  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <PageHeader
        eyebrow="Inbox"
        title="Delivery log"
        description="Every email and SMS alert about a new raven: queued when the job starts, sent when the provider accepts it, delivered or failed when the provider reports back."
      />
      <Suspense fallback={<ContentSkeleton label="Loading the delivery log…" />}>
        <Log />
      </Suspense>
    </div>
  );
}

async function Log() {
  const rows = await listDeliveryLog();
  if (rows.length === 0) {
    return (
      <p className="bg-vellum border-rule text-ink-faded rounded border px-5 py-4">
        Nothing sent yet. Alerts appear here when a raven arrives.
      </p>
    );
  }

  return (
    <div className="border-rule overflow-x-auto rounded border">
      <table className="bg-vellum w-full border-collapse text-left font-sans">
        <caption className="sr-only">Email and SMS alerts, newest first</caption>
        <thead className="bg-aged/60 border-rule border-b">
          <tr>
            {["When", "Channel", "To", "Status", "Raven", "Details"].map((h) => (
              <th key={h} scope="col" className="label-caps px-3 py-2">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((n) => {
            const status = STATUS[n.status];
            return (
              <tr key={n.id} className="border-rule-faint border-b align-top last:border-b-0">
                <td className="px-3 py-2.5 text-sm whitespace-nowrap">
                  {formatDateTime(n.createdAt)}
                </td>
                <td className="px-3 py-2.5 text-sm">
                  {n.channel === "EMAIL" ? "Email" : "SMS"}
                  <span className="text-ink-faded block text-xs">{n.provider}</span>
                </td>
                <td className="px-3 py-2.5 font-mono text-xs break-all">{n.to}</td>
                <td className="px-3 py-2.5">
                  <span
                    className={`inline-flex rounded border px-2 py-0.5 text-xs font-bold ${status.className}`}
                  >
                    {status.label}
                  </span>
                  {n.attempts > 1 && (
                    <span className="text-ink-faded block text-xs">{n.attempts} attempts</span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-sm">
                  {n.message ? (
                    <Link href={`/admin/messages/${n.message.id}`} className="underline">
                      {n.message.name}
                    </Link>
                  ) : (
                    <span className="text-ink-faded">Deleted</span>
                  )}
                </td>
                <td className="text-ink-faded px-3 py-2.5 text-sm">
                  {n.error ?? (n.status === "DELIVERED" ? "" : "—")}
                  {n.updatedAt.getTime() !== n.createdAt.getTime() && (
                    <span className="block text-xs">updated {formatDateTime(n.updatedAt)}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
