import { z } from "zod";
import { ravenSchema } from "@/modules/messages/messages.schema";

/**
 * The OpenAPI 3.1 description of `/api/v1`, served at `/api/v1/openapi.json` and rendered
 * on the `/api-docs` page.
 *
 * Request bodies are generated from the same Zod schemas the endpoints validate with, so
 * the docs can't drift from what's accepted. Responses are described by hand (the services
 * return plain objects, not schemas). `openapi.test.ts` checks every route file is listed.
 */

type Schema = Record<string, unknown>;

/** JSON Schema of what a client sends (input side: before trims/defaults are applied). */
function requestSchema(schema: z.ZodType): Schema {
  const json = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as Schema;
  delete json.$schema; // the document as a whole declares its dialect
  return json;
}

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const str = { type: "string" };
const strOrNull = { type: ["string", "null"] };
const strings = { type: "array", items: str };
const dataOf = (schema: Schema) => ({
  type: "object",
  required: ["data"],
  properties: { data: schema },
});
const listOf = (name: string) => dataOf({ type: "array", items: ref(name) });

function json(description: string, schema: Schema) {
  return { description, content: { "application/json": { schema } } };
}
function problem(description: string) {
  return {
    description,
    content: { "application/problem+json": { schema: ref("Problem") } },
  };
}

const statusParam = {
  name: "status",
  in: "query",
  required: false,
  description: "`published` (default) or `all` (drafts too; the signed-in Keeper only).",
  schema: { type: "string", enum: ["published", "all"], default: "published" },
};

/** Methods documented per path. Path keys are relative to the server URL (`/api/v1`). */
export const openApiPaths = {
  "/side-quests": {
    get: {
      operationId: "listSideQuests",
      tags: ["Side quests"],
      summary: "List side quests",
      description: "Published side quests (hobbies) in display order.",
      parameters: [statusParam],
      responses: {
        "200": json("Side quests", listOf("SideQuest")),
        "400": problem("Unknown `status` value"),
        "401": problem("`status=all` without the Keeper's session"),
      },
    },
  },
  "/side-quests/{id}": {
    get: {
      operationId: "getSideQuest",
      tags: ["Side quests"],
      summary: "Get one side quest",
      parameters: [{ name: "id", in: "path", required: true, schema: str }],
      responses: {
        "200": json("The side quest", dataOf(ref("SideQuest"))),
        "404": problem("Unknown id, or not published"),
      },
    },
  },
  "/quests": {
    get: {
      operationId: "listQuests",
      tags: ["Quests"],
      summary: "List quests (case studies)",
      description: "Published case studies and personal projects as cards, in board order.",
      parameters: [statusParam],
      responses: {
        "200": json("Quest cards", listOf("QuestCard")),
        "400": problem("Unknown `status` value"),
        "401": problem("`status=all` without the Keeper's session"),
      },
    },
  },
  "/quests/{slug}": {
    get: {
      operationId: "getQuest",
      tags: ["Quests"],
      summary: "Get one case study",
      description:
        "The full case study. Each section is Tiptap JSON (an allow-listed subset), or null when empty.",
      parameters: [{ name: "slug", in: "path", required: true, schema: str }],
      responses: {
        "200": json("The case study", dataOf(ref("Quest"))),
        "404": problem("Unknown slug, or not published"),
      },
    },
  },
  "/chronicle": {
    get: {
      operationId: "getChronicle",
      tags: ["Chronicle"],
      summary: "Experience timeline",
      description: "Jobs (chapters), newest first, each with its published quests; plus education.",
      responses: {
        "200": json(
          "The Chronicle",
          dataOf({
            type: "object",
            required: ["chapters", "education"],
            properties: {
              chapters: { type: "array", items: ref("Chapter") },
              education: { type: "array", items: ref("Education") },
            },
          }),
        ),
      },
    },
  },
  "/skills": {
    get: {
      operationId: "listSkills",
      tags: ["Skills"],
      summary: "List skills",
      responses: { "200": json("Skills", listOf("Skill")) },
    },
  },
  "/commendations": {
    get: {
      operationId: "listCommendations",
      tags: ["Commendations"],
      summary: "List commendations",
      description: "Published LinkedIn recommendations, in display order.",
      responses: { "200": json("Commendations", listOf("Commendation")) },
    },
  },
  "/messages": {
    post: {
      operationId: "sendMessage",
      tags: ["Messages"],
      summary: "Send a raven (contact message)",
      description:
        "Rate limited per IP. Once Turnstile is on, send a token from the Cloudflare Turnstile widget in `x-captcha-response`. Browsers posting with cookies must send a matching `Origin`.",
      parameters: [
        {
          name: "x-captcha-response",
          in: "header",
          required: false,
          description: "Cloudflare Turnstile token (required when the site has Turnstile on).",
          schema: str,
        },
      ],
      requestBody: {
        required: true,
        content: { "application/json": { schema: requestSchema(ravenSchema) } },
      },
      responses: {
        "201": json(
          "Received",
          dataOf({
            type: "object",
            properties: { received: { type: "boolean", const: true } },
          }),
        ),
        "400": problem("Body isn't valid JSON"),
        "403": problem("Bot check failed (`bot_check_failed`) or cross-site request"),
        "413": problem("Body too large"),
        "415": problem("Body isn't `application/json`"),
        "422": problem("Validation failed; `errors` names each field"),
        "429": problem("Too many messages from this IP; see `Retry-After`"),
      },
    },
  },
} as const;

