import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifySmsPortal, verifySvix } from "./webhook-signatures";

describe("verifySvix (Resend)", () => {
  // The test vector published on Svix's "verifying payloads manually" page.
  const secret = "whsec_plJ3nmyCDGBKInavdOK15jsl";
  const body = '{"event_type":"ping","data":{"success":true}}';
  const headers = (signature: string, timestamp = "1731705121") =>
    new Headers({
      "svix-id": "msg_loFOjxBNrRLzqYUf",
      "svix-timestamp": timestamp,
      "svix-signature": signature,
    });
  const at = 1731705121 * 1000;
  const good = "v1,rAvfW3dJ/X/qxhsaXPOyyCGmRKsaKWcsNccKXlIktD0=";

  it("accepts Svix's own test vector", () => {
    expect(verifySvix(secret, headers(good), body, at)).toBe(true);
  });

  it("accepts it among several signatures (key rotation)", () => {
    expect(verifySvix(secret, headers(`v1,bm9vcGU= ${good}`), body, at)).toBe(true);
  });

  it("refuses a changed body, a wrong secret, or a missing header", () => {
    expect(verifySvix(secret, headers(good), body + " ", at)).toBe(false);
    expect(verifySvix("whsec_c29tZXRoaW5nZWxzZQ==", headers(good), body, at)).toBe(false);
    expect(verifySvix(undefined, headers(good), body, at)).toBe(false);
    expect(verifySvix(secret, new Headers(), body, at)).toBe(false);
  });

  it("refuses an old (replayed) request", () => {
    expect(verifySvix(secret, headers(good), body, at + 6 * 60 * 1000)).toBe(false);
  });
});

describe("verifySmsPortal", () => {
  const secret = Buffer.from("smsportal-test-secret").toString("base64");
  const url = "https://mattcreates.co.za/api/webhooks/smsportal";
  const body = '{"customerId":"n1","status":"DELIVRD"}';
  const now = 1_800_000_000_000;
  const ts = String(now / 1000);
  const sign = (canonical: string) =>
    createHmac("sha256", Buffer.from(secret, "base64"))
      .update(canonical)
      .digest("hex")
      .toUpperCase();
  const request = (signature: string, timestamp = ts) => ({
    method: "POST",
    url,
    headers: new Headers({
      "SmsWebhookEngine-Signature": signature,
      "SmsWebhookEngine-Timestamp": timestamp,
    }),
  });

  it("accepts a correctly signed delivery report", () => {
    const sig = `v1,hmac_sha256=${sign(`v1:${ts}|POST|${url}|${body}`)}`;
    expect(verifySmsPortal(secret, request(sig), body, now)).toBe(true);
  });

  it("refuses tampering, a stale timestamp or no secret", () => {
    const sig = `v1,hmac_sha256=${sign(`v1:${ts}|POST|${url}|${body}`)}`;
    expect(verifySmsPortal(secret, request(sig), body.replace("DELIVRD", "UNDELIV"), now)).toBe(
      false,
    );
    expect(verifySmsPortal(secret, request(sig), body, now + 10 * 60 * 1000)).toBe(false);
    expect(verifySmsPortal(undefined, request(sig), body, now)).toBe(false);
    expect(verifySmsPortal(secret, request("v1,hmac_sha256=zz"), body, now)).toBe(false);
  });
});
