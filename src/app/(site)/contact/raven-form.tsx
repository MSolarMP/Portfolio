"use client";

import { startTransition, useState, useTransition, ViewTransition, type FormEvent } from "react";
import { Turnstile, TURNSTILE_SITE_KEY } from "@/components/site/turnstile";
import {
  RAVEN_BODY_MAX,
  RAVEN_PURPOSES,
  type RavenPurpose,
} from "@/modules/messages/messages.schema";
import { sendRavenAction } from "@/modules/messages/messages.actions";

type Values = { name: string; email: string; company: string; purpose: RavenPurpose; body: string };
const blank: Values = { name: "", email: "", company: "", purpose: "role", body: "" };

const label = "font-display text-[13px] font-bold tracking-widest";
const line =
  "border-bronze min-h-12 w-full border-0 border-b bg-transparent px-1 text-xl placeholder:text-ink-faded/70";

/**
 * Send a Raven. Posts to a server action (no API round trip of our own); the bot check
 * token goes with it. The honeypot field `website` is hidden from people and screen
 * readers, so only bots fill it in.
 */
export function RavenForm({
  salutation,
  sentTitle,
  sentBody,
}: {
  salutation: string;
  sentTitle: string;
  sentBody: string;
}) {
  const [values, setValues] = useState<Values>(blank);
  const [website, setWebsite] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [pending, startPending] = useTransition();

  const set = <K extends keyof Values>(key: K, value: Values[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  function send(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    if (TURNSTILE_SITE_KEY && !captcha) {
      setMessage("One moment: the bot check hasn't finished yet.");
      return;
    }
    startPending(async () => {
      const result = await sendRavenAction(
        { ...values, company: values.company || null, website: website || undefined },
        captcha,
      );
      if (TURNSTILE_SITE_KEY) setCaptchaReset((n) => n + 1);
      if (result.status === "success") {
        setErrors({});
        startTransition(() => setSent(true));
      } else if (result.status === "error") {
        setErrors(result.fieldErrors ?? {});
        setMessage(result.fieldErrors ? "Check the highlighted fields." : result.message);
      }
    });
  }

  if (sent) {
    return (
      <ViewTransition enter="auto" exit="auto">
        <div
          role="status"
          className="ledger-card gem flex flex-col items-center gap-4 px-6 py-12 text-center sm:px-11"
        >
          <span className="wax-seal animate-stamp h-28 w-28 text-3xl" aria-hidden="true">
            MP
          </span>
          {/* Focus moves here so keyboard and screen-reader users land on the result. */}
          <h2 ref={(el) => el?.focus()} tabIndex={-1} className="font-display text-3xl font-bold">
            {sentTitle}
          </h2>
          <p className="text-ink-faded max-w-115">{sentBody}</p>
          <button
            type="button"
            onClick={() => {
              setValues(blank);
              startTransition(() => setSent(false));
            }}
            className="border-bronze font-display hover:bg-aged min-h-11 border px-4.5 font-bold"
          >
            Write another
          </button>
        </div>
      </ViewTransition>
    );
  }

  const field = (key: keyof Values) => ({
    id: `raven-${key}`,
    name: key,
    "aria-invalid": errors[key] ? true : undefined,
    "aria-describedby": errors[key] ? `raven-${key}-error` : undefined,
  });
  const error = (key: keyof Values) =>
    errors[key] && (
      <p id={`raven-${key}-error`} className="text-oxblood font-sans text-sm">
        {errors[key]}
      </p>
    );

  return (
    <ViewTransition enter="auto" exit="auto">
      <form
        onSubmit={send}
        aria-label="Contact letter"
        className="ledger-card gem flex flex-col gap-5.5 px-5 py-9 sm:px-11 sm:py-10"
        noValidate
      >
        <p className="text-[1.375rem] italic">{salutation}</p>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-5.5">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="raven-name" className={label}>
              Your name
            </label>
            <input
              {...field("name")}
              required
              maxLength={100}
              autoComplete="name"
              value={values.name}
              onChange={(e) => set("name", e.target.value)}
              className={line}
            />
            {error("name")}
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="raven-email" className={label}>
              Your email
            </label>
            <input
              {...field("email")}
              type="email"
              required
              maxLength={200}
              autoComplete="email"
              spellCheck={false}
              value={values.email}
              onChange={(e) => set("email", e.target.value)}
              className={line}
            />
            {error("email")}
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="raven-company" className={label}>
              Guild / company (optional)
            </label>
            <input
              {...field("company")}
              maxLength={120}
              autoComplete="organization"
              value={values.company}
              onChange={(e) => set("company", e.target.value)}
              className={line}
            />
            {error("company")}
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="raven-purpose" className={label}>
              Purpose
            </label>
            <select
              {...field("purpose")}
              value={values.purpose}
              onChange={(e) => set("purpose", e.target.value as RavenPurpose)}
              className={line}
            >
              {RAVEN_PURPOSES.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
            {error("purpose")}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="raven-body" className={label}>
            Your letter
          </label>
          <textarea
            {...field("body")}
            required
            rows={6}
            maxLength={RAVEN_BODY_MAX}
            value={values.body}
            onChange={(e) => set("body", e.target.value)}
            className="raven-paper border-rule min-h-45 w-full resize-y border px-3 py-2.5 text-xl leading-[34px]"
          />
          {error("body")}
        </div>

        {/* Honeypot: invisible to people and assistive tech; bots fill it in. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label htmlFor="raven-website">Website</label>
          <input
            id="raven-website"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4.5">
          {TURNSTILE_SITE_KEY ? (
            <Turnstile onToken={setCaptcha} resetKey={captchaReset} />
          ) : (
            <span />
          )}
          <button
            type="submit"
            disabled={pending}
            className="bg-leather text-on-leather border-leather-dark font-display hover:bg-leather-dark inline-flex min-h-16 items-center gap-3.5 border py-0 pr-7 pl-2 font-bold tracking-widest disabled:cursor-wait"
          >
            <span className="wax-seal h-12.5 w-12.5 text-sm" aria-hidden="true">
              MP
            </span>
            {pending ? "Sealing…" : "Seal & send"}
          </button>
        </div>
        <p aria-live="polite" className="text-oxblood min-h-6 font-sans">
          {message}
        </p>
      </form>
    </ViewTransition>
  );
}
