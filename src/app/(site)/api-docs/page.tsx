import type { Metadata } from "next";
import { copyReader } from "@/lib/copy";
import { getPageCopy } from "@/modules/content";
import { openApiDocument } from "../../api/v1/openapi";

const wrap = "mx-auto w-full max-w-250 px-4 sm:px-8";
const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

type JsonSchema = {
  type?: string | string[];
  enum?: string[];
  minLength?: number;
  maxLength?: number;
  format?: string;
  default?: unknown;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  anyOf?: JsonSchema[];
};
type Parameter = {
  name: string;
  in: string;
  required?: boolean;
  description?: string;
  schema: JsonSchema;
};
type Operation = {
  operationId: string;
  tags: readonly string[];
  summary: string;
  description?: string;
  parameters?: Parameter[];
  requestBody?: { content: { "application/json": { schema: JsonSchema } } };
  responses: Record<string, { description: string }>;
};

export async function generateMetadata(): Promise<Metadata> {
  const t = copyReader(await getPageCopy("apidocs"));
  return {
    title: t("apidocs.title"),
    description: t("apidocs.intro"),
    alternates: { canonical: "/api-docs" },
  };
}

/**
 * Hand-built API reference, rendered from the same OpenAPI document served at
 * `/api/v1/openapi.json`, so the page and the spec can't disagree.
 */
