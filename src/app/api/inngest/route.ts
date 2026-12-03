import { serve } from "inngest/next";
import { inngest } from "@/lib/inngest";
import { functions } from "@/modules/notifications";

/**
 * Inngest calls this endpoint to run the background jobs. In production every request is
 * checked against INNGEST_SIGNING_KEY by the SDK, so only Inngest can trigger a run.
 */
export const { GET, POST, PUT } = serve({ client: inngest, functions });
