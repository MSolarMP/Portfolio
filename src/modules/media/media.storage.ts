import "server-only";

/**
 * Supabase Storage over its REST API with plain `fetch` (no SDK).
 * The secret key goes in the `apikey` header and bypasses Storage access rules,
 * so this module must only ever run on the server.
 */

export const buckets = {
  /** Private: full-size uploads, which may still carry GPS in their metadata. */
  originals: process.env.SUPABASE_BUCKET_ORIGINALS || "originals",
  /** Public: resized, metadata-free copies that the site shows. */
  public: process.env.SUPABASE_BUCKET_PUBLIC || "media",
};

function config() {
  const url = process.env.SUPABASE_URL?.replace(/\/+$/, "");
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new Error("Media storage isn't configured. Set SUPABASE_URL and SUPABASE_SECRET_KEY.");
  }
  return { url, key };
}

// Each path segment is encoded; the slashes between them are kept.
const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

/**
 * Uploads (or replaces) one object. Paths never get reused for different content,
 * so files can be cached by browsers and the CDN for a year.
 */
export async function putObject(
  bucket: string,
  path: string,
  body: Uint8Array,
  contentType: string,
) {
  const { url, key } = config();
  const res = await fetch(`${url}/storage/v1/object/${bucket}/${encodePath(path)}`, {
    method: "POST",
    headers: {
      apikey: key,
      "Content-Type": contentType,
      "x-upsert": "true",
      "cache-control": "max-age=31536000",
    },
    // Copy into a plain ArrayBuffer-backed array, which is what Blob accepts.
    body: new Blob([new Uint8Array(body)], { type: contentType }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Storage upload failed (${res.status}): ${await res.text()}`);
}

/** Deletes objects; paths that don't exist are ignored. */
export async function removeObjects(bucket: string, paths: string[]) {
  if (paths.length === 0) return;
  const { url, key } = config();
  const res = await fetch(`${url}/storage/v1/object/${bucket}`, {
    method: "DELETE",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify({ prefixes: paths }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Storage delete failed (${res.status}): ${await res.text()}`);
}

/**
 * A one-time address the browser can PUT a file to directly (valid for two hours), so large
 * files skip our server and its 4.5 MB request cap. Returns the absolute URL with its token.
 */
export async function createSignedUploadUrl(bucket: string, path: string) {
  const { url, key } = config();
  const res = await fetch(`${url}/storage/v1/object/upload/sign/${bucket}/${encodePath(path)}`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Signed upload URL failed (${res.status}): ${await res.text()}`);
  const body = (await res.json()) as { url?: string };
  if (!body.url) throw new Error("Signed upload URL missing from the Storage response.");
  return `${url}/storage/v1${body.url}`;
}

/**
 * The first `length` bytes of an object and its total size, or null if it doesn't exist.
 * Used to check what the browser uploaded without downloading all of it.
 */
export async function readObjectHead(bucket: string, path: string, length = 64) {
  const { url, key } = config();
  const res = await fetch(`${url}/storage/v1/object/${bucket}/${encodePath(path)}`, {
    headers: { apikey: key, Range: `bytes=0-${length - 1}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 400 || res.status === 404) return null;
  if (!res.ok) throw new Error(`Storage read failed (${res.status}): ${await res.text()}`);

  // 206: "Content-Range: bytes 0-63/12345". A 200 (range ignored) carries Content-Length.
  const total = Number(
    res.headers.get("content-range")?.split("/")[1] ?? res.headers.get("content-length"),
  );
  const head = new Uint8Array(length);
  let filled = 0;
  const reader = res.body?.getReader();
  while (reader && filled < length) {
    const { done, value } = await reader.read();
    if (done) break;
    const take = value.subarray(0, length - filled);
    head.set(take, filled);
    filled += take.length;
  }
  await reader?.cancel().catch(() => {});
  return { head: head.subarray(0, filled), size: Number.isFinite(total) ? total : null };
}

/** The public (CDN) address of a file in the public bucket. */
export function publicUrl(path: string) {
  return `${config().url}/storage/v1/object/public/${buckets.public}/${encodePath(path)}`;
}
