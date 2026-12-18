const encode = (value: string) => new TextEncoder().encode(value);
const base64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

const signingKey = () => crypto.subtle.importKey(
  "raw",
  encode(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!),
  { name: "HMAC", hash: "SHA-256" },
  false,
  ["sign", "verify"],
);

/** A short-lived, member-specific proof that this place came from our search. */
export const signPlaceSelection = async (placeId: string, userId: string) => {
  const payload = base64Url(encode(JSON.stringify({ placeId, userId, expires: Date.now() + 10 * 60_000 })));
  const signature = await crypto.subtle.sign("HMAC", await signingKey(), encode(payload));
  return `${payload}.${base64Url(new Uint8Array(signature))}`;
};

export const verifyPlaceSelection = async (token: string, placeId: string, userId: string) => {
  try {
    const [payload, supplied] = token.split(".");
    if (!payload || !supplied) return false;
    const signature = Uint8Array.from(atob(supplied.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
    const valid = await crypto.subtle.verify("HMAC", await signingKey(), signature, encode(payload));
    if (!valid) return false;
    const decoded = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(payload.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0))));
    return decoded.placeId === placeId && decoded.userId === userId && Number(decoded.expires) > Date.now();
  } catch {
    return false;
  }
};
