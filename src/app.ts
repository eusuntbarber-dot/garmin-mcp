import type { Env } from "./env";
import { allowedLogin } from "./env";
import { garminGet, GarminError } from "./garmin";
import { daySpan, MAX_CHUNK_DAYS } from "./ranges";
import { cookie, githubLogin, page, randomId, setCookie, STATE_COOKIE, STATE_TTL_S } from "./web";

// The phone app at /app/. Its files are static (public/app); this is its login and its data API.
// Only the GitHub account in ALLOWED_GITHUB_LOGIN gets a session, and it is checked on every request.
// Garmin data is not stored on the server: the app keeps its own copy on the phone.

const SESSION_COOKIE = "__Host-garmin_app";
const SESSION_TTL_S = 90 * 24 * 60 * 60;
const MAX_ACTIVITIES = 50; // per request, so each one stays within the free plan's CPU limit

const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers },
  });

async function sessionKey(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return "appsess:" + [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function startAppSession(env: Env, login: string): Promise<Response> {
  const token = randomId();
  await env.OAUTH_KV.put(await sessionKey(token), login.toLowerCase(), { expirationTtl: SESSION_TTL_S });
  const headers = new Headers({ Location: "/app/" });
  headers.append("Set-Cookie", setCookie(SESSION_COOKIE, token, SESSION_TTL_S));
  headers.append("Set-Cookie", setCookie(STATE_COOKIE, "", 0));
  return new Response(null, { status: 302, headers });
}

async function signedIn(request: Request, env: Env): Promise<boolean> {
  const token = cookie(request, SESSION_COOKIE);
  const owner = allowedLogin(env);
  return !!token && !!owner && (await env.OAUTH_KV.get(await sessionKey(token))) === owner;
}

async function login(request: Request, env: Env): Promise<Response> {
  if (!allowedLogin(env)) return page("Not set up", "<p>Set the <code>ALLOWED_GITHUB_LOGIN</code> secret first.</p>", 500);
  const state = randomId();
  await env.OAUTH_KV.put(`auth:${state}`, JSON.stringify({ app: true }), { expirationTtl: STATE_TTL_S });
  return new Response(null, { status: 302, headers: { Location: githubLogin(request, env, state), "Set-Cookie": setCookie(STATE_COOKIE, state) } });
}

/* ---------- Garmin's answers, reduced to what the app draws ---------- */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = any;
const num = (v: unknown, digits = 0) => (typeof v === "number" && Number.isFinite(v) ? Number(v.toFixed(digits)) : null);
const list = (v: Raw, key?: string): Raw[] => (Array.isArray(v) ? v : key && Array.isArray(v?.[key]) ? v[key] : []);

export function compactDays(summaries: Raw, sleep: Raw, hrv: Raw) {
  const days = new Map<string, Record<string, unknown>>();
  const day = (d: string) => days.get(d) ?? days.set(d, { d }).get(d)!;
  for (const x of list(summaries, "data")) {
    Object.assign(day(x.calendarDate), {
      steps: num(x.movement?.steps?.value),
      rhr: num(x.heartRate?.restingValue),
      stress: num(x.stress?.avgLevel),
      bb: num(x.bodyBattery?.maxValue),
      sync: x.wellnessChronology?.endTimestampLocal?.slice(0, 16) ?? null,
    });
  }
  for (const x of list(sleep)) {
    Object.assign(day(x.calendarDate), {
      sleep: num(x.sleepTimeSeconds),
      score: num(x.sleepScores?.overall?.value),
      need: num(x.sleepNeed?.actual),
      deep: num(x.deepSleepSeconds),
      rem: num(x.remSleepSeconds),
    });
  }
  for (const x of list(hrv, "hrvSummaries")) {
    Object.assign(day(x.calendarDate), {
      hrv: num(x.lastNightAvg),
      hrvWeek: num(x.weeklyAvg),
      hrvLow: num(x.baseline?.balancedLow),
      hrvHigh: num(x.baseline?.balancedUpper),
    });
  }
  return [...days.values()].sort((a, b) => String(a.d).localeCompare(String(b.d)));
}

export function compactActivities(raw: Raw) {
  return list(raw).map((a) => ({
    id: a.activityId,
    d: String(a.startTimeLocal).slice(0, 10),
    t: String(a.startTimeLocal).slice(11, 16),
    type: a.activityType?.typeKey ?? "other",
    name: a.activityName ?? "",
    s: num(a.duration),
    m: num(a.distance),
    hr: num(a.averageHR),
    up: num(a.elevationGain),
    load: num(a.activityTrainingLoad),
    z: [1, 2, 3, 4, 5].map((i) => num(a[`hrTimeInZone_${i}`]) ?? 0),
    ex: list(a.summarizedExerciseSets).map((e) => [e.category, e.subCategory ?? "", num(e.sets) ?? 0, num(e.reps) ?? 0]),
  }));
}

const isDate = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

async function days(env: Env, startDate: string, endDate: string): Promise<Response> {
  const parts = await Promise.allSettled([
    garminGet(env, "/usersummary-service/v2/dailysummaries", { startDate, endDate }),
    garminGet(env, "/sleep-service/sleep/dailySleepSummariesByDate", { startDate, endDate }),
    garminGet(env, `/hrv-service/hrv/daily/${startDate}/${endDate}`),
  ]);
  const failed = parts.filter((p) => p.status === "rejected");
  if (failed.length === parts.length) throw failed[0].reason;
  const [summaries, sleep, hrv] = parts.map((p) => (p.status === "fulfilled" ? p.value : null));
  return json({ days: compactDays(summaries, sleep, hrv), partial: failed.length > 0 });
}

async function activities(env: Env, startDate: string, endDate: string, start: number): Promise<Response> {
  const raw = await garminGet(env, "/activitylist-service/activities/search/activities", { startDate, endDate, start, limit: MAX_ACTIVITIES });
  const rows = compactActivities(raw);
  return json({ activities: rows, next: rows.length === MAX_ACTIVITIES ? start + rows.length : null });
}

export async function handleApp(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === "/app/login" && request.method === "GET") return login(request, env);

  if (url.pathname === "/app/logout" && request.method === "POST") {
    if (request.headers.get("Origin") !== url.origin) return json({ error: "forbidden" }, 403);
    const token = cookie(request, SESSION_COOKIE);
    if (token) await env.OAUTH_KV.delete(await sessionKey(token));
    return json({ ok: true }, 200, { "Set-Cookie": setCookie(SESSION_COOKIE, "", 0) });
  }

  if (!url.pathname.startsWith("/app/api/") || request.method !== "GET") return new Response("Not found", { status: 404 });
  if (!(await signedIn(request, env))) return json({ error: "signed_out" }, 401);

  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (!isDate(from) || !isDate(to) || daySpan(from, to) < 1) return json({ error: "bad_range" }, 400);
  try {
    if (url.pathname === "/app/api/days") {
      if (daySpan(from, to) > MAX_CHUNK_DAYS) return json({ error: "bad_range" }, 400);
      return await days(env, from, to);
    }
    if (url.pathname === "/app/api/activities") {
      const start = Number(url.searchParams.get("start") ?? 0);
      if (!Number.isInteger(start) || start < 0 || start > 5000) return json({ error: "bad_range" }, 400);
      return await activities(env, from, to, start);
    }
  } catch (err) {
    console.error("app api error", err);
    // An expired Garmin key must not look like an expired app session.
    return json({ error: err instanceof GarminError && [401, 403].includes(err.status) ? "garmin_key" : "garmin" }, 502);
  }
  return new Response("Not found", { status: 404 });
}
