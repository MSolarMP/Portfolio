import "server-only";
import { Inngest } from "inngest";

/**
 * The Inngest client (background jobs with retries and throttling). Locally, run the
 * dev server (`npx inngest-cli@latest dev`) and set INNGEST_DEV=1; in production the
 * INNGEST_EVENT_KEY / INNGEST_SIGNING_KEY from the Vercel integration are used.
 */
export const inngest = new Inngest({ id: "mattcreates" });

/** Events this app sends. Names are past tense: something happened. */
export const events = {
  /** A contact message was saved. Triggers the Keeper's email and SMS alerts. */
  ravenReceived: "message/received",
} as const;
