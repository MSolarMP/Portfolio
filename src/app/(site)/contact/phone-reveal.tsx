"use client";

import { useState, useTransition } from "react";
import { Turnstile, TURNSTILE_SITE_KEY } from "@/components/site/turnstile";
import { revealPhoneAction } from "@/modules/settings/settings.actions";

/**
 * "Reveal my number". The number is never in the page: it's fetched from a server action
 * after the visitor passes the bot check, which only loads once they ask for it.
 */
export function PhoneReveal({ title, body }: { title: string; body: string }) {
  const [asked, setAsked] = useState(false);
  const [phone, setPhone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startPending] = useTransition();

  function reveal(captcha: string | null) {
    setError(null);
    startPending(async () => {
      const result = await revealPhoneAction(captcha);
      if (result.ok) setPhone(result.phone);
      else {
        // Back to the button: a fresh click gets a fresh check (no automatic retry loop).
        setError(result.message);
        setAsked(false);
      }
    });
  }

  return (
    <div className="leather flex flex-col gap-2 px-6 py-5.5 text-[1.0625rem] outline-1 -outline-offset-8 outline-[rgb(212_168_75/0.55)] outline-dashed">
      <h2 className="font-display text-gold-thread font-bold">{title}</h2>
      {phone ? (
        <p className="text-on-leather text-xl">
          <a href={`tel:${phone.replace(/[^+\d]/g, "")}`} className="text-gold-light! underline">
            {phone}
          </a>
        </p>
      ) : (
        <>
          <p className="text-on-leather-muted">{body}</p>
          {!asked ? (
            <button
              type="button"
              onClick={() => {
                setAsked(true);
                if (!TURNSTILE_SITE_KEY) reveal(null);
              }}
              className="border-gold-thread text-gold-thread hover:bg-gold-thread/10 font-display min-h-11 self-start border px-4 font-bold"
            >
              {error ? "Try again" : "Reveal my number"}
            </button>
          ) : (
            TURNSTILE_SITE_KEY && (
              <Turnstile
                resetKey={0}
                onToken={(token) => {
                  if (token) reveal(token);
                }}
              />
            )
          )}
          <p aria-live="polite" className="text-gold-light font-sans text-sm">
            {pending ? "Checking…" : error}
          </p>
        </>
      )}
    </div>
  );
}