export default async function ApiDocsPage() {
  const t = copyReader(await getPageCopy("apidocs"));
  const doc = openApiDocument(site);
  const base = doc.servers[0].url;
  const operations = Object.entries(doc.paths).flatMap(([path, methods]) =>
    Object.entries(methods as unknown as Record<string, Operation>).map(([method, op]) => ({
      path,
      method,
      op,
    })),
  );

  return (
    <>
      <section
        aria-labelledby="api-title"
        className={`${wrap} flex flex-col gap-4 pt-14 pb-10 lg:pt-16`}
      >
        <h1
          id="api-title"
          className="font-display animate-rise text-[clamp(2.75rem,6vw,4rem)] leading-[1.05] font-bold"
        >
          {t("apidocs.title")}
        </h1>
        <p className="text-ink-faded max-w-170 text-xl text-pretty">{t("apidocs.intro")}</p>
        <dl className="ledger-card grid gap-x-6 gap-y-2 p-5 font-sans sm:grid-cols-[auto_1fr]">
          <dt className="label-caps">Base URL</dt>
          <dd className="font-mono text-sm break-all">{base}</dd>
          <dt className="label-caps">Spec</dt>
          <dd>
            <a href="/api/v1/openapi.json" className="font-mono text-sm underline">
              /api/v1/openapi.json
            </a>{" "}
            <span className="text-ink-faded">(OpenAPI {doc.openapi})</span>
          </dd>
          <dt className="label-caps">Format</dt>
          <dd className="text-ink-faded">
            Success: <code className="font-mono text-sm">{"{ data }"}</code>. Errors: RFC 9457{" "}
            <code className="font-mono text-sm">application/problem+json</code> with a stable{" "}
            <code className="font-mono text-sm">code</code> and a request id.
          </dd>
        </dl>
        <nav aria-label="Endpoints" className="pt-2">
          <ul className="flex flex-col gap-1 font-sans">
            {operations.map(({ path, method, op }) => (
              <li key={op.operationId}>
                <a href={`#${op.operationId}`} className="inline-flex min-h-11 items-center gap-3">
                  <MethodBadge method={method} />
                  <code className="font-mono text-sm">{path}</code>
                  <span className="text-ink-faded">{op.summary}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </section>

      <div className={`${wrap} flex flex-col gap-8 pb-24`}>
        {operations.map(({ path, method, op }) => (
          <Endpoint key={op.operationId} base={base} path={path} method={method} op={op} />
        ))}
      </div>
    </>
  );
}

/** Renders the spec's `backtick` spans as <code>; everything else stays plain text. */
function Inline({ text }: { text: string }) {
  return text.split("`").map((part, i) =>
    i % 2 ? (
      <code key={i} className="font-mono text-[0.9em]">
        {part}
      </code>
    ) : (
      part
    ),
  );
}

function MethodBadge({ method }: { method: string }) {
  const tone =
    method === "get" ? "bg-lake-bg text-lake border-lake" : "bg-moss-bg text-moss-text border-moss";
  return (
    <span
      className={`${tone} inline-block w-14 shrink-0 border px-1.5 py-0.5 text-center font-mono text-xs font-bold uppercase`}
    >
      {method}
    </span>
  );
}

/** "string · 1–100 chars", "one of: a, b", "string | null" … from a JSON Schema. */
function describeType(schema: JsonSchema): string {
  if (schema.anyOf) return schema.anyOf.map(describeType).join(" | ");
  if (schema.enum) return `one of: ${schema.enum.join(", ")}`;
  const type = Array.isArray(schema.type) ? schema.type.join(" | ") : (schema.type ?? "any");
  const bounds =
    schema.minLength !== undefined || schema.maxLength !== undefined
      ? ` · ${schema.minLength ?? 0}–${schema.maxLength ?? "∞"} chars`
      : "";
  return `${type}${schema.format ? ` (${schema.format})` : ""}${bounds}`;
}

function curl(base: string, path: string, method: string, op: Operation) {
  const url = `${base}${path.replace(/\{(\w+)\}/g, "<$1>")}`;
  if (method === "get") return `curl ${url}`;
  const body = op.requestBody?.content["application/json"].schema.properties ?? {};
  const example: Record<string, string> = {};
  for (const [name, field] of Object.entries(body)) {
    if (name === "website") continue; // honeypot: leave it out
    example[name] = field.enum?.[0] ?? `<${name}>`;
  }
  return [
    `curl -X ${method.toUpperCase()} ${url} \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -H "x-captcha-response: <turnstile token>" \\`,
    `  -d '${JSON.stringify(example)}'`,
  ].join("\n");
}

function Endpoint({
  base,
  path,
  method,
  op,
}: {
  base: string;
  path: string;
  method: string;
  op: Operation;
}) {
  const body = op.requestBody?.content["application/json"].schema;
  const fields = Object.entries(body?.properties ?? {}).filter(([name]) => name !== "website");

  return (
    <section
      id={op.operationId}
      aria-labelledby={`${op.operationId}-title`}
      className="ledger-card flex scroll-mt-6 flex-col gap-4 px-5 py-6 sm:px-7"
    >
      <div className="flex flex-wrap items-center gap-3">
        <MethodBadge method={method} />
        <code className="font-mono font-bold break-all">{path}</code>
      </div>
      <h2 id={`${op.operationId}-title`} className="font-display text-2xl font-bold">
        {op.summary}
      </h2>
      {op.description && (
        <p className="text-ink-faded text-pretty">
          <Inline text={op.description} />
        </p>
      )}

      {op.parameters && op.parameters.length > 0 && (
        <FieldTable
          caption="Parameters"
          rows={op.parameters.map((p) => ({
            name: p.name,
            where: p.in,
            type: describeType(p.schema),
            required: Boolean(p.required),
            note: p.description,
          }))}
        />
      )}

      {fields.length > 0 && (
        <FieldTable
          caption="JSON body"
          rows={fields.map(([name, schema]) => ({
            name,
            where: "body",
            type: describeType(schema),
            required: body?.required?.includes(name) ?? false,
          }))}
        />
      )}

      <div className="flex flex-col gap-1.5">
        <h3 className="label-caps">Responses</h3>
        <ul className="flex flex-col gap-1 font-sans">
          {Object.entries(op.responses).map(([status, r]) => (
            <li key={status} className="flex gap-3">
              <code
                className={`w-10 shrink-0 font-mono font-bold ${status.startsWith("2") ? "text-moss-text" : "text-oxblood"}`}
              >
                {status}
              </code>
              <span className="text-ink-faded">
                <Inline text={r.description} />
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-1.5">
        <h3 className="label-caps">Example</h3>
        <pre className="bg-leather text-on-leather overflow-x-auto p-4 font-mono text-sm">
          <code>{curl(base, path, method, op)}</code>
        </pre>
      </div>
    </section>
  );
}

function FieldTable({
  caption,
  rows,
}: {
  caption: string;
  rows: { name: string; where: string; type: string; required: boolean; note?: string }[];
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left font-sans">
        <caption className="label-caps pb-1.5 text-left">{caption}</caption>
        <thead>
          <tr className="border-rule border-b">
            <th scope="col" className="py-1.5 pr-4 font-bold">
              Name
            </th>
            <th scope="col" className="py-1.5 pr-4 font-bold">
              Type
            </th>
            <th scope="col" className="py-1.5 font-bold">
              Notes
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.where}:${row.name}`} className="border-rule-faint border-b align-top">
              <td className="py-1.5 pr-4 font-mono text-sm whitespace-nowrap">
                {row.name}
                {row.required && (
                  <span className="text-oxblood" title="required">
                    {" "}
                    *<span className="sr-only">(required)</span>
                  </span>
                )}
              </td>
              <td className="text-ink-faded py-1.5 pr-4 text-sm">{row.type}</td>
              <td className="text-ink-faded py-1.5 text-sm">
                {row.where !== "body" && <span className="label-caps mr-2">{row.where}</span>}
                {row.note && <Inline text={row.note} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
