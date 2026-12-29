import type { APIContext } from "astro";
import { env } from "cloudflare:workers";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Bearer-token check shared by every /api/admin/* endpoint.
 *
 * Under `astro dev`, on this machine's own address, no token is asked for:
 * the admin pages are simply open. `import.meta.env.DEV` is false in a build,
 * so nothing deployed ever takes this path, whatever address it is asked at.
 */
export function isAdminAuthorized(ctx: APIContext): boolean {
  if (import.meta.env.DEV && LOCAL_HOSTS.has(ctx.url.hostname)) return true;
  const expected = env.ADMIN_TOKEN ?? null;
  if (!expected) return false;
  const auth = ctx.request.headers.get("authorization");
  return auth === `Bearer ${expected}`;
}
