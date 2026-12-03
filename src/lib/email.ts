import "server-only";

type Email = { to: string; subject: string; html: string; text: string; replyTo?: string };

/**
 * Sends a transactional email through Resend's REST API (one POST, no SDK) and returns
 * Resend's email id (its delivery webhooks refer to it), or null when only printed.
 * Without RESEND_API_KEY (local development) the email is printed to the
 * server console instead, so sign-in links still work offline.
 */
export async function sendEmail({
  to,
  subject,
  html,
  text,
  replyTo,
}: Email): Promise<{ id: string | null }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("RESEND_API_KEY is not set — cannot send email in production.");
    }
    console.info(`\n[email:dev] To: ${to}\n[email:dev] Subject: ${subject}\n${text}\n`);
    return { id: null };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM ?? "Matthew Pearce <hello@mattcreates.co.za>",
      to,
      subject,
      html,
      text,
      ...(replyTo && { reply_to: replyTo }),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Email failed: ${res.status} ${await res.text()}`);
  const body = (await res.json().catch(() => null)) as { id?: unknown } | null;
  return { id: typeof body?.id === "string" ? body.id : null };
}

export function magicLinkEmail(url: string) {
  const text = `Your link to enter the ledger:\n\n${url}\n\nIt expires in 10 minutes. If you didn't ask for it, you can ignore this email.`;
  const html = `
  <div lang="en" style="background:#efe3c6;padding:32px 16px;font-family:Georgia,serif;color:#2b2118">
    <div style="display:none;max-height:0;overflow:hidden">Your one-time sign-in link — expires in 10 minutes.</div>
    <div style="max-width:480px;margin:0 auto;background:#f7eeda;border:1px solid #a87b2f;padding:32px;text-align:center">
      <p style="font-size:12px;letter-spacing:.2em;text-transform:uppercase;color:#7a5418;margin:0 0 12px">The Gate</p>
      <h1 style="font-size:26px;margin:0 0 16px">Your magic letter has arrived</h1>
      <p style="font-size:16px;line-height:1.6;margin:0 0 24px">Use the button below to sign in. It works once and expires in 10 minutes.</p>
      <a href="${url}" style="display:inline-block;background:#7c2d25;color:#f7eeda;text-decoration:none;padding:14px 28px;font-weight:bold;letter-spacing:.1em">Enter the ledger</a>
      <p style="font-size:13px;color:#5c4a36;margin:24px 0 0;word-break:break-all">Button not working? Paste this into your browser:<br>${url}</p>
      <p style="font-size:13px;color:#5c4a36;margin:16px 0 0">Didn't ask for this? You can safely ignore it.</p>
    </div>
  </div>`;
  return { subject: "Your sign-in link · Matthew Pearce", html, text };
}

/** Escapes text for HTML email bodies. Visitor input must never be treated as markup. */
export function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** New contact message, sent to the Keeper. "Reply" in their mail app answers the sender. */
export function ravenEmail(
  raven: { name: string; email: string; company: string | null; purpose: string; body: string },
  inboxUrl: string,
) {
  // Subject lines are a header: no line breaks from visitor input.
  const oneLine = (v: string) => v.replace(/[\r\n]+/g, " ").slice(0, 80);
  const from = raven.company ? `${raven.name} (${raven.company})` : raven.name;
  const subject = `New raven from ${oneLine(from)} · ${raven.purpose}`;
  const text = [
    `From: ${from} <${raven.email}>`,
    `Purpose: ${raven.purpose}`,
    "",
    raven.body,
    "",
    `Reply to this email to answer, or open the inbox: ${inboxUrl}`,
  ].join("\n");
  const e = escapeHtml;
  const html = `
  <div lang="en" style="background:#efe3c6;padding:32px 16px;font-family:Georgia,serif;color:#2b2118">
    <div style="max-width:560px;margin:0 auto;background:#f7eeda;border:1px solid #a87b2f;padding:28px">
      <p style="font-size:12px;letter-spacing:.2em;text-transform:uppercase;color:#7a5418;margin:0 0 10px">A raven has landed</p>
      <h1 style="font-size:22px;margin:0 0 6px">${e(from)}</h1>
      <p style="margin:0 0 18px;color:#5c4a36">${e(raven.email)} · ${e(raven.purpose)}</p>
      <div style="white-space:pre-wrap;font-size:16px;line-height:1.6;border-top:1px solid #c9ae78;padding-top:16px">${e(raven.body)}</div>
      <p style="font-size:13px;color:#5c4a36;margin:22px 0 0">Reply to this email to answer, or <a href="${e(inboxUrl)}" style="color:#7c2d25">open the inbox</a>.</p>
    </div>
  </div>`;
  return { subject, html, text, replyTo: raven.email };
}
