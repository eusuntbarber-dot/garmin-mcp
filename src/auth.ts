import type { AuthRequest } from "@cloudflare/workers-oauth-provider";
import type { Env, Props } from "./env";
import { allowedLogin, publicOrigin } from "./env";
import { handleApp, startAppSession } from "./app";
import { cookie, esc, githubLogin, page, randomId, setCookie, STATE_COOKIE, STATE_TTL_S } from "./web";

// Login for MCP clients (Claude): the OAuth provider sends the user here, we show what is asking
// for access, then sign them in with GitHub and only let ALLOWED_GITHUB_LOGIN through.
// If ALLOWED_GITHUB_LOGIN isn't set, nobody gets through.

const CSRF_COOKIE = "__Host-garmin_mcp_csrf";

/** The home page lists the exact addresses to paste into GitHub and Claude, and what is still missing. */
function home(request: Request, env: Env): Response {
  const origin = publicOrigin(request, env);
  const missing = ["ALLOWED_GITHUB_LOGIN", "GARMIN_API_KEY", "GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"].filter(
    (name) => !String(env[name as keyof Env] ?? "").trim(),
  );
  const setup = missing.length
    ? `<p><b>Not set up yet.</b> Add these as secrets in Cloudflare (your Worker → Settings → Variables and Secrets):
       ${missing.map((m) => `<code>${esc(m)}</code>`).join(", ")}.</p>`
    : "<p>Set up. Only its owner can sign in.</p>";
  return page(
    "Garmin MCP",
    `<p>Private MCP server.</p>${setup}
     <p>GitHub OAuth app callback URL:<br><code>${esc(origin)}/callback</code></p>
     <p>Claude connector URL:<br><code>${esc(origin)}/mcp</code></p>
     <p>Phone app:<br><a href="/app/"><code>${esc(origin)}/app/</code></a></p>`,
  );
}

async function showConsent(request: Request, env: Env): Promise<Response> {
  if (!allowedLogin(env)) return page("Not set up", "<p>Set the <code>ALLOWED_GITHUB_LOGIN</code> secret first.</p>", 500);
  const authRequest = await env.OAUTH_PROVIDER.parseAuthRequest(request);
  const client = await env.OAUTH_PROVIDER.lookupClient(authRequest.clientId);
  if (!client) return page("Unknown app", "<p>This app isn't registered.</p>", 400);

  const state = randomId();
  const csrf = randomId();
  await env.OAUTH_KV.put(`auth:${state}`, JSON.stringify(authRequest), { expirationTtl: STATE_TTL_S });

  const name = client.clientName || "An MCP client";
  const redirectHost = new URL(authRequest.redirectUri).host;
  return page(
    "Connect to your Garmin data?",
    `<p><b>${esc(name)}</b> wants read-only access to your Garmin Connect data through this server.</p>
     <p>After you approve, you'll be sent back to <b>${esc(redirectHost)}</b>.</p>
     <form method="post" action="/authorize"><input type="hidden" name="state" value="${esc(state)}">
     <input type="hidden" name="csrf" value="${esc(csrf)}"><button type="submit">Sign in with GitHub and approve</button></form>`,
    200,
    { "Set-Cookie": setCookie(CSRF_COOKIE, csrf) },
  );
}

async function approve(request: Request, env: Env): Promise<Response> {
  const form = await request.formData();
  const state = String(form.get("state") ?? "");
  const csrf = String(form.get("csrf") ?? "");
  if (!csrf || csrf !== cookie(request, CSRF_COOKIE)) return page("Request expired", "<p>Start again from Claude.</p>", 400);
  if (!state || !(await env.OAUTH_KV.get(`auth:${state}`))) return page("Request expired", "<p>Start again from Claude.</p>", 400);

  const headers = new Headers({ Location: githubLogin(request, env, state) });
  headers.append("Set-Cookie", setCookie(STATE_COOKIE, state));
  headers.append("Set-Cookie", setCookie(CSRF_COOKIE, "", 0));
  return new Response(null, { status: 302, headers });
}

async function callback(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code") ?? "";
  // The state must match the browser that started the flow, and can be used only once.
  if (!state || state !== cookie(request, STATE_COOKIE)) return page("Sign-in failed", "<p>Start again from Claude.</p>", 400);
  const stored = await env.OAUTH_KV.get(`auth:${state}`);
  await env.OAUTH_KV.delete(`auth:${state}`);
  if (!stored || !code) return page("Sign-in failed", "<p>The request expired. Start again from Claude.</p>", 400);
  const pending = JSON.parse(stored) as AuthRequest | { app: true };

  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: new URL("/callback", request.url).href,
    }),
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
  if (!tokenJson.access_token) return page("Sign-in failed", "<p>GitHub didn't return a token.</p>", 502);

  const userRes = await fetch("https://api.github.com/user", {
    headers: { Authorization: `Bearer ${tokenJson.access_token}`, Accept: "application/vnd.github+json", "User-Agent": "garmin-mcp" },
  });
  const user = (await userRes.json().catch(() => ({}))) as { login?: string };
  if (!user.login || user.login.toLowerCase() !== allowedLogin(env)) {
    return page("Not allowed", "<p>This server only accepts its owner's GitHub account.</p>", 403);
  }

  // Sign-ins started by the phone app get a session cookie; the rest are MCP clients.
  if ("app" in pending) return startAppSession(env, user.login);

  const props: Props = { login: user.login };
  const { redirectTo } = await env.OAUTH_PROVIDER.completeAuthorization({
    request: pending,
    userId: user.login.toLowerCase(),
    metadata: { label: user.login },
    scope: pending.scope,
    props,
  });
  return new Response(null, { status: 302, headers: { Location: redirectTo, "Set-Cookie": setCookie(STATE_COOKIE, "", 0) } });
}

export const authHandler = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    try {
      if (pathname === "/authorize" && request.method === "GET") return await showConsent(request, env);
      if (pathname === "/authorize" && request.method === "POST") return await approve(request, env);
      if (pathname === "/callback" && request.method === "GET") return await callback(request, env);
      if (pathname === "/") return home(request, env);
      if (pathname.startsWith("/app/")) return await handleApp(request, env);
    } catch (err) {
      console.error("auth error", err);
      return page("Something went wrong", "<p>Start again from Claude.</p>", 400);
    }
    return new Response("Not found", { status: 404 });
  },
};
