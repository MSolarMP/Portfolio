import "server-only";
import { z } from "zod";
import { events, inngest } from "@/lib/inngest";
import { adminEmails } from "@/modules/auth";
import { messageForAlert } from "@/modules/messages";
import * as service from "./notifications.service";

/**
 * Background jobs (Inngest) for a new raven: one email and one SMS to the Keeper.
 * Two functions so each has its own retries and limits: email runs straight away;
 * SMS is throttled so a burst of messages becomes a trickle of texts.
 * Each `step.run` is saved by Inngest, so a retry resumes after the last finished step
 * (the Notification row is created once, then the send is retried).
 */

const ravenEvent = z.object({ messageId: z.string().min(1).max(100) });

export const ravenEmailAlert = inngest.createFunction(
  {
    id: "raven-email-alert",
    triggers: [{ event: events.ravenReceived }],
    retries: 4,
    concurrency: 5,
  },
  async ({ event, step, attempt, maxAttempts }) => {
    const { messageId } = ravenEvent.parse(event.data);
    const [keeper] = adminEmails;
    if (!keeper) return { skipped: "no keeper email" };

    const raven = await step.run("load-raven", () => messageForAlert(messageId));
    if (!raven) return { skipped: "message deleted" };

    const notificationId = await step.run("log-email", () => service.logRavenEmail(raven, keeper));
    await step.run("send-email", () =>
      service.sendRavenEmail(notificationId, raven, keeper, { attempt, maxAttempts }),
    );
    return { notificationId };
  },
);

export const ravenSmsAlert = inngest.createFunction(
  {
    id: "raven-sms-alert",
    triggers: [{ event: events.ravenReceived }],
    retries: 3,
    // At most one text every 6 minutes on average (10 an hour); extra runs wait their turn.
    throttle: { limit: 10, period: "1h" },
  },
  async ({ event, step, attempt, maxAttempts }) => {
    const { messageId } = ravenEvent.parse(event.data);
    const raven = await step.run("load-raven", () => messageForAlert(messageId));
    if (!raven) return { skipped: "message deleted" };

    const notificationId = await step.run("log-sms", () => service.logRavenSms(raven));
    if (!notificationId) return { skipped: "sms not configured" };

    await step.run("send-sms", () =>
      service.sendRavenSms(notificationId, raven, { attempt, maxAttempts }),
    );
    return { notificationId };
  },
);

/** Every function this app serves at /api/inngest. */
export const functions = [ravenEmailAlert, ravenSmsAlert];
