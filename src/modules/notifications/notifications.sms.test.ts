import { describe, expect, it, vi } from "vitest";
import {
  SmsPortalProvider,
  smsPortalStatus,
  smsProviderFromEnv,
  smsText,
  toMsisdn,
} from "./notifications.sms";

const reply = (status: number, body: unknown) =>
  vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
    async () => new Response(JSON.stringify(body), { status }),
  );

describe("SmsPortalProvider", () => {
  it("posts one message with Basic auth, the number as an MSISDN and our id as customerId", async () => {
    const fetcher = reply(200, { sendResponse: { eventId: 987654, cost: 1 } });
    const sms = new SmsPortalProvider(
      "client",
      "secret",
      false,
      fetcher as unknown as typeof fetch,
    );
    await expect(sms.send("+27 82 123 4567", "Hello  there\n", "n1")).resolves.toEqual({
      providerId: "987654",
    });

    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe("https://rest.smsportal.com/v3/BulkMessages");
    expect(new Headers(init.headers).get("authorization")).toBe(
      `Basic ${Buffer.from("client:secret").toString("base64")}`,
    );
    expect(JSON.parse(init.body as string)).toEqual({
      messages: [{ destination: "27821234567", content: "Hello there", customerId: "n1" }],
    });
  });

  it("reads the eventId from the top level too, and asks for test mode when set", async () => {
    const fetcher = reply(200, { eventId: 5 });
    const sms = new SmsPortalProvider("c", "s", true, fetcher as unknown as typeof fetch);
    await expect(sms.send("0821234567", "x", "n1")).resolves.toEqual({ providerId: "5" });
    expect(JSON.parse(fetcher.mock.calls[0][1].body as string).sendOptions).toEqual({
      testMode: true,
    });
  });

  it("throws on an HTTP error or a refused message, so the job retries", async () => {
    const denied = reply(401, { errors: [{ errorMessage: "Bad credentials" }] });
    await expect(
      new SmsPortalProvider("c", "s", false, denied as unknown as typeof fetch).send("0", "x", "n"),
    ).rejects.toThrow(/401: Bad credentials/);

    const faulty = reply(200, {
      sendResponse: { errorReport: { faults: [{ reason: "NoNetwork" }] } },
    });
    await expect(
      new SmsPortalProvider("c", "s", false, faulty as unknown as typeof fetch).send("0", "x", "n"),
    ).rejects.toThrow(/refused/);
  });
});

describe("helpers", () => {
  it("normalises SA numbers to MSISDNs", () => {
    expect(toMsisdn("082 123 4567")).toBe("27821234567");
    expect(toMsisdn("+27 (82) 123-4567")).toBe("27821234567");
    expect(toMsisdn("+44 7700 900123")).toBe("447700900123");
  });

  it("keeps SMS text to one line and one part", () => {
    expect(smsText("a\n\nb")).toBe("a b");
    expect(smsText("x".repeat(200))).toHaveLength(160);
  });

  it("maps delivery statuses", () => {
    expect(smsPortalStatus("DELIVRD")).toBe("DELIVERED");
    expect(smsPortalStatus("submitd")).toBe("SENT");
    for (const s of ["UNDELIV", "EXPIRED", "BLIST", "CANCELLED", "NOROUTE"]) {
      expect(smsPortalStatus(s)).toBe("FAILED");
    }
  });

  it("only builds a provider when its credentials are set", () => {
    expect(smsProviderFromEnv({})).toBeNull();
    expect(smsProviderFromEnv({ SMSPORTAL_CLIENT_ID: "c" })).toBeNull();
    expect(smsProviderFromEnv({ SMSPORTAL_CLIENT_ID: "c", SMSPORTAL_API_SECRET: "s" })?.name).toBe(
      "smsportal",
    );
  });
});
