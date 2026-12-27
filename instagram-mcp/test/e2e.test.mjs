// Runs the built Worker locally with GitHub and Instagram replaced by fakes. No network, no real account.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import { convertV4MiniflareOptions, Miniflare, Response } from "miniflare";

const ORIGIN = "https://ig.example";
let mf, access;
let login = "owner";
const IG = "17840000000000001"; // the account the Worker must use
const calls = [];
const containers = new Map();
let next = 1000;
let publishMode = "ok";
let polls = 0;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function outside(request) {
  const url = new URL(request.url);
  const params = Object.fromEntries(request.method === "POST" && url.host === "graph.facebook.com" ? new URLSearchParams(await request.text()) : url.searchParams);
  if (url.host === "github.com") return json({ access_token: "gh" });
  if (url.host === "api.github.com") return json({ login });
  assert.equal(url.host, "graph.facebook.com");
  assert.match(request.headers.get("Authorization") ?? "", /^Bearer /);
  const path = url.pathname.replace("/v27.0/", "");
  calls.push({ method: request.method, path, params });
  // The token also covers another account, listed first: it must never be used.
  if (path === "me/assigned_instagram_accounts") return json({ data: [{ id: "17840000000000002", username: "someone.else" }, { id: IG, username: "owner.ig" }] });
  if (path === IG) return json({ id: IG, username: "owner.ig", followers_count: 5 });
  if (path === `${IG}/media` && request.method === "POST") {
    if (params.caption === "bad") return json({ error: { message: "Bad media", code: 9004 } }, 400);
    const id = String(next++);
    containers.set(id, "FINISHED");
    return json({ id });
  }
  if (path === `${IG}/media`) return json({ data: [{ id: "1", media_product_type: "FEED", caption: "low" }, { id: "2", media_product_type: "FEED", caption: "high" }] });
  if (path === `${IG}/media_publish`) {
    if (publishMode === "silent") return json({ error: { message: "oops", code: 2 } }, 500);
    if (publishMode === "refuse") return json({ error: { message: "Not allowed", code: 10 } }, 403);
    containers.set(params.creation_id, "PUBLISHED");
    if (publishMode === "lost") return json({ error: { message: "oops", code: 2 } }, 500);
    return json({ id: "777" });
  }
  if (path.endsWith("/insights")) {
    const saved = path.startsWith("2/") ? 20 : 1;
    return json({ data: [{ name: "reach", values: [{ value: 1000 }] }, { name: "saved", values: [{ value: saved }] }, { name: "shares", values: [{ value: 0 }] }] });
  }
  if (path === "777") return json({ permalink: "https://www.instagram.com/p/x/" });
  if (containers.has(path)) {
    if (polls > 0) return polls--, json({ status_code: "IN_PROGRESS" });
    return json({ status_code: containers.get(path) });
  }
  return json({ error: { message: `unexpected ${path}`, code: 100 } }, 400);
}

const go = (path, init = {}) => mf.dispatchFetch(ORIGIN + path, { redirect: "manual", ...init });

