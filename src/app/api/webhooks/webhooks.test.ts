import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const notifications = vi.hoisted(() => ({
  applyResendEvent: vi.fn(async () => 1),
  applySmsPortalReport: vi.fn(async () => 1),
}));
vi.mock("@/modules/notifications", () => notifications);

import { POST as resend } from "./resend/route";
import { POST as smsportal } from "./smsportal/route";

const RESEND_SECRET = `whsec_${Buffer.from("resend-test-key").toString("base64")}`;
const SMS_SECRET = Buffer.from("sms-test-key").toString("base64");
const SMS_URL = "https://mattcreates.co.za/api/webhooks/smsportal";

function resendRequest(body: string, sign = true) {
  const id = "msg_1";
  const ts = String(Math.floor(Date.now() / 1000));
  const key = Buffer.from(RESEND_SECRET.slice(6), "base64");
  const sig = createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest("base64");
  return new Request("https://mattcreates.co.za/api/webhooks/resend", {
    method: "POST",
    headers: {
      "svix-id": id,
      "svix-timestamp": ts,
      "svix-signature": sign ? `v1,${sig}` : "v1,bm9wZQ==",
    },
    body,
  });
}

function smsRequest(body: string, sign = true) {
  const ts = String(Math.floor(Date.now() / 1000));
  const hex = createHmac("sha256", Buffer.from(SMS_SECRET, "base64"))
    .update(`v1:${ts}|POST|${SMS_URL}|${body}`)
    .digest("hex")
    .toUpperCase();
  return new Request(SMS_URL, {
    method: "POST",
    headers: {
      "SmsWebhookEngine-Signature": `v1,hmac_sha256=${sign ? hex : "00"}`,
      "SmsWebhookEngine-Timestamp": ts,
    },
    body,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("RESEND_WEBHOOK_SECRET", RESEND_SECRET);
  vi.stubEnv("SMSPORTAL_WEBHOOK_SECRET", SMS_SECRET);
});

describe("POST /api/webhooks/resend", () => {
  const body = JSON.stringify({ type: "email.delivered", data: { email_id: "re_1", to: ["x"] } });

  it("applies a signed event", async () => {
    expect((await resend(resendRequest(body))).status).toBe(200);
    expect(notifications.applyResendEvent).toHaveBeenCalledWith("email.delivered", "re_1");
  });

  it("refuses an unsigned or forged event without touching the log", async () => {
    expect((await resend(resendRequest(body, false))).status).toBe(401);
    vi.stubEnv("RESEND_WEBHOOK_SECRET", "");
    expect((await resend(resendRequest(body))).status).toBe(401);
    expect(notifications.applyResendEvent).not.toHaveBeenCalled();
  });

  it("answers 200 to a signed but unexpected body, so Resend stops retrying", async () => {
    expect((await resend(resendRequest("not json"))).status).toBe(200);
    expect(notifications.applyResendEvent).not.toHaveBeenCalled();
  });
});

describe("POST /api/webhooks/smsportal", () => {
  it("applies signed reports, single or batched, camelCase or PascalCase", async () => {
    const single = JSON.stringify({ customerId: "n1", status: "DELIVRD" });
    expect((await smsportal(smsRequest(single))).status).toBe(200);
    const batch = JSON.stringify([{ CustomerId: "n2", Status: "UNDELIV" }, { status: "x" }]);
    expect((await smsportal(smsRequest(batch))).status).toBe(200);
    expect(notifications.applySmsPortalReport.mock.calls).toEqual([
      ["n1", "DELIVRD"],
      ["n2", "UNDELIV"],
    ]);
  });

  it("answers 200 to a forged or unsigned report but applies nothing", async () => {
    // 2xx always (SMSPortal's rule, and its Control Panel's save-time test needs it),
    // yet only verified reports may touch the delivery log.
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const body = JSON.stringify({ customerId: "n1", status: "DELIVRD" });
    const forged = await smsportal(smsRequest(body, false));
    expect(forged.status).toBe(200);
    expect(await forged.json()).toEqual({ ok: true, applied: 0 });

    vi.stubEnv("SMSPORTAL_WEBHOOK_SECRET", "");
    expect((await smsportal(smsRequest(body))).status).toBe(200);
    expect(notifications.applySmsPortalReport).not.toHaveBeenCalled();
  });
});
