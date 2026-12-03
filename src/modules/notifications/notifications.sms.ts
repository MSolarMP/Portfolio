import "server-only";

/**
 * SMS behind a small interface, so the provider can be swapped by env var
 * (`SMS_PROVIDER`) without touching the code that sends alerts.
 */
export type SmsResult = {
  /** The provider's id for this send, if it gives one (SMSPortal: the batch's eventId). */
  providerId: string | null;
};

export interface SmsProvider {
  readonly name: string;
  /** `reference` comes back on delivery reports, to match them to our Notification row. */
  send(to: string, body: string, reference: string): Promise<SmsResult>;
}

/** "+27 82 123-4567" / "082 123 4567" → "27821234567" (SA numbers; others keep their digits). */
export function toMsisdn(phone: string) {
  const digits = phone.replace(/[^\d]/g, "");
  return digits.startsWith("0") && digits.length === 10 ? `27${digits.slice(1)}` : digits;
}

/** One line, at most one SMS part (160 GSM characters). */
export function smsText(text: string) {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > 160 ? `${flat.slice(0, 159)}…` : flat;
}

const SMSPORTAL_URL = "https://rest.smsportal.com/v3/BulkMessages";

/**
 * SMSPortal REST API: one POST with Basic auth (client id : API secret).
 * `customerId` carries our Notification id; delivery reports echo it back.
 * `SMSPORTAL_TEST_MODE=true` validates the request without sending anything.
 */
export class SmsPortalProvider implements SmsProvider {
  readonly name = "smsportal";

  constructor(
    private readonly clientId: string,
    private readonly secret: string,
    private readonly testMode = false,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async send(to: string, body: string, reference: string): Promise<SmsResult> {
    const auth = Buffer.from(`${this.clientId}:${this.secret}`).toString("base64");
    const res = await this.fetcher(SMSPORTAL_URL, {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [{ destination: toMsisdn(to), content: smsText(body), customerId: reference }],
        ...(this.testMode && { sendOptions: { testMode: true } }),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await res.json().catch(() => null)) as SmsPortalResponse | null;
    if (!res.ok) {
      const reason = json?.errors?.map((e) => e.errorMessage).join("; ") || res.statusText;
      throw new Error(`SMSPortal ${res.status}: ${reason}`);
    }
    // The docs show both a nested `sendResponse` and the fields at the top level.
    const result = json?.sendResponse ?? json;
    const faults = result?.errorReport?.faults ?? [];
    if (faults.length > 0) {
      throw new Error(`SMSPortal refused the message: ${JSON.stringify(faults)}`);
    }
    return { providerId: result?.eventId != null ? String(result.eventId) : null };
  }
}

type SmsPortalResponse = {
  eventId?: number | string;
  errorReport?: { faults?: unknown[] };
  sendResponse?: { eventId?: number | string; errorReport?: { faults?: unknown[] } };
  errors?: { errorMessage?: string; errorCode?: string }[];
};

/** The configured provider, or null when SMS isn't set up (alerts are then skipped). */
export function smsProviderFromEnv(
  env: Record<string, string | undefined> = process.env,
): SmsProvider | null {
  const name = env.SMS_PROVIDER ?? "smsportal";
  if (name === "smsportal" && env.SMSPORTAL_CLIENT_ID && env.SMSPORTAL_API_SECRET) {
    return new SmsPortalProvider(
      env.SMSPORTAL_CLIENT_ID,
      env.SMSPORTAL_API_SECRET,
      env.SMSPORTAL_TEST_MODE === "true",
    );
  }
  return null;
}

/**
 * SMSPortal delivery-report status → ours. DELIVRD is delivered; SUBMITD/STAGED are still
 * on their way; everything else (UNDELIV, EXPIRED, BLIST, CANCELLED, NOROUTE …) failed.
 */
export function smsPortalStatus(status: string): "SENT" | "DELIVERED" | "FAILED" {
  const s = status.trim().toUpperCase();
  if (s === "DELIVRD") return "DELIVERED";
  if (s === "SUBMITD" || s === "STAGED") return "SENT";
  return "FAILED";
}