async function signIn() {
  const redirect_uri = "https://claude.ai/api/mcp/auth_callback";
  const client = await (await go("/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_name: "Claude", redirect_uris: [redirect_uri], token_endpoint_auth_method: "none" }) })).json();
  const verifier = randomBytes(32).toString("base64url");
  const q = new URLSearchParams({ response_type: "code", client_id: client.client_id, redirect_uri, state: "s", scope: "", resource: `${ORIGIN}/mcp`, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" });
  const consent = await go(`/authorize?${q}`);
  const html = await consent.text();
  const field = (n) => html.match(new RegExp(`name="${n}" value="([^"]+)"`))[1];
  const approve = await go("/authorize", { method: "POST", headers: { Cookie: consent.headers.get("Set-Cookie").split(";")[0], "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ state: field("state"), csrf: field("csrf") }).toString() });
  const state = new URL(approve.headers.get("Location")).searchParams.get("state");
  const back = await go(`/callback?code=c&state=${state}`, { headers: { Cookie: `__Host-instagram_mcp_state=${state}` } });
  if (back.status !== 302) return back.status;
  const code = new URL(back.headers.get("Location")).searchParams.get("code");
  const token = await (await go("/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: client.client_id, redirect_uri, code_verifier: verifier, resource: `${ORIGIN}/mcp` }).toString() })).json();
  return token.access_token;
}

async function rpc(method, params) {
  const res = await go("/mcp", { method: "POST", headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  assert.equal(res.status, 200);
  return (await res.json()).result;
}
async function call(name, args = {}) {
  const r = await rpc("tools/call", { name, arguments: args });
  return r.isError ? { error: r.content[0].text } : JSON.parse(r.content[0].text);
}

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(500)]);
async function draft(caption, count = 2) {
  const up = await call("create_upload_link");
  for (let i = count; i >= 1; i--) assert.equal((await go(`${new URL(up.link).pathname}/${i}`, { method: "PUT", body: JPEG })).status, 200);
  return call("create_draft", { type: "CAROUSEL", caption, uploadId: up.uploadId });
}
const until = async (id, status, ms = 45_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 500))) {
    const p = (await call("list_queue")).find((x) => x.id === id);
    if (p.status === status) return p;
  }
  assert.fail(`never became ${status}`);
};
const published = () => calls.filter((c) => c.path === `${IG}/media_publish`).length;

before(async () => {
  mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, scriptPath: ".wrangler/test-build/index.js", compatibilityDate: "2026-11-01", compatibilityFlags: ["nodejs_compat"],
    kvNamespaces: ["OAUTH_KV"], durableObjects: { STUDIO: { className: "Studio", useSQLite: true } },
    bindings: { ALLOWED_GITHUB_LOGIN: "owner", INSTAGRAM_TOKEN: "secret", INSTAGRAM_USERNAME: "owner.ig", GITHUB_CLIENT_ID: "a", GITHUB_CLIENT_SECRET: "b", GRAPH_VERSION: "v27.0", PUBLIC_URL: ORIGIN },
    outboundService: outside,
  }));
  access = await signIn();
  assert.equal(typeof access, "string");
});
after(() => mf.dispose());

test("locked without a token and for other GitHub accounts", async () => {
  assert.equal((await go("/mcp", { method: "POST" })).status, 401);
  login = "stranger";
  assert.equal(await signIn(), 403);
  login = "owner";
});

test("upload: page, order, file checks, public address", async () => {
  const d = await draft("order", 3);
  assert.equal(d.status, "draft");
  assert.equal(d.media.length, 3);
  const file = await go(new URL(d.media[0].url).pathname);
  assert.equal(file.headers.get("Content-Type"), "image/jpeg");
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), JPEG);
  const up = await call("create_upload_link");
  const path = new URL(up.link).pathname;
  assert.equal((await go(path)).status, 200);
  assert.equal((await go(`${path}/1`, { method: "PUT", body: "<svg>" })).status, 415);
  assert.equal((await go(`${path}/11`, { method: "PUT", body: JPEG })).status, 400);
  assert.equal((await go(`/upload/${"0".repeat(64)}`)).status, 404);
});

test("publish a carousel once, in order, waiting while Instagram processes it", async () => {
  const d = await draft("Salut 🏃 & ăîșț");
  calls.length = 0;
  polls = 1;
  const p = await call("publish_now", { id: d.id });
  assert.equal(p.status, "published");
  assert.equal(p.permalink, "https://www.instagram.com/p/x/");
  const created = calls.filter((c) => c.path === `${IG}/media`);
  assert.deepEqual(created.slice(0, 2).map((c) => c.params.image_url), d.media.map((m) => m.url));
  assert.equal(created[2].params.caption, "Salut 🏃 & ăîșț");
  assert.equal(created[2].params.children.split(",").length, 2);
  assert.equal(published(), 1);
  assert.match((await call("publish_now", { id: d.id })).error, /already published/);
  assert.equal(published(), 1);
});

test("schedule, move and cancel; nothing goes out early", async () => {
  const d = await draft("later");
  calls.length = 0;
  const at = (min) => new Date(Date.now() + min * 60_000).toISOString();
  assert.match((await call("schedule_post", { id: d.id, publishAt: at(-5) })).error, /minute from now/);
  assert.match((await call("schedule_post", { id: d.id, publishAt: "2027-01-01T10:00:00" })).error, /publishAt/);
  assert.equal((await call("schedule_post", { id: d.id, publishAt: at(60) })).status, "scheduled");
  assert.equal((await call("schedule_post", { id: d.id, publishAt: at(120) })).status, "scheduled");
  assert.equal((await call("cancel_post", { id: d.id })).status, "cancelled");
  assert.match((await call("publish_now", { id: d.id })).error, /already cancelled/);
  assert.equal(calls.length, 0);
});

test("the alarm publishes a scheduled post by itself", async () => {
  const d = await draft("alarm");
  calls.length = 0;
  const ns = await mf.getDurableObjectNamespace("STUDIO");
  await ns.get(ns.idFromName("main")).schedule(d.id, Date.now() + 2000);
  assert.equal(published(), 0);
  await until(d.id, "published", 10_000);
  assert.equal(published(), 1);
});

test("a lost answer from Instagram never causes a second post", async () => {
  const d = await draft("lost");
  calls.length = 0;
  publishMode = "lost";
  await call("publish_now", { id: d.id });
  await until(d.id, "published");
  publishMode = "ok";
  assert.equal(published(), 1);
});

test("without confirmation it asks for a manual check instead of posting again", { timeout: 240_000 }, async () => {
  const d = await draft("silent");
  calls.length = 0;
  publishMode = "silent";
  await call("publish_now", { id: d.id });
  const p = await until(d.id, "failed", 220_000);
  publishMode = "ok";
  assert.match(p.error, /may already be live/);
  assert.equal(published(), 1);
});

test("a refused publish is reported as failed", async () => {
  publishMode = "refuse";
  const p = await call("publish_now", { id: (await draft("refused")).id });
  publishMode = "ok";
  assert.equal(p.status, "failed");
  assert.doesNotMatch(p.error, /may already be live/);
});

test("a rejected post is reported as failed", async () => {
  const p = await call("publish_now", { id: (await draft("bad")).id });
  assert.equal(p.status, "failed");
  assert.match(p.error, /Bad media/);
});

test("draft rules", async () => {
  const media = Array.from({ length: 2 }, (_, i) => ({ url: `https://x.example/${i}.jpg`, kind: "image" }));
  assert.match((await call("create_draft", { type: "CAROUSEL", media: media.slice(1) })).error, /2 to 10/);
  assert.match((await call("create_draft", { type: "REEL", media: media.slice(1) })).error, /video/);
  assert.match((await call("create_draft", { type: "IMAGE", media: media.slice(1), caption: "#a ".repeat(31) })).error, /30 hashtags/);
});

test("content report ranks by saves and shares per 1000 reached", async () => {
  const r = await call("get_content_report");
  assert.deepEqual(r.map((x) => x.caption), ["high", "low"]);
  assert.equal(r[0].insights.saved_per_1000_reach, 20);
});

test("uses only the configured account and looks up its ID once", async () => {
  await call("get_profile");
  calls.length = 0;
  assert.equal((await call("get_profile")).username, "owner.ig");
  assert.deepEqual(calls.map((c) => c.path), [IG]);
});
