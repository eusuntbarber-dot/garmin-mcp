import type { Env } from "./env";

// Instagram API with Unified Login: a system user token that doesn't expire, used on graph.facebook.com.
// Reference: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login
const HOST = "https://graph.facebook.com";
const ACCOUNT_KEY = "instagram:account";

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

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export type Params = Record<string, string | number | boolean | undefined>;

/** With this kind of token /me is the system user, so look up the Instagram account's own ID (once per token). */
async function accountId(env: Env): Promise<string> {
  const username = env.INSTAGRAM_USERNAME?.trim().replace(/^@/, "").toLowerCase();
  if (!username) throw new InstagramError(500, "INSTAGRAM_USERNAME is not set.");
  const fp = await sha256(`${username}:${env.INSTAGRAM_TOKEN}`);
  const stored = await env.OAUTH_KV.get<{ id: string; fp: string }>(ACCOUNT_KEY, "json");
  if (stored?.fp === fp) return stored.id;

  // The token may cover several accounts. Only ever use the one named in the settings.
  const { data } = await request<{ data: { id: string; username: string }[] }>(env, "GET", "me/assigned_instagram_accounts", { fields: "id,username", limit: 100 });
  const account = data.find((a) => a.username.toLowerCase() === username);
  if (!account) throw new InstagramError(403, `This access token doesn't give access to @${username}. Generate it again and choose that account.`);
  await env.OAUTH_KV.put(ACCOUNT_KEY, JSON.stringify({ id: account.id, fp }));
  return account.id;
}

/** Call the Instagram API. A path starting with "me" means the connected Instagram account. */
export async function ig<T = Record<string, unknown>>(env: Env, method: "GET" | "POST", path: string, params: Params = {}): Promise<T> {
  const isMe = path === "me" || path.startsWith("me/");
  return request<T>(env, method, isMe ? (await accountId(env)) + path.slice(2) : path, params);
}

async function request<T>(env: Env, method: "GET" | "POST", path: string, params: Params): Promise<T> {
  const token = env.INSTAGRAM_TOKEN?.trim();
  if (!token) throw new InstagramError(500, "INSTAGRAM_TOKEN secret is not set.");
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
