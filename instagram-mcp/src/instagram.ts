import type { Env } from "./env";

// Instagram API with Instagram Login.
// Reference: https://developers.facebook.com/docs/instagram-platform/
const HOST = "https://graph.instagram.com";
const TOKEN_KEY = "instagram:token";
const REFRESH_AFTER_MS = 7 * 24 * 3600 * 1000; // tokens last 60 days; refresh weekly

export class InstagramError extends Error {
  constructor(
    public status: number,
    message: string,
    /** Worth trying again: network trouble, a 5xx, or Instagram said so. */
    public transient = false,
  ) {
    super(message);
  }
}

interface StoredToken {
  token: string;
  at: number;
  fp: string;
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The refreshed token if there is one for the current secret, otherwise the secret itself. */
async function currentToken(env: Env): Promise<{ token: string; at?: number; fp: string }> {
  const secret = env.INSTAGRAM_TOKEN?.trim();
  if (!secret) throw new InstagramError(500, "INSTAGRAM_TOKEN secret is not set.");
  const fp = await sha256(secret);
  const stored = await env.OAUTH_KV.get<StoredToken>(TOKEN_KEY, "json");
  return stored?.fp === fp ? stored : { token: secret, fp };
}

/** Called daily. Instagram only refreshes tokens that are over a day old and not yet expired. */
export async function refreshToken(env: Env, now = Date.now()): Promise<void> {
  const { token, at, fp } = await currentToken(env);
  if (at === undefined) {
    // First sight of this secret: remember when, so the first refresh happens a week from now.
    await env.OAUTH_KV.put(TOKEN_KEY, JSON.stringify({ token, at: now, fp } satisfies StoredToken));
    return;
  }
  if (now - at < REFRESH_AFTER_MS) return;
  const url = new URL(`${HOST}/refresh_access_token`);
  url.searchParams.set("grant_type", "ig_refresh_token");
  url.searchParams.set("access_token", token);
  const res = await fetch(url);
  const body = (await res.json().catch(() => ({}))) as { access_token?: string };
  // Throwing marks the cron run as failed in Cloudflare; it tries again tomorrow.
  if (!res.ok || !body.access_token) throw new InstagramError(res.status, `Instagram token refresh failed (${res.status}).`);
  await env.OAUTH_KV.put(TOKEN_KEY, JSON.stringify({ token: body.access_token, at: now, fp } satisfies StoredToken));
}

export type Params = Record<string, string | number | boolean | undefined>;

export async function ig<T = Record<string, unknown>>(env: Env, method: "GET" | "POST", path: string, params: Params = {}): Promise<T> {
  const { token } = await currentToken(env);
  const url = new URL(`${HOST}/${env.GRAPH_VERSION || "v27.0"}/${path}`);
  const form = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) (method === "GET" ? url.searchParams : form).set(k, String(v));

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}` },
      body: method === "POST" ? form : undefined,
      signal: AbortSignal.timeout(60_000),
    });
  } catch (err) {
    throw new InstagramError(0, `Could not reach Instagram: ${(err as Error).message}`, true);
  }
  const body = (await res.json().catch(() => null)) as { error?: Record<string, unknown> } | null;
  if (!res.ok || !body || body.error) {
    const e = body?.error ?? {};
    const text = [e.error_user_title, e.error_user_msg, e.message].filter(Boolean).join(" ") || "no details";
    const hint = e.code === 190 ? " The access token is invalid or expired: generate a new one and update INSTAGRAM_TOKEN." : "";
    throw new InstagramError(res.status, `Instagram API ${res.status} (code ${e.code ?? "?"}): ${text}${hint}`, res.status >= 500 || e.is_transient === true);
  }
  return body as T;
}
