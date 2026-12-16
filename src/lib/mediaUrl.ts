import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Files in the private `media` storage bucket are only readable through
 * short-lived signed links. Rows keep the original file address; these helpers
 * swap it for a link the current viewer is allowed to open.
 */
const MEDIA_RE = /\/storage\/v1\/object\/(?:public|sign|authenticated)\/media\/([^?#]+)/;
const TTL_SECONDS = 6 * 60 * 60;
const REFRESH_MARGIN_MS = 30 * 60 * 1000;

const cache = new Map<string, { url: string; expires: number }>();

supabase.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_IN" || event === "SIGNED_OUT") cache.clear();
});

/** Path inside the media bucket, or null when the address is not a media file. */
export const mediaPath = (url: unknown): string | null => {
  if (typeof url !== "string") return null;
  const m = url.match(MEDIA_RE);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch { return m[1]; }
};

const signPaths = async (paths: string[]): Promise<void> => {
  const now = Date.now();
  const missing = [...new Set(paths)].filter((p) => {
    const hit = cache.get(p);
    return !hit || hit.expires - now < REFRESH_MARGIN_MS;
  });
  if (missing.length === 0) return;
  const { data } = await supabase.storage.from("media").createSignedUrls(missing, TTL_SECONDS);
  (data ?? []).forEach((row) => {
    if (row.path && row.signedUrl && !row.error) {
      cache.set(row.path, { url: row.signedUrl, expires: now + TTL_SECONDS * 1000 });
    }
  });
};

const isPlain = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype;

const collect = (v: unknown, out: string[]) => {
  if (typeof v === "string") { const p = mediaPath(v); if (p) out.push(p); }
  else if (Array.isArray(v)) v.forEach((x) => collect(x, out));
  else if (isPlain(v)) Object.values(v).forEach((x) => collect(x, out));
};

const swap = (v: unknown): unknown => {
  if (typeof v === "string") {
    const p = mediaPath(v);
    return (p && cache.get(p)?.url) || v;
  }
  if (Array.isArray(v)) return v.map(swap);
  if (isPlain(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)]));
  return v;
};

/** Returns a copy of any loaded data with every media file address made openable. */
export async function signMediaDeep<T>(value: T): Promise<T> {
  const paths: string[] = [];
  collect(value, paths);
  if (paths.length === 0) return value;
  try { await signPaths(paths); } catch { return value; }
  return swap(value) as T;
}

/** Wraps a data request so its result comes back with openable media addresses. */
export const signedQuery = <T,>(query: PromiseLike<T>): Promise<T> =>
  Promise.resolve(query).then((res) => signMediaDeep(res));

/** One-off version for a single address shown by a component. */
export const useSignedMedia = (url: string | null | undefined): string | null | undefined => {
  const [signed, setSigned] = useState(url);
  useEffect(() => {
    let active = true;
    setSigned(url);
    if (mediaPath(url)) signMediaDeep(url).then((u) => { if (active) setSigned(u); });
    return () => { active = false; };
  }, [url]);
  return signed;
};
