import { z } from "zod";
import { optionalText, requiredText } from "@/lib/validation/fields";

/** Why someone is writing. `label` is what the form shows and what the inbox stores. */
export const RAVEN_PURPOSES = [
  { key: "role", label: "A role on my team" },
  { key: "freelance", label: "Freelance work" },
  { key: "collaboration", label: "Collaboration" },
  { key: "hello", label: "Just saying hello" },
] as const;

export type RavenPurpose = (typeof RAVEN_PURPOSES)[number]["key"];

const purposeKeys = RAVEN_PURPOSES.map((p) => p.key) as [RavenPurpose, ...RavenPurpose[]];

export const RAVEN_BODY_MIN = 10;
export const RAVEN_BODY_MAX = 5000;

/**
 * A contact-form message ("raven"), from the site's form or `POST /api/v1/messages`.
 * `website` is a honeypot: a field people never see, so only bots fill it in.
 */
export const ravenSchema = z.strictObject({
  name: requiredText(100, "Add your name."),
  email: z
    .string()
    .trim()
    .max(200, "Keep it under 200 characters.")
    .pipe(z.email("Use a valid email address so I can reply.")),
  company: optionalText(120).optional().default(null),
  purpose: z.enum(purposeKeys, "Pick a purpose."),
  body: z
    .string()
    .trim()
    .min(RAVEN_BODY_MIN, `Write at least ${RAVEN_BODY_MIN} characters.`)
    .max(RAVEN_BODY_MAX, `Keep it under ${RAVEN_BODY_MAX.toLocaleString("en")} characters.`),
  website: z.string().max(200).optional(),
});

export type RavenInput = z.output<typeof ravenSchema>;

export function purposeLabel(key: RavenPurpose) {
  return RAVEN_PURPOSES.find((p) => p.key === key)?.label ?? key;
}
