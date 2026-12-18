// Where a member may be sent back to after a payment or identity step.
// Only this app's own addresses are accepted; anything else falls back to
// the main address, so a caller can never pick the destination.
const PROJECT_ID = "2daafa07-6f9c-4f6f-ad31-ed02f14e23f5";
const PRIMARY_ORIGIN = "https://wotcher-app.lovable.app";
const OWN_HOST = new RegExp(
  `^https://([a-z0-9-]+--)?(${PROJECT_ID}|wotcher-app)\\.(lovable\\.app|lovableproject\\.com)$`,
);
const LOCAL_DEV = /^http:\/\/localhost:\d{2,5}$/;

export function isAllowedOrigin(origin: string): boolean {
  if (origin === PRIMARY_ORIGIN || OWN_HOST.test(origin) || LOCAL_DEV.test(origin)) return true;
  // Extra addresses (a custom domain) can be listed in APP_ALLOWED_ORIGINS.
  const extra = (Deno.env.get("APP_ALLOWED_ORIGINS") ?? "")
    .split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
  return extra.includes(origin);
}

export function appOrigin(req: Request): string {
  const origin = (req.headers.get("origin") ?? "").replace(/\/+$/, "");
  return isAllowedOrigin(origin) ? origin : PRIMARY_ORIGIN;
}