const image = {
  type: ["object", "null"],
  properties: {
    src: str,
    avifSrcSet: str,
    webpSrcSet: str,
    width: { type: "integer" },
    height: { type: "integer" },
    alt: str,
    caption: strOrNull,
    blurData: strOrNull,
  },
};
const video = {
  type: ["object", "null"],
  description: "A short screen recording, served as uploaded (MP4 or WebM).",
  properties: {
    src: str,
    type: str,
    width: { type: ["integer", "null"] },
    height: { type: ["integer", "null"] },
    alt: str,
    caption: strOrNull,
  },
};
const richDoc = {
  type: ["object", "null"],
  description: 'Tiptap JSON (`{ type: "doc", content: [...] }`), allow-listed nodes only.',
};

const schemas: Record<string, Schema> = {
  Problem: {
    type: "object",
    description: "RFC 9457 problem details. The request id is also in `X-Request-Id`.",
    required: ["type", "title", "status", "code", "requestId"],
    properties: {
      type: str,
      title: str,
      status: { type: "integer" },
      code: { type: "string", description: "Stable machine-readable code" },
      detail: str,
      requestId: str,
      errors: {
        type: "object",
        additionalProperties: str,
        description: "Field → message, for 409/422",
      },
    },
  },
  SideQuest: {
    type: "object",
    properties: {
      id: str,
      title: str,
      slug: str,
      tagline: strOrNull,
      attribute: strOrNull,
      featured: { type: "boolean" },
      stats: {
        type: "array",
        items: { type: "object", properties: { label: str, value: str } },
      },
      body: richDoc,
      image,
    },
  },
  QuestCard: {
    type: "object",
    properties: {
      slug: str,
      title: str,
      client: strOrNull,
      kind: { type: "string", enum: ["CLIENT", "PERSONAL"] },
      rarity: { type: "string", enum: ["LEGENDARY", "EPIC", "RARE"] },
      summary: str,
      stack: strings,
      image,
    },
  },
  Quest: {
    type: "object",
    properties: {
      slug: str,
      title: str,
      client: strOrNull,
      kind: str,
      rarity: str,
      summary: str,
      stack: strings,
      role: strOrNull,
      repoUrl: strOrNull,
      liveUrl: strOrNull,
      chapter: {
        type: ["object", "null"],
        properties: { numeral: str, role: str, company: str, startDate: str, endDate: strOrNull },
      },
      diagram: image,
      video,
      screenshots: { type: "array", items: { ...image, type: "object" } },
      sections: {
        type: "array",
        items: { type: "object", properties: { key: str, title: str, doc: richDoc } },
      },
      previous: { type: ["object", "null"], properties: { slug: str, title: str } },
      next: { type: ["object", "null"], properties: { slug: str, title: str } },
    },
  },
  Chapter: {
    type: "object",
    properties: {
      id: str,
      numeral: str,
      role: str,
      company: str,
      location: strOrNull,
      startDate: { type: "string", format: "date-time" },
      endDate: { type: ["string", "null"], format: "date-time", description: "null = present" },
      summary: str,
      bullets: strings,
      stack: strings,
      quests: {
        type: "array",
        items: {
          type: "object",
          properties: { slug: str, title: str, client: strOrNull, summary: str },
        },
      },
    },
  },
  Education: {
    type: "object",
    properties: {
      id: str,
      title: str,
      institution: str,
      years: str,
      kind: { type: "string", enum: ["diploma", "certification"] },
    },
  },
  Skill: {
    type: "object",
    properties: { id: str, name: str, category: str, headline: { type: "boolean" } },
  },
  Commendation: {
    type: "object",
    properties: {
      id: str,
      quote: str,
      name: str,
      headline: strOrNull,
      relationship: strOrNull,
      givenOn: { type: ["string", "null"], format: "date-time" },
      profileUrl: strOrNull,
      featured: { type: "boolean" },
    },
  },
};

/** The whole OpenAPI document, for a site at `siteUrl`. */
export function openApiDocument(siteUrl: string) {
  return {
    openapi: "3.1.0",
    info: {
      title: "Portfolio API",
      version: "1.0.0",
      description:
        "Read-only access to the portfolio's published content, plus sending a contact message. Success bodies are `{ data }`; errors are RFC 9457 `application/problem+json`. Public reads are CDN-cached for 60 s.",
    },
    servers: [{ url: `${siteUrl.replace(/\/+$/, "")}/api/v1` }],
    paths: openApiPaths,
    components: { schemas },
  };
}
