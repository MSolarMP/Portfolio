import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { after } from "next/server";
import { captcha, magicLink } from "better-auth/plugins";
import { isAdminEmail, parseAdminEmails } from "./admin-emails";
import { deliverMagicLink } from "./magic-link";
import { db } from "@/db";

/**
 * Sign-in is for the Keeper (site owner) only — there are no visitor accounts.
 * Anyone whose email isn't in ADMIN_EMAILS is refused at every step:
 * no magic link is sent, no user is created, no session is issued.
 */
export const adminEmails = parseAdminEmails(process.env.ADMIN_EMAILS);
const isKeeper = (email: string) => isAdminEmail(email, adminEmails);

// Turnstile is on only when BOTH keys are set: the secret alone would refuse every
// sign-in, because the form only shows the widget when it has the site key.
const turnstileSecret = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  ? process.env.TURNSTILE_SECRET_KEY
  : undefined;
const turnstile = turnstileSecret
  ? [
      captcha({
        provider: "cloudflare-turnstile",
        secretKey: turnstileSecret,
        endpoints: ["/sign-in/magic-link"],
        // Tokens solved on another site are refused.
        ...(process.env.BETTER_AUTH_URL && {
          allowedHostnames: [new URL(process.env.BETTER_AUTH_URL).hostname],
        }),
      }),
    ]
  : [];

export const auth = betterAuth({
  appName: "Matthew Pearce",
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: prismaAdapter(db, { provider: "postgresql" }),
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh daily while in use
    // Signed cookie copy of the session, so most requests skip the session-table
    // lookup. Trade-off: a revoked session can stay valid for up to 5 minutes.
    cookieCache: { enabled: true, maxAge: 60 * 5 },
  },
  databaseHooks: {
    user: {
      create: {
        // Only allow-listed emails can ever get an account (returning false cancels it).
        before: async (user) => (isKeeper(user.email) ? { data: user } : false),
      },
    },
    session: {
      create: {
        // Re-check on every sign-in, so removing an email from ADMIN_EMAILS locks that account out.
        before: async (session) => {
          const user = await db.user.findUnique({
            where: { id: session.userId },
            select: { email: true },
          });
          return user && isKeeper(user.email) ? { data: session } : false;
        },
      },
    },
  },
  plugins: [
    magicLink({
      expiresIn: 60 * 10,
      // The check and the send run after the response, so the reply looks and takes the
      // same for every address (see deliverMagicLink).
      sendMagicLink: async ({ email, url }) => {
        after(() => deliverMagicLink(email, url, { isKeeper }));
      },
    }),
    ...turnstile,
    nextCookies(), // must stay last: lets server actions set auth cookies
  ],
});
