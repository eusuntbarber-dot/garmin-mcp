"use strict";
{
/* ---------- helpers ---------- */
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const p2 = (n) => String(n).padStart(2, "0");
const local = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const ms = (d) => Date.parse(d + "T00:00:00Z");
const add = (d, n) => new Date(ms(d) + n * 864e5).toISOString().slice(0, 10);
const gap = (a, b) => Math.round((ms(b) - ms(a)) / 864e5);
const dow = (d) => (new Date(ms(d)).getUTCDay() + 6) % 7;
const monday = (d) => add(d, -dow(d));
const sum = (a) => a.reduce((x, y) => x + (y || 0), 0);
const avg = (a) => { const v = a.filter((x) => x != null); return v.length ? sum(v) / v.length : null; };
const WD = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const WDF = ["понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье"];
const MG = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const MN = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const dm = (d) => `${+d.slice(8)} ${MG[+d.slice(5, 7) - 1]}`;
const rel = (d) => !d ? "Без даты" : d === today ? "Сегодня" : d === add(today, 1) ? "Завтра" : d === add(today, -1) ? "Вчера" : `${WD[dow(d)]}, ${dm(d)}`;
const hm = (s) => { const m = Math.round(s / 60); return `${Math.floor(m / 60)} ч ${m % 60} мин`; };
const num = (v, d = 1) => v.toLocaleString("ru-RU", { maximumFractionDigits: d });
const plural = (n, a, b, c) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? b : c}`;
const PATHS = {
  today: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  content: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m10 9 5 3-5 3z"/>',
  training: '<path d="M3 17h11l6 2v-3l-5-3-3-5-3 2-1-2-5 3z"/>',
  health: '<path d="M12 20S4 15 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z"/>',
  look: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', left: '<path d="m14 6-6 6 6 6"/>', right: '<path d="m10 6 6 6-6 6"/>', undo: '<path d="M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3"/>', refresh: '<path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6"/>',
};
const ic = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${PATHS[n]}</svg>`;

/* ---------- state ---------- */
const STATUS = ["Идея", "Снято", "Смонтировано", "Готово", "Опубликовано"];
const RUBRICS = [["Барбер × бег/юмор", 50, "около"], ["Сообщество", 30, "около"], ["Тренировки/гаджеты", 20, "до"]];
const SPORT = { run: "Бег", gym: "Зал", ride: "Вело", other: "Другое" };
const LOOKS = { night: "Ночь", sakura: "Сакура", sky: "Небо", aurora: "Сияние", fire: "Закат" };
const VIEWS = { today: "Сегодня", calendar: "Календарь", content: "Контент", training: "Тренировки", health: "Здоровье", look: "Настройка" };
const LINKS = [["Instagram", "https://www.instagram.com/run.with.sasha/"], ["Garmin", "https://connect.garmin.com/app/home"], ["Strava", "https://www.strava.com/dashboard"], ["Metricool", "https://app.metricool.com/"], ["Календарь", "https://calendar.google.com/"], ["Claude", "https://claude.ai/"]];
let today = local(), sel = today, view = "today", month = today.slice(0, 7), query = "";
let db = null, mcp = null, items = [], days = {}, conf = {}, itemsOk = false, daysOk = false, confOk = false, dbErr = "";
const G = { days: {}, acts: [], from: null, state: "wait", at: null, partial: false };
const C = { events: [], ranges: new Set(), state: "off", msg: "" };
const show = { post: true, workout: true, google: true, task: true };
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

/* ---------- illustration: Tampa above Brasov ---------- */
const SC = {
  night: { sky: ["#141b52", "#6a4bb0"], orb: "#fff3d0", far: "#5a4aa5", mid: "#3a3182", hill: "#241f5c", town: "#15123c", win: "#ffd76a", stars: 1 },
  sakura: { sky: ["#3f86d6", "#bfe0f7"], orb: "#fff6cf", far: "#8fb7e3", mid: "#6a93c9", hill: "#4b6f9c", town: "#8d3d55", win: "#ffe3b0", bloom: 1 },
  sky: { sky: ["#2d6ec4", "#a9d6f7"], orb: "#ffe27a", far: "#86b6e6", mid: "#4f8fc4", hill: "#2c6b62", town: "#1b4a63", win: "#ffdf8a", cloud: 1 },
  aurora: { sky: ["#07182f", "#14584f"], orb: "#e9fff4", far: "#1c5f62", mid: "#12474b", hill: "#0c3336", town: "#06201f", win: "#a5f7bd", stars: 1, aurora: 1 },
  fire: { sky: ["#3a1a3f", "#ff9a4d"], orb: "#ffe0a0", far: "#a14d4a", mid: "#6f2f38", hill: "#431b25", town: "#250e14", win: "#ffc067" },
};
let sceneN = 0;
function scene(k) {
  const s = SC[k] || SC.night, g = "g" + ++sceneN;
  const stars = s.stars ? Array.from({ length: 46 }, (_, i) => `<circle cx="${(i * 263) % 1200}" cy="${(i * 97) % 200}" r="${i % 5 ? 1.1 : 2}" fill="#fff" opacity="${0.45 + (i % 4) * 0.15}"/>`).join("") : "";
  let town = "", x = 430;
  for (let i = 0; x < 1210; i++) {
    const w = 44 + (i * 17) % 30, h = 34 + (i * 23) % 30, y = 420 - h;
    town += `<path d="M${x} 420V${y}l${w / 2} -${20 + i % 3 * 5} ${w / 2} ${20 + i % 3 * 5}V420z"/>`;
    if (i % 4 !== 1) town += `<rect x="${x + 10}" y="${y + 8}" width="6" height="9" fill="${s.win}"/>`;
    if (i % 3) town += `<rect x="${x + w - 18}" y="${y + 8}" width="6" height="9" fill="${s.win}"/>`;
    x += w - 2;
  }
  const church = `<path d="M700 420V318h20V284l17 -44 17 44v34l108 0 22 44v58z"/><path d="M754 318l12-34h86l14 34z"/><rect x="733" y="292" width="8" height="15" rx="4" fill="${s.win}"/>` + [772, 796, 820, 844].map((a) => `<rect x="${a}" y="338" width="8" height="28" rx="4" fill="${s.win}"/>`).join("");
  const bloom = s.bloom ? `<path d="M1210 20C1090 50 1010 40 900 96M1060 44c-30 40-50 60-96 80M1130 36c0 50-20 80-50 112" fill="none" stroke="#5b2c2f" stroke-width="13" stroke-linecap="round"/>` + Array.from({ length: 62 }, (_, i) => { const t = (i * 37 % 62) / 62, bx = 885 + t * 330 + (i % 5) * 9, by = 105 - t * 78 + ((i * 29) % 82) - 26, r = 11 + i % 4 * 3; return `<circle cx="${bx}" cy="${by}" r="${r}" fill="${["#ffb3cb", "#ff94b6", "#ffd3e0"][i % 3]}"/><circle cx="${bx}" cy="${by}" r="3" fill="#d84a7b"/>`; }).join("") : "";
  const aur = s.aurora ? `<path d="M380 120C560 20 700 190 900 70s240 20 320-30v110C1080 130 1000 230 860 190S560 130 380 230z" fill="#5ff0b0" opacity=".3"/><path d="M500 90c160-60 260 90 420 10s200 0 290-60v60c-120 60-200 100-320 90S620 90 500 150z" fill="#a5f7bd" opacity=".28"/>` : "";
  const cloud = s.cloud ? [[520, 90, 1], [1010, 150, 0.8]].map(([a, b, z]) => `<path transform="translate(${a} ${b}) scale(${z})" d="M0 40a22 22 0 0 1 20-34 34 34 0 0 1 62-6 26 26 0 0 1 42 18 16 16 0 0 1 0 22z" fill="#fff" opacity=".85"/>`).join("") : "";
  return `<svg viewBox="0 0 1200 420" preserveAspectRatio="xMaxYMax slice"><defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${s.sky[0]}"/><stop offset="1" stop-color="${s.sky[1]}"/></linearGradient></defs><rect width="1200" height="420" fill="url(#${g})"/>${stars}${aur}<circle cx="702" cy="152" r="38" fill="${s.orb}"/>${cloud}
  <path d="M0 300L150 210l90 50 150-110 110 90 120-130 90 80 130-120 120 110 100-60 140 100v260H0z" fill="${s.far}"/><path d="M620 110L648 141 632 138 618 150 602 138 584 149zM830 70L868 105 848 102 830 116 812 100 792 108z" fill="#fff" opacity=".8"/>
  <path d="M0 340c140-70 260-40 380-20s200-60 340-40 260-50 480 10v140H0z" fill="${s.mid}"/>
  <path d="M420 420C560 330 660 214 840 196c150-14 250 70 380 110v120z" fill="${s.hill}"/>
  <text x="872" y="226" text-anchor="middle" font-family="Onest,Arial,sans-serif" font-weight="600" font-size="30" letter-spacing="7" fill="#fff">BRASOV</text>
  <g fill="${s.town}">${town}${church}</g>${bloom}</svg>`;
}
const sun = (good) => `<svg class="sun" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54" fill="${good ? "#ffd75e" : "#f0a184"}"/><path d="M60 114A54 54 0 0 0 60 6a62 62 0 0 1 0 108z" fill="#fff" opacity=".18"/><g fill="none" stroke="#6b3a1e" stroke-width="4" stroke-linecap="round"><path d="M36 54q7 7 14 0M70 54q7 7 14 0"/><path d="${good ? "M48 74q12 13 24 0" : "M50 80q10-6 20 0"}"/></g><circle cx="33" cy="70" r="6" fill="#ff8d6b" opacity=".6"/><circle cx="87" cy="70" r="6" fill="#ff8d6b" opacity=".6"/></svg>`;
const cup = (full) => `<svg viewBox="0 0 36 46" aria-hidden="true"><path d="M4 3h28l-4 40H8z" fill="var(--soft)" stroke="var(--line)" stroke-width="2"/>${full ? '<path d="M5.5 12h25L27.500 41.500h-19z" fill="#3aa5f2"/><path d="M5.500 12h25l-.5 5h-24z" fill="#9ddcff"/>' : ""}</svg>`;

/* ---------- Garmin ---------- */
const kindOf = (t) => /running/.test(t) ? "run" : t === "strength_training" ? "gym" : /cycling|biking|ride/.test(t) ? "ride" : "other";
function parsed(r) {
  let p = r.payload;
  if (typeof p === "string") { try { p = JSON.parse(p); } catch { throw { code: "bad_answer", message: p.slice(0, 160) }; } }
  return p;
}
const call = async (server, tool, input, fresh) => parsed(await mcp.callTool(server, tool, input, { cache: fresh ? { refresh: true } : { staleTime: 6e5, gcTime: 6e5 } }));
const GS = "Garmin connect";
function why(e, s) {
  const c = e?.code;
  if (c === "needs_reauth") return `Войди в «${s}» заново: claude.ai, настройки, коннекторы.`;
  if (c === "server_not_connected" || c === "server_not_found") return `«${s}» ещё не подключён в Claude: настройки, коннекторы.`;
  if (c === "not_in_manifest" || c === "consent_required" || c === "approval_required") return `Разреши этой странице доступ к «${s}» и обнови данные.`;
  return `«${s}» не ответил. Попробуй обновить чуть позже.`;
}
function addDays(sm, sl, hv) {
  const day = (d) => (G.days[d] ||= {});
  for (const x of sm?.data || []) Object.assign(day(x.calendarDate), { steps: x.movement?.steps?.value, rhr: x.heartRate?.restingValue, stress: x.stress?.avgLevel, bb: x.bodyBattery?.maxValue, bbNow: x.bodyBattery?.latestValue });
  for (const x of Array.isArray(sl) ? sl : []) Object.assign(day(x.calendarDate), { sleep: x.sleepTimeSeconds, score: x.sleepScores?.overall?.value });
  for (const x of hv?.hrvSummaries || []) Object.assign(day(x.calendarDate), { hrv: x.lastNightAvg, hrvW: x.weeklyAvg, lo: x.baseline?.balancedLow, hi: x.baseline?.balancedUpper });
}
async function activities(from, to, fresh) {
  const out = [];
  for (let start = 0; start < 300; start += 30) {
    const rows = await call(GS, "search_activities", { startDate: from, endDate: to, limit: 30, start }, fresh);
    if (!Array.isArray(rows)) break;
    for (const a of rows) {
      const t = a.activityType?.typeKey || "";
      if (t === "meditation" || t === "stop_watch") continue; // saunas and stopwatch files are not training
      out.push({ id: a.activityId, d: String(a.startTimeLocal).slice(0, 10), t: String(a.startTimeLocal).slice(11, 16), kind: kindOf(t), name: a.activityName || "", s: a.duration || 0, m: a.distance || 0, hr: a.averageHR, up: a.elevationGain, load: a.activityTrainingLoad, z: [1, 2, 3, 4, 5].map((i) => a["hrTimeInZone_" + i] || 0) });
    }
    if (rows.length < 30) break;
  }
  return out;
}
function keepActs(rows) {
  const min = (a) => +a.t.slice(0, 2) * 60 + +a.t.slice(3);
  const m = new Map([...G.acts, ...rows].map((a) => [a.id, a]));
  const list = [];
  // One gym session recorded by two devices counts once.
  for (const a of [...m.values()].sort((x, y) => (x.d + x.t).localeCompare(y.d + y.t))) if (!(a.kind === "gym" && list.some((x) => x.kind === "gym" && x.d === a.d && Math.abs(min(x) - min(a)) <= 30))) list.push(a);
  G.acts = list;
}
let busy = false;
async function loadGarmin(fresh) {
  if (!mcp) { G.state = "error"; G.msg = "Данные Garmin видны, когда страница открыта в Claude под твоим аккаунтом."; return render(); }
  if (busy) return;
  busy = true;
  if (!G.at) G.state = "wait";
  const d = (n) => add(today, n);
  try {
    // One call first: it may ask for permission. The rest follow together.
    addDays(await call(GS, "get_daily_summaries", { startDate: d(-13), endDate: today }, fresh));
    const r = await Promise.allSettled([
      call(GS, "get_sleep_summaries", { startDate: d(-13), endDate: today }, fresh).then((x) => addDays(null, x)),
      call(GS, "get_hrv_summaries", { startDate: d(-27), endDate: today }, fresh).then((x) => addDays(null, null, x)),
      activities(d(-41), today, fresh).then((x) => { G.acts = G.acts.filter((a) => a.d < d(-41)); keepActs(x); if (!G.from || G.from > d(-41)) G.from = d(-41); }),
      call(GS, "get_daily_summaries", { startDate: d(-27), endDate: d(-14) }, fresh).then((x) => addDays(x)),
    ]);
    G.partial = r.some((x) => x.status === "rejected");
    G.state = "ok"; G.at = new Date();
  } catch (e) { if (!G.at) G.state = "error"; G.msg = why(e, "Garmin"); if (G.at) toast(G.msg); }
  busy = false;
  render();
}
async function olderActs(from) {
  if (!mcp || !G.from || from >= G.from) return;
  const to = add(G.from, -1), was = G.from;
  G.from = from;
  try { keepActs(await activities(from, to)); } catch (e) { G.from = was; toast(why(e, "Garmin")); }
  render();
}
/** Same rules as the phone app: Garmin's own HRV range, resting pulse, sleep, week load against the usual week. */
function verdict() {
  const t = G.days[today] || {}, S = [], last = (k, n, f = 0) => Array.from({ length: n }, (_, i) => G.days[add(today, -i - f)]?.[k]).filter((v) => v != null);
  if (t.hrvW != null && t.lo != null) S.push(["HRV за 7 дней", `${t.hrvW} мс`, `норма Garmin ${t.lo}–${t.hi}`, t.hrvW < t.lo ? "bad" : "ok"]);
  const rb = avg(last("rhr", 27, 1));
  if (t.rhr != null && rb != null) S.push(["Пульс покоя", t.rhr, `обычно ${Math.round(rb)}`, t.rhr - rb >= 5 ? "bad" : "ok"]);
  if (t.sleep != null) S.push(["Сон", hm(t.sleep), t.score != null ? `оценка ${t.score} из 100` : "прошлая ночь", avg(last("sleep", 3)) < 25200 || (t.score != null && t.score < 60) ? "bad" : "ok"]);
  const rec = S.length, load = (a, b) => sum(G.acts.filter((x) => { const g = gap(x.d, today); return g >= a && g <= b; }).map((x) => x.load)), usual = load(7, 34) / 4;
  let r = null;
  if (usual > 0) { r = load(0, 6) / usual; S.push(["Нагрузка за 7 дней", `${Math.round(r * 100)}%`, "от обычной недели", r > 1.3 ? "bad" : r < 0.8 ? "low" : "ok"]); }
  const bad = S.filter((s) => s[3] === "bad").length;
  const v = rec < 2 ? ["Мало данных за сегодня", "Синхронизируй часы с Garmin Connect и обнови."]
    : bad >= 3 || (r > 1.5 && bad >= 2) ? ["Сегодня отдых", "Несколько сигналов сразу хуже нормы. Прогулка или мобильность, без бега."]
    : bad ? ["Только легко", "40–50 минут легко, зоны 1–2. Без интервалов и темпа."]
    : r != null && r < 0.8 ? ["Можно добавить", "Восстановление в норме, нагрузки мало. Объём поднимай постепенно."]
    : ["Готов к работе", "Восстановление и нагрузка в норме. Можно ключевую тренировку."];
  return { title: v[0], text: v[1], S };
}

/* ---------- Google Calendar ---------- */
const CS = "Google Calendar";
const calTools = {};
/** The connector's own description of a tool, so the page never guesses the names of its fields. */
async function calTool(name) {
  if (calTools[name]) return calTools[name];
  let t;
  try { t = await mcp.describeTool(CS, name); }
  catch { await mcp.callTool(CS, "list_events", {}); t = await mcp.describeTool(CS, name); } // the first call asks for permission
  return (calTools[name] = { props: t.inputSchema?.properties || {}, need: t.inputSchema?.required || [] });
}
const offsetIso = (d) => { const o = -d.getTimezoneOffset(), a = Math.abs(o); return `${local(d)}T${p2(d.getHours())}:${p2(d.getMinutes())}:00${o < 0 ? "-" : "+"}${p2(Math.floor(a / 60))}:${p2(a % 60)}`; };
async function calWrite(name, x) {
  const { props, need } = await calTool(name), pick = (...n) => n.find((k) => k in props), input = {};
  const put = (v, ...n) => { const k = pick(...n); if (k && v) input[k] = v; return !!k; };
  let ok = true;
  if (name !== "create_event") ok = put(x.gid, "eventId", "event_id", "id");
  if (name !== "delete_event") {
    const a = new Date(`${x.date}T${x.time}:00`), b = new Date(+a + (+x.dur || 60) * 6e4), zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    ok = put(x.title, "summary", "title") && ok;
    for (const [d, flat, nest] of [[a, ["startTime", "start_time", "startDateTime"], "start"], [b, ["endTime", "end_time", "endDateTime"], "end"]]) {
      if (pick(...flat)) put(offsetIso(d), ...flat);
      else if (nest in props) input[nest] = props[nest].type === "string" ? offsetIso(d) : { dateTime: offsetIso(d), timeZone: zone };
      else ok = false;
    }
    put(zone, "timeZone", "time_zone");
    put(x.kind === "post" ? [x.format, x.partner, x.hook, x.shoot && "Снять: " + x.shoot].filter(Boolean).join("\n") : x.note, "description");
  }
  for (const k of ["calendarId", "calendar_id"]) if (need.includes(k)) input[k] = "primary";
  // Nothing is sent unless every field the connector requires is filled.
  if (!ok || need.some((k) => !(k in input))) throw { code: "schema" };
  return parsed(await mcp.callTool(CS, name, input, { cache: false }));
}
const calWhy = (e) => e?.code === "schema" ? "Google Календарь ждёт другой формат, ничего не отправлено. Напиши Claude, он поправит."
  : ["server_unavailable", "upstream_error", "cancelled", "response_too_large", "bad_answer"].includes(e?.code) ? "Google не подтвердил запись. Проверь календарь, прежде чем повторять."
  : e?.code === "tool_error" ? `Google не принял изменение: ${String(e.message || "").slice(0, 120)}` : why(e, CS);
const syncing = new Set();
/** Makes Google match one plan entry. `on` is whether the entry should be there. */
async function sync(x, on) {
  if (!on && !x.gid) return true;
  if (!mcp) { toast("Сохранено в планере. Google Календарь работает, когда страница открыта в Claude."); return false; }
  if (x.gid === "unknown") { toast("Это событие измени в самом Google Календаре: он не сообщил его номер."); return false; }
  if (on && !(x.date && x.time)) { toast("В планере сохранено. Для Google Календаря нужны дата и время."); return false; }
  if (syncing.has(x.id)) { toast("Ещё отправляю прошлое изменение в Google."); return false; }
  syncing.add(x.id);
  try {
    if (!on) {
      await calWrite("delete_event", x);
      C.events = C.events.filter((e) => e.id !== x.gid);
      if (items.some((i) => i.id === x.id)) await patch(x.id, { gid: "" });
      toast("Убрано из Google Календаря");
    } else if (x.gid) { await calWrite("update_event", x); toast("Обновлено в Google Календаре"); }
    else {
      const p = await calWrite("create_event", x), gid = p?.id || p?.event?.id || p?.eventId || "unknown";
      if (!(await patch(x.id, { gid }))) toast("Событие в Google создано, но планер это не запомнил. Не отправляй его второй раз.");
      else toast("Добавлено в Google Календарь");
    }
    if (!conf.gcal && confOk) { saveConf({ gcal: true }); range(); }
    return true;
  } catch (e) { toast("В планере сохранено. " + calWhy(e)); return false; }
  finally { syncing.delete(x.id); }
}
async function move(x, k, v) {
  if (!(await patch(x.id, { [k]: v }))) return false;
  const now = items.find((i) => i.id === x.id) || x;
  if (k === "date" && now.gid) await sync({ ...now, date: v }, true);
  return true;
}
async function loadCal(from, to, ask, fresh) {
  const key = from + to;
  if (!mcp || (!conf.gcal && !ask) || (C.ranges.has(key) && !fresh)) return;
  C.ranges.add(key);
  if (C.state !== "ok") C.state = "wait";
  try {
    const props = (await calTool("list_events")).props;
    const pick = (...n) => n.find((k) => k in props);
    const a = pick("startTime", "timeMin", "time_min", "start_time"), b = pick("endTime", "timeMax", "time_max", "end_time");
    if (!a || !b) throw { code: "schema" };
    const iso = (d) => new Date(d + "T00:00:00").toISOString();
    const input = { [a]: iso(from), [b]: iso(add(to, 1)) }, size = pick("pageSize", "maxResults", "max_results"), tok = pick("pageToken", "page_token"), tz = pick("timeZone", "time_zone");
    if (size) input[size] = 100;
    if (tz) input[tz] = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const got = [];
    for (let i = 0, next; i < 5; i++) {
      const p = await call(CS, "list_events", next ? { ...input, [tok]: next } : input, fresh);
      got.push(...(Array.isArray(p) ? p : p?.events || p?.items || []));
      next = p?.nextPageToken;
      if (!next || !tok) break;
    }
    const rows = [];
    for (const e of got) {
      const s = e.start?.dateTime || e.start?.date || e.startTime || e.start, f = e.end?.dateTime || e.end?.date || e.endTime || e.end;
      if (typeof s !== "string" || e.status === "cancelled") continue;
      const all = /^\d{4}-\d\d-\d\d$/.test(s), sd = all ? s : local(new Date(s)), t = (x) => { const d = new Date(x); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
      const last = all && typeof f === "string" ? add(f.slice(0, 10), -1) : sd;
      for (let d = sd, n = 0; d <= (last < sd ? sd : last) && n < 62; d = add(d, 1), n++) rows.push({ id: e.id, key: `${e.id || e.summary}|${s}|${d}`, d, time: all ? "" : t(s), end: all || typeof f !== "string" ? "" : t(f), title: e.summary || "Без названия", href: /^https:\/\//.test(e.htmlLink || "") ? e.htmlLink : "" });
    }
    C.events = [...new Map([...C.events.filter((e) => e.d < from || e.d > to), ...rows].map((e) => [e.key, e])).values()];
    C.state = "ok";
    if (!conf.gcal && confOk) saveConf({ gcal: true });
  } catch (e) { C.ranges.delete(key); C.state = "error"; C.msg = e?.code === "schema" ? "Календарь ответил в незнакомом формате. Напиши Claude, он поправит." : why(e, CS); if (ask) toast(C.msg); }
  render();
}

/* ---------- saving ---------- */
const chain = {};
function write(path, fn) {
  if (!db) { toast("План сейчас недоступен: открой страницу в Claude."); return Promise.resolve(false); }
  return (chain[path] = (chain[path] || Promise.resolve()).then(() => fn(db.doc(path))).then(() => true, (e) => { toast(e?.code === "quota_exceeded" ? "Хранилище заполнено, запись не сохранилась." : "Не сохранилось. Проверь связь и повтори."); return false; }));
}
const newItem = async (x) => { if (!db) return write("items/x"); const r = db.collection("items").doc(); return (await write(r.path, (d) => d.set(x))) && r.id; };
const patch = (id, x) => write("items/" + id, (d) => d.update(x));
function setDay(d, x) {
  if (!daysOk) return toast("Ещё загружаю, секунду.");
  days[d] = { ...days[d], ...x };
  const body = { ...days[d] };
  render();
  write("days/" + d, (r) => r.set(body));
}
function saveConf(x) {
  Object.assign(conf, x);
  if (x.look) { store.set("look", x.look); paint(); }
  if (confOk) { const body = { ...conf }; write("settings/main", (r) => r.set(body)); }
}
let toastT;
function toast(text, label, fn) {
  const t = $("#toast");
  t.replaceChildren(Object.assign(document.createElement("span"), { textContent: text }));
  if (label) { const b = Object.assign(document.createElement("button"), { textContent: label }); b.onclick = () => { t.hidden = true; fn(); }; t.append(b); }
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => (t.hidden = true), label ? 8000 : 4500);
}

/* ---------- everything that happens on a day ---------- */
const actSub = (a) => [a.m > 300 ? `${num(a.m / 1000)} км` : "", hm(a.s), a.kind === "run" && a.m > 300 ? `${Math.floor(a.s / a.m * 1000 / 60)}:${p2(Math.round(a.s / a.m * 1000) % 60)} /км` : "", a.hr ? `пульс ${Math.round(a.hr)}` : ""].filter(Boolean).join(" · ");
function dayList(d) {
  const acts = G.acts.filter((a) => a.d === d), out = [], used = new Set();
  for (const i of items) {
    if (i.date !== d || !["post", "workout", "task"].includes(i.kind)) continue;
    const o = { id: i.id, kind: i.kind, time: i.time || "", title: i.title, done: !!i.done, sub: "" };
    if (i.kind === "post") { o.done = i.status === "Опубликовано"; o.sub = [i.format, i.status, i.partner].filter(Boolean).join(" · "); }
    if (i.kind === "workout") {
      const a = acts.find((x) => x.kind === (i.sport || "run") && !used.has(x.id));
      if (a) { used.add(a.id); o.done = true; o.auto = true; o.sub = "Сделано: " + actSub(a); } else o.sub = SPORT[i.sport] || "";
    }
    out.push(o);
  }
  for (const a of acts) if (!used.has(a.id)) out.push({ kind: "workout", time: a.t, title: a.name || SPORT[a.kind], sub: actSub(a), done: true, auto: true, act: a.id });
  const mine = new Set(items.map((i) => i.gid).filter(Boolean)); // already shown as plan entries
  for (const e of C.events) if (e.d === d && !mine.has(e.id)) out.push({ kind: "google", time: e.time, title: e.title, sub: e.end ? `до ${e.end}` : "весь день", href: e.href });
  return out.filter((x) => show[x.kind] || view !== "calendar").sort((a, b) => (a.time || "99").localeCompare(b.time || "99"));
}
const ref = (o) => o.id ? `data-a="edit" data-id="${esc(o.id)}" draggable="true"` : `data-a="info" data-t="${esc(o.title)}" data-s="${esc(o.sub)}" data-h="${esc(o.href || (o.act ? "https://connect.garmin.com/app/activity/" + encodeURIComponent(o.act) : ""))}"`;
const chip = (o) => `<button class="chip k-${o.kind}${o.done ? " done" : ""}" title="${esc(o.title)}" ${ref(o)}>${esc(o.title)}</button>`;
const row = (o) => `<div class="row k-${o.kind}${o.done ? " done" : ""}">${o.id && !o.auto ? `<button class="ck" role="checkbox" aria-checked="${o.done}" aria-label="Готово: ${esc(o.title)}" data-a="done" data-id="${esc(o.id)}"><i></i></button>` : o.auto ? `<span class="ck" role="img" aria-label="Сделано"><i class="bar" style="border:0;width:4px;height:26px;border-radius:2px;background:var(--k)"></i></span>` : '<i class="bar"></i>'}<button class="t" ${ref(o)}><span>${esc(o.title)}</span>${o.sub ? `<small>${esc(o.sub)}</small>` : ""}</button><time>${esc(o.time)}</time></div>`;
const head = (t, extra = "") => `<header><h2>${t}</h2>${extra}</header>`;
const btn = (a, icon, label, cls = "", data = "") => `<button class="ic ${cls}" data-a="${a}" ${data} aria-label="${label}" title="${label}">${ic(icon)}</button>`;
const garminNote = () => G.state === "wait" ? '<p class="mut">Загружаю данные Garmin…</p>' : G.state === "error" ? `<p class="mut">${esc(G.msg)}</p><div class="acts"><button class="btn q" data-a="refresh">Повторить</button></div>` : "";

/* ---------- screens ---------- */
const S = {};
const todayCard = () => {
  const l = dayList(sel), left = l.filter((x) => !x.done).length;
  return `<section class="card c4 tall td" data-drop="${sel}"><header><div class="grow"><p class="day1">${dm(sel)}</p><p class="mut">${sel === today ? "Сегодня" : WDF[dow(sel)]}${l.length ? `, осталось ${left}` : ""}</p></div>${btn("new", "plus", "Добавить на этот день", "acc", `data-d="${sel}"`)}</header><div class="list">${l.map(row).join("") || '<p class="mut" style="padding:12px 6px">На этот день пусто. Добавь пост, тренировку или дело.</p>'}</div></section>`;
};
const weekCard = () => {
  const w = monday(sel);
  return `<section class="card c8 wk">${head(`Неделя ${w.slice(5, 7) === add(w, 6).slice(5, 7) ? +w.slice(8) + "–" : dm(w) + " – "}${dm(add(w, 6))}`, btn("week", "left", "Прошлая неделя", "", 'data-n="-7"') + btn("week", "right", "Следующая неделя", "", 'data-n="7"'))}<div class="week">${WD.map((n, i) => { const d = add(w, i), l = dayList(d); return `<div class="wd${d === today ? " now" : ""}" data-drop="${d}"><button data-a="day" data-d="${d}" aria-label="${dm(d)}">${n}<b>${+d.slice(8)}</b></button>${l.slice(0, 6).map(chip).join("")}${l.length > 6 ? `<button class="more" data-a="day" data-d="${d}">ещё ${l.length - 6}</button>` : ""}</div>`; }).join("")}</div></section>`;
};
const goalsOf = (kind) => items.filter((i) => i.kind === kind).sort((a, b) => (a.order || 0) - (b.order || 0));
S.today = () => {
  const t = G.days[sel] || {}, D = days[sel] || {}, water = D.water || 0, good = t.score >= 70;
  const v = G.state === "ok" ? verdict() : null;
  const next = items.filter((i) => i.kind === "post" && i.date && i.date >= today && i.status !== "Опубликовано").sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
  const w0 = monday(today), km = sum(G.acts.filter((a) => a.kind === "run" && a.d >= w0).map((a) => a.m)) / 1000;
  const prev = sum(G.acts.filter((a) => a.kind === "run" && a.d >= add(w0, -7) && a.d < w0).map((a) => a.m)) / 1000;
  return `<div class="grid">${todayCard()}${weekCard()}
  <section class="card c4 sleep${good ? " good" : ""}" style="grid-column-end:span 4"><h2>Сон</h2>${t.sleep != null ? `${sun(good)}<p class="num">${hm(t.sleep)}</p><p>Оценка ${esc(t.score ?? "нет")}${t.score != null ? " из 100" : ""}${good ? ", выспался" : t.score != null ? ", отдохнул не полностью" : ""}</p>` : `<p>${G.state === "ok" ? "За эту ночь данных нет" : G.state === "wait" ? "Загружаю…" : "Нет связи с Garmin"}</p>`}</section>
  <section class="card c4">${head("Вода", `<span>${num(water * 0.25, 2)} из 2 л</span>`)}<div class="cups" role="img" aria-label="${plural(water, "стакан", "стакана", "стаканов")} из 8">${Array.from({ length: Math.max(8, water) }, (_, i) => cup(i < water)).join("")}</div><div class="acts">${btn("water", "undo", "Убрать стакан", "", 'data-n="-1"')}<button class="btn grow" data-a="water" data-n="1">${ic("plus")}250 мл</button></div></section>
  <section class="card c4">${head("Готовность")}${v ? `<p class="num" style="font-size:28px">${v.title}</p><p class="mut" style="margin:6px 0 8px">${v.text}</p><div>${v.S.map(([a, b, , c]) => `<p class="sig"><span>${a}</span><b><i class="${c}"></i>${esc(b)}</b></p>`).join("")}</div>` : garminNote()}</section>
  <section class="card c4">${head("Следующий пост")}${next ? `<p class="mut">${rel(next.date)}${next.time ? ` в ${esc(next.time)}` : ""} · ${esc(next.format)}</p><p style="font-size:18px;line-height:1.35;margin-top:6px">${esc(next.title)}</p>${next.hook ? `<p class="mut" style="margin-top:8px">${esc(next.hook)}</p>` : ""}<div class="acts"><button class="btn" data-a="edit" data-id="${esc(next.id)}">Открыть</button><button class="btn q" data-a="go" data-v="content">Весь план</button></div>` : `<p class="mut">Впереди нет постов с датой.</p><div class="acts"><button class="btn" data-a="new" data-k="post" data-d="${today}">Новая идея</button></div>`}</section>
  <section class="card c4">${head("Бег на этой неделе")}${G.state === "ok" ? `<p class="num">${num(km)} <small>км</small></p><p class="mut">Прошлая неделя ${num(prev)} км</p><div class="meter"><i style="width:${Math.min(100, prev ? km / prev * 100 : 0)}%"></i></div><p class="mut">Шаги ${sel === today ? "сегодня" : dm(sel)}: ${t.steps != null ? t.steps.toLocaleString("ru-RU") : "нет данных"}</p><p class="mut">Body Battery: ${esc(t.bbNow ?? "нет данных")}</p>` : garminNote()}</section>
  ${[["habit", "Привычки", "Новая привычка", "Каждый день отмечай галочкой."], ["goal", "Цели", "Новая цель", "Запиши, к чему идёшь в этом году."]].map(([k, n, ph, empty]) => `<section class="card c6">${head(n)}<div class="list">${goalsOf(k).map((g) => row({ id: g.id, kind: "task", title: g.title, done: k === "goal" ? !!g.done : !!D.habits?.[g.id] })).join("") || `<p class="mut" style="padding:6px">${empty}</p>`}</div><form class="add" data-k="${k}"><input id="add-${k}" aria-label="${ph}" placeholder="${ph}"></form></section>`).join("")}</div>`;
};
S.calendar = () => {
  const first = month + "-01", a = monday(first), [y, m] = month.split("-").map(Number);
  const end = `${month}-${p2(new Date(y, m, 0).getDate())}`, n = gap(a, end) >= 35 ? 42 : 35;
  const gc = conf.gcal ? (C.state === "error" ? `<p class="warn">${esc(C.msg)} <button class="btn q" data-a="gcal" style="margin-left:8px;color:#3a2b00;background:#fff">Повторить</button></p>` : "") : `<div class="card c12" style="flex-direction:row;align-items:center;gap:12px;flex-wrap:wrap"><p class="grow" style="flex-basis:260px">Google Календарь пока не подключён. Добавь его в Claude (настройки, коннекторы), потом нажми кнопку.</p><button class="btn" data-a="gcal">Подключить</button></div>`;
  return `<div class="grid"><div class="top c12"><h1>${MN[m - 1]} ${y}</h1>${btn("month", "left", "Прошлый месяц", "", 'data-n="-1"')}<button class="btn q" data-a="month" data-n="0">Сегодня</button>${btn("month", "right", "Следующий месяц", "", 'data-n="1"')}<button class="btn" data-a="new" data-d="${sel}">${ic("plus")}Добавить</button></div>
  <div class="top c12">${[["post", "Контент"], ["workout", "Тренировки"], ["google", "Google"], ["task", "Дела"]].map(([k, t]) => `<button class="f k-${k}" data-a="filter" data-k="${k}" aria-pressed="${show[k]}"><i></i>${t}</button>`).join("")}</div>${gc ? `<div class="c12">${gc}</div>` : ""}
  <section class="card c8"><div class="month">${WD.map((x) => `<p>${x}</p>`).join("")}${Array.from({ length: n }, (_, i) => { const d = add(a, i), l = dayList(d); return `<div class="md${d.startsWith(month) ? "" : " out"}${d === today ? " now" : ""}" data-drop="${d}"><button data-a="day" data-d="${d}" aria-label="${dm(d)}" ${d === sel ? 'style="outline:2px solid var(--acc)"' : ""}>${+d.slice(8)}</button>${l.slice(0, 3).map(chip).join("")}${l.length > 3 ? `<button class="more" data-a="day" data-d="${d}">+${l.length - 3}</button>` : ""}</div>`; }).join("")}</div></section>${todayCard()}</div>`;
};
S.content = () => {
  const q = query.trim().toLowerCase(), posts = items.filter((i) => i.kind === "post").sort((a, b) => ((a.date || "9999") + (a.time || "")).localeCompare((b.date || "9999") + (b.time || "")));
  const m = posts.filter((p) => p.date?.startsWith(month)), hit = posts.filter((p) => (!p.date || p.date.startsWith(month)) && (!q || [p.title, p.hook, p.partner, p.rubric, p.shoot].join(" ").toLowerCase().includes(q)));
  const [y, mm] = month.split("-").map(Number);
  return `<div class="grid"><div class="top c12"><h1>Контент: ${MN[mm - 1].toLowerCase()} ${y}</h1>${btn("month", "left", "Прошлый месяц", "", 'data-n="-1"')}${btn("month", "right", "Следующий месяц", "", 'data-n="1"')}<button class="btn" data-a="new" data-k="post">${ic("plus")}Идея</button></div>
  ${RUBRICS.map(([r, goal, word]) => { const n = m.filter((p) => p.rubric === r).length, pc = m.length ? Math.round(n / m.length * 100) : 0; return `<section class="card mix c4"><h2>${r}</h2><p class="num">${pc}% <small>${plural(n, "пост", "поста", "постов")}</small></p><div class="meter"><i style="width:${pc}%"></i></div><p class="mut sm">Цель: ${word} ${goal}%</p></section>`; }).join("")}
  <form class="add c12" id="find" style="padding:0"><input id="qf" value="${esc(query)}" aria-label="Поиск по плану" placeholder="Поиск по идеям, хукам и партнёрам" style="background:var(--card)"></form>
  <div class="board c12">${STATUS.map((s) => { const l = hit.filter((p) => (p.status || STATUS[0]) === s); return `<section class="col" data-status="${s}"><h2><b>${l.length}</b>${s}</h2>${l.map((p) => `<button class="post" data-a="edit" data-id="${esc(p.id)}" draggable="true"><b>${esc(p.title)}</b><span>${rel(p.date)}${p.time ? `, ${esc(p.time)}` : ""}</span><span><span class="tag">${esc(p.format || "Пост")}</span>${p.partner ? `<span class="tag">${esc(p.partner)}</span>` : ""}</span></button>`).join("") || '<p class="mut sm">Пусто. Сюда можно перетащить карточку.</p>'}</section>`; }).join("")}</div></div>`;
};
S.training = () => {
  const w0 = monday(today), W = Array.from({ length: 6 }, (_, i) => { const f = add(w0, -7 * (5 - i)), a = G.acts.filter((x) => x.kind === "run" && x.d >= f && x.d <= add(f, 6)); return { f, km: sum(a.map((x) => x.m)) / 1000 }; }), max = Math.max(1, ...W.map((w) => w.km));
  const plan = items.filter((i) => i.kind === "workout" && i.date >= today).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const z = [0, 1, 2, 3, 4].map((k) => sum(G.acts.filter((a) => a.kind === "run" && gap(a.d, today) < 28).map((a) => a.z[k]))), zt = sum(z), v = G.state === "ok" ? verdict() : null;
  return `<div class="grid"><div class="top c12"><h1>Тренировки</h1>${btn("refresh", "refresh", "Обновить Garmin")}<button class="btn" data-a="new" data-k="workout" data-d="${today}">${ic("plus")}Запланировать</button></div>
  ${v ? `<section class="card c8">${head("Бег по неделям, км")}<div class="cols">${W.map((w, i) => `<div class="${i === 5 ? "now" : ""}"><b>${num(w.km, 0)}</b><i style="height:${w.km / max * 100}px"></i><span class="mut">${+w.f.slice(8)}.${w.f.slice(5, 7)}</span></div>`).join("")}</div></section>
  <section class="card c4">${head("Готовность сегодня")}<p class="num" style="font-size:28px">${v.title}</p><p class="mut" style="margin-top:6px">${v.text}</p></section>` : `<section class="card c12">${garminNote()}</section>`}
  <section class="card c6">${head("В плане")}<div class="list">${plan.slice(0, 12).map((i) => row({ id: i.id, kind: "workout", title: i.title, sub: rel(i.date), time: i.time, done: !!i.done })).join("") || '<p class="mut" style="padding:6px">Тренировок в плане нет. Когда запишешь пробежку на часы, план на этот день закроется сам.</p>'}</div></section>
  <section class="card c6">${head("Сделано")}<div class="list">${G.acts.slice(-10).reverse().map((a) => row({ kind: "workout", title: a.name || SPORT[a.kind], sub: actSub(a), time: `${+a.d.slice(8)}.${a.d.slice(5, 7)}`, act: a.id, auto: true })).join("") || '<p class="mut" style="padding:6px">Пока пусто.</p>'}</div></section>
  ${zt ? `<section class="card c12">${head("Зоны пульса в беге за 28 дней", `<span>Зоны 1–2: ${Math.round((z[0] + z[1]) / zt * 100)}%</span>`)}${z.map((x, i) => `<div class="sig"><span style="width:60px">Зона ${i + 1}</span><div class="meter grow"><i style="width:${x / zt * 100}%"></i></div><b style="width:96px">${hm(x)}</b></div>`).join("")}</section>` : ""}</div>`;
};
function line(title, key, unit, f = (v) => v, band) {
  const D = Array.from({ length: 14 }, (_, i) => add(today, i - 13)), v = D.map((d) => { const x = G.days[d]?.[key]; return x == null ? null : f(x); }), ok = v.filter((x) => x != null);
  if (!ok.length) return `<section class="card c6">${head(title)}<p class="mut">Нет данных за 14 дней.</p></section>`;
  const t = G.days[today], lo = Math.min(...ok, ...(band && t?.lo ? [t.lo] : [])), hi = Math.max(...ok, ...(band && t?.hi ? [t.hi] : [])), r = hi - lo || 1, Y = (x) => 104 - (x - lo) / r * 98;
  const now = v[13] ?? ok[ok.length - 1];
  return `<section class="card c6 chart">${head(title, `<span>${num(Math.min(...ok))}–${num(Math.max(...ok))} ${unit}</span>`)}<p class="num">${num(now)} <small>${unit ? unit + ", " : ""}${v[13] == null ? "последнее" : "сегодня"}</small></p><svg viewBox="0 0 300 110" preserveAspectRatio="none" role="img" aria-label="${title} за 14 дней">${band && t?.lo ? `<rect x="0" width="300" y="${Y(t.hi)}" height="${Y(t.lo) - Y(t.hi)}"/>` : ""}<polyline points="${v.map((x, i) => x == null ? "" : `${i * 300 / 13},${Y(x)}`).join(" ")}"/></svg><p class="ax"><span>${dm(D[0])}</span>${band && t?.lo ? `<span>полоса: норма ${t.lo}–${t.hi}</span>` : ""}<span>сегодня</span></p></section>`;
}
S.health = () => {
  const v = G.state === "ok" ? verdict() : null;
  return `<div class="grid"><div class="top c12"><h1>Здоровье</h1>${btn("refresh", "refresh", "Обновить Garmin")}</div>${v ? `<section class="card c12">${head("Сегодня")}<p class="num">${v.title}</p><p class="mut" style="margin:4px 0 8px">${v.text}</p>${v.S.map(([a, b, c, s]) => `<div class="sig"><span>${a}<small>${esc(c)}</small></span><b><i class="${s}"></i>${esc(b)}</b></div>`).join("")}</section>${line("Сон", "sleep", "ч", (x) => x / 3600)}${line("HRV за ночь", "hrv", "мс", undefined, true)}${line("Пульс покоя", "rhr", "уд/мин")}${line("Body Battery, максимум", "bb", "")}` : `<section class="card c12">${garminNote()}</section>`}</div>`;
};
S.look = () => `<div class="grid"><div class="top c12"><h1>Настройка</h1></div><section class="card c12">${head("Тема")}<div class="looks">${Object.entries(LOOKS).map(([k, n]) => `<button data-a="look" data-k="${k}" aria-pressed="${document.documentElement.dataset.look === k}"><div>${scene(k)}</div>${n}</button>`).join("")}</div></section>
  <section class="card c6" id="set">${head("Имя в приветствии")}<input id="name" maxlength="40" aria-label="Имя" value="${esc(conf.name || "Саша")}"></section>
  <section class="card c6">${head("Подключения")}<p class="sig"><span>Garmin<small>${G.state === "ok" ? `обновлено в ${p2(G.at.getHours())}:${p2(G.at.getMinutes())}${G.partial ? ", часть данных не пришла" : ""}` : G.state === "wait" ? "загружаю" : esc(G.msg)}</small></span><button class="btn q" data-a="refresh">Обновить</button></p><p class="sig"><span>Google Календарь<small>${C.state === "ok" ? "события видны в плане" : C.state === "error" ? esc(C.msg) : C.state === "wait" ? "загружаю" : "не подключён"}</small></span><button class="btn q" data-a="gcal">${conf.gcal ? "Обновить" : "Подключить"}</button></p><p class="sig"><span>План, привычки, вода<small>${db ? "хранятся в этом артефакте" : esc(dbErr || "загружаю")}</small></span></p></section></div>`;

/* ---------- drawing ---------- */
function paint() {
  const k = LOOKS[conf.look] ? conf.look : store.get("look") || (document.documentElement.dataset.theme === "light" || (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: light)").matches) ? "sky" : "night");
  document.documentElement.dataset.look = LOOKS[k] ? k : "night";
  $("#scene").innerHTML = scene(k);
  $("#scene").style.background = (SC[k] || SC.night).town;
}
function greet() {
  const n = new Date(), h = n.getHours();
  $("#now").textContent = `${WDF[dow(today)][0].toUpperCase() + WDF[dow(today)].slice(1)}, ${dm(today)}, ${p2(h)}:${p2(n.getMinutes())}`;
  $("#hello").textContent = `${h < 5 ? "Доброй ночи" : h < 12 ? "Доброе утро" : h < 18 ? "Добрый день" : "Добрый вечер"}, ${conf.name || "Саша"}`;
}
function nav() {
  $("#nav").innerHTML = `<div><h2>Планер</h2>${Object.entries(VIEWS).map(([k, n]) => `<button data-a="go" data-v="${k}" ${k === view ? 'aria-current="page"' : ""} aria-label="${n}">${ic(k)}<span>${n}</span></button>`).join("")}</div><div class="links">${LINKS.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${n}</a>`).join("")}</div>`;
}
function render() {
  document.body.dataset.view = view;
  const f = document.activeElement, keep = f?.id && $("#view").contains(f) ? [f.id, f.value, f.selectionStart] : null;
  const scr = [...document.querySelectorAll(".board,.week")].map((e) => [e.className.split(" ")[0], e.scrollLeft]);
  const adds = [...document.querySelectorAll("#view .add input")].map((e) => [e.id, e.value]);
  $("#view").innerHTML = (itemsOk || dbErr) ? S[view]() : '<p class="wait">Загружаю твой план…</p>';
  for (const [id, v] of adds) { const e = document.getElementById(id); if (e) e.value = v; }
  for (const [c, x] of scr) { const e = $("." + c); if (e) e.scrollLeft = x; }
  if (!scr.some((s) => s[0] === "week")) { const w = $(".week"), n = $(".wd.now"); if (w && n) w.scrollLeft = n.offsetLeft - w.offsetLeft - 8; }
  if (keep) { const e = document.getElementById(keep[0]); if (e) { e.value = keep[1]; e.focus({ preventScroll: true }); try { e.setSelectionRange(keep[2], keep[2]); } catch { /* not a text field */ } } }
  $("#notice").hidden = !dbErr; $("#notice").textContent = dbErr;
  const st = $("#strip"), x = st.scrollLeft, a = sel < today || sel > add(today, 13) ? sel : today;
  st.innerHTML = Array.from({ length: 14 }, (_, i) => { const d = add(a, i), n = Math.min(4, dayList(d).length); return `<button data-a="day" data-d="${d}" aria-pressed="${d === sel}" aria-label="${dm(d)}, ${plural(dayList(d).length, "запись", "записи", "записей")}">${WD[dow(d)]}<b>${+d.slice(8)}</b><i>${"<u></u>".repeat(n)}</i></button>`; }).join("");
  st.scrollLeft = x;
}
function go(v, push = true) {
  if (!VIEWS[v]) v = "today";
  view = v; nav(); render();
  if (push && location.hash !== "#" + v) location.hash = v;
  scrollTo(0, 0);
  range();
}
function range() {
  const a = view === "calendar" ? monday(month + "-01") : monday(sel), b = add(a, view === "calendar" ? 41 : 20);
  olderActs(a); loadCal(a, b);
}

/* ---------- quick add ---------- */
const DAYWORDS = [["понедельник", "пн"], ["вторник", "вт"], ["среду", "среда", "ср"], ["четверг", "чт"], ["пятницу", "пятница", "пт"], ["субботу", "суббота", "сб"], ["воскресенье", "вс"]];
function understand(text) {
  return text.split(/[,;\n]+/).map((raw) => {
    let s = ` ${raw.trim()} `, date = sel, time = "";
    if (!raw.trim()) return null;
    const cut = (re, fn) => { const m = re.exec(s); if (m && fn(m) !== false) s = s.replace(m[0], " "); };
    cut(/\s(послезавтра|завтра|сегодня)(?=\s)/i, (m) => { date = add(today, { сегодня: 0, завтра: 1, послезавтра: 2 }[m[1].toLowerCase()]); });
    const near = (mo, d) => { const y = +today.slice(0, 4), ok = (x) => local(new Date(y, mo - 1, d)).slice(5) === x.slice(5); let r = `${y}-${p2(mo)}-${p2(d)}`; if (mo < 1 || mo > 12 || !ok(r)) return false; if (gap(r, today) > 60) r = `${y + 1}${r.slice(4)}`; date = r; };
    cut(/\s(\d{1,2})\.(\d{2})(?=\s)/, (m) => near(+m[2], +m[1]));
    cut(new RegExp(`\\s(\\d{1,2})\\s+(${MG.join("|")})(?=\\s)`, "i"), (m) => near(MG.indexOf(m[2].toLowerCase()) + 1, +m[1]));
    DAYWORDS.forEach((w, i) => cut(new RegExp(`\\s(?:в |во )?(${w.join("|")})(?=\\s)`, "i"), () => { date = add(today, (i - dow(today) + 7) % 7); }));
    cut(/\s(?:в\s+)?(\d{1,2}):(\d{2})(?=\s)/i, (m) => { if (+m[1] > 23 || +m[2] > 59) return false; time = `${p2(m[1])}:${m[2]}`; });
    if (!time) cut(/\sв\s+(\d{1,2})(?:\s+(утра|дня|вечера|часов|часа|час))?(?=\s)/i, (m) => { let h = +m[1]; if (h > 23) return false; if (/дня|вечера/i.test(m[2] || "") && h < 12) h += 12; time = `${p2(h)}:00`; });
    const title = s.replace(/\s+/g, " ").trim();
    if (!title) return null;
    const post = /рилс|reel|пост(?![а-я])|сторис|карусел|ролик|снять|смонтир/i.test(title), gym = /(^|\s)(зал|качалк|силов|gym)/i.test(title), ride = /вело/i.test(title), run = /пробеж|(^|\s)бег|интервал|темпов|длинн|лонг|трейл|(^|\s)\d+([.,]\d+)?\s*км/i.test(title), other = /трениров|йога|плаван|бассейн|мобильн/i.test(title);
    const x = { kind: post ? "post" : gym || ride || run || other ? "workout" : "task", title: title[0].toUpperCase() + title.slice(1), date, time };
    if (x.kind === "workout") x.sport = gym ? "gym" : ride ? "ride" : run ? "run" : "other";
    if (x.kind === "post") Object.assign(x, { status: "Идея", format: /карусел/i.test(title) ? "Карусель" : /сторис/i.test(title) ? "Сторис" : "Reel", rubric: "", partner: "", hook: "", shoot: "" });
    return x;
  }).filter(Boolean);
}
const KN = { post: "Пост", workout: "Тренировка", task: "Дело" };
function hint() {
  const l = understand($("#q").value), h = $("#hint");
  h.hidden = !l.length;
  h.innerHTML = l.map((x) => `<p><b>${esc(x.title)}</b><i>${KN[x.kind]}</i><span>${rel(x.date)}${x.time ? `, ${x.time}` : ""}</span></p>`).join("");
}

/* ---------- editor ---------- */
const opt = (l, v) => l.map((x) => { const [a, b] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(a)}" ${a === v ? "selected" : ""}>${esc(b || "Не выбрано")}</option>`; }).join("");
let editing = null;
function editor(x) {
  editing = x;
  const k = x.kind, F = (n, t, type = "text", w = "") => `<label class="${w}">${t}<input id="e-${n}" name="${n}" type="${type}" value="${esc(x[n])}"></label>`;
  const A = (n, t) => `<label class="w">${t}<textarea id="e-${n}" name="${n}">${esc(x[n])}</textarea></label>`, Sx = (n, t, l) => `<label>${t}<select id="e-${n}" name="${n}">${opt(x[n] && !l.some((y) => (Array.isArray(y) ? y[0] : y) === x[n]) ? [...l, x[n]] : l, x[n])}</select></label>`;
  const list = k === "goal" || k === "habit";
  $("#dlg").innerHTML = `<h2 id="dlg-t">${x.id ? "Изменить" : "Добавить"}</h2><form id="ed">${list ? "" : `<label class="w">Что это<select id="e-kind" name="kind">${opt(Object.entries(KN), k)}</select></label>`}${k === "post" ? A("title", "Идея") : F("title", "Название", "text", "w")}${list ? "" : F("date", "Дата", "date") + F("time", "Время", "time")}
  ${k === "workout" ? Sx("sport", "Вид", Object.entries(SPORT)) + A("note", "Задание, темп, заметка") : ""}${k === "task" ? A("note", "Заметка") : ""}
  ${k === "post" ? Sx("status", "Статус", STATUS) + Sx("format", "Формат", ["Reel", "Карусель", "Сторис", "Фото"]) + Sx("rubric", "Рубрика", ["", ...RUBRICS.map((r) => r[0])]) + F("partner", "Партнёр") + A("hook", "Хук (RO)") + A("shoot", "Что снять") : ""}
  ${list ? "" : `<label>Длится<select id="e-dur" name="dur">${opt([["30", "30 минут"], ["60", "1 час"], ["90", "1,5 часа"], ["120", "2 часа"], ["180", "3 часа"]], String(x.dur || 60))}</select></label><label class="gc"><input id="e-g" name="g" type="checkbox" ${x.gon ?? !!x.gid ? "checked" : ""}>В Google Календаре</label>`}
  <div class="acts"><button class="btn">Сохранить</button><button class="btn q" type="button" data-a="close">Отмена</button><span class="grow"></span>${x.id ? '<button class="btn q" type="button" data-a="del">Удалить</button>' : ""}</div></form>`;
  if (!$("#dlg").open) $("#dlg").showModal();
}
const formData = () => { const { g, ...d } = Object.fromEntries(new FormData($("#ed"))); return { ...d, gon: !!g }; };
const clean = (x) => { const { id, gon, ...r } = x; return r; };

/* ---------- events ---------- */
const act = {
  go: (e) => go(e.v),
  day: (e) => { sel = e.d; if (view !== "today" && view !== "calendar") go("today"); else { render(); range(); } },
  week: (e) => { sel = add(sel, +e.n); render(); range(); },
  month: (e) => { if (e.n === "0") { month = today.slice(0, 7); sel = today; } else { const [y, m] = month.split("-").map(Number); month = local(new Date(y, m - 1 + +e.n, 1)).slice(0, 7); } render(); range(); },
  filter: (e) => { show[e.k] = !show[e.k]; render(); },
  new: (e) => editor({ kind: e.k || (view === "content" ? "post" : "task"), title: "", date: e.d || "", time: "", status: "Идея", format: "Reel", sport: "run" }),
  edit: (e) => { const x = items.find((i) => i.id === e.id); if (x) editor({ ...x }); },
  info: (e) => { $("#dlg").innerHTML = `<h2 id="dlg-t">${esc(e.t)}</h2><p>${esc(e.s)}</p><div class="acts">${/^https:\/\//.test(e.h) ? `<a class="btn" style="text-decoration:none" href="${esc(e.h)}" target="_blank" rel="noopener">Открыть</a>` : ""}<button class="btn q" data-a="close">Закрыть</button></div>`; editing = null; $("#dlg").showModal(); },
  close: () => $("#dlg").close(),
  done: (e) => {
    const x = items.find((i) => i.id === e.id);
    if (!x) return;
    if (x.kind === "habit") { const h = { ...days[sel]?.habits }; h[x.id] = !h[x.id]; setDay(sel, { habits: h }); }
    else if (x.kind === "post") patch(x.id, { status: x.status === "Опубликовано" ? "Готово" : "Опубликовано" });
    else patch(x.id, { done: !x.done });
  },
del: async () => {
    const x = items.find((i) => i.id === editing.id) || editing;
    $("#dlg").close();
    if (!(await write("items/" + x.id, (d) => d.delete()))) return;
    const gone = x.gid ? await sync(x, false) : false;
    if (x.gid && !gone) return; // the message about Google stays on screen
    toast(gone ? "Удалено здесь и в Google" : "Удалено", "Вернуть", async () => { const y = { ...clean(x), gid: "" }; if ((await write("items/" + x.id, (d) => d.set(y))) && gone) sync({ ...y, id: x.id }, true); });
  },
  water: (e) => setDay(sel, { water: Math.max(0, Math.min(16, (days[sel]?.water || 0) + +e.n)) }),
  look: (e) => { saveConf({ look: e.k }); render(); },
  refresh: () => { toast("Обновляю Garmin…"); loadGarmin(true); },
  gcal: () => { if (!mcp) return toast("Календарь работает, когда страница открыта в Claude."); const a = monday(view === "calendar" ? month + "-01" : sel); loadCal(a, add(a, 41), true, true); },
};
document.addEventListener("click", (e) => { const b = e.target.closest("[data-a]"); if (b) act[b.dataset.a](b.dataset); else if (e.target === $("#dlg")) $("#dlg").close(); });
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.id === "quick") {
    const l = understand($("#q").value);
    if (!l.length) return;
    const ok = await Promise.all(l.map(newItem));
    if (ok.every(Boolean)) { $("#q").value = ""; hint(); toast(l.length > 1 ? `Добавлено: ${l.length}` : `Добавлено: ${rel(l[0].date).toLowerCase()}`); }
  } else if (f.id === "ed") {
    if (f.dataset.busy) return;
    const { gon, ...d } = formData(), e0 = editing, x = { ...clean(e0), ...d };
    x.title = x.title.trim();
    if (!x.title) return $("#e-title").focus();
    f.dataset.busy = 1;
    const ok = await (e0.id ? write("items/" + e0.id, (r) => r.set(x)) : newItem(x));
    delete f.dataset.busy;
    if (!ok) return;
    $("#dlg").close();
    if (gon || x.gid) sync({ ...x, id: e0.id || ok }, !!gon);
  } else if (f.dataset.k) {
    const i = f.querySelector("input"), t = i.value.trim();
    if (t && (await newItem({ kind: f.dataset.k, title: t, order: Date.now() }))) { const n = document.getElementById(i.id); if (n) n.value = ""; }
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "q") hint();
  if (e.target.id === "qf") { query = e.target.value; render(); }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "e-kind") editor({ ...editing, ...formData() });
  if (e.target.id === "name") { saveConf({ name: e.target.value.trim() }); greet(); }
});
let drag = null;
document.addEventListener("dragstart", (e) => { const b = e.target.closest?.("[draggable][data-id]"); drag = b?.dataset.id || null; if (drag) e.dataTransfer.setData("text/plain", drag); });
const zone = (e) => drag && e.target.closest?.("[data-drop],[data-status]");
document.addEventListener("dragover", (e) => { const z = zone(e); document.querySelectorAll(".over").forEach((x) => x !== z && x.classList.remove("over")); if (z) { e.preventDefault(); z.classList.add("over"); } });
document.addEventListener("dragend", () => { drag = null; document.querySelectorAll(".over").forEach((x) => x.classList.remove("over")); });
document.addEventListener("drop", (e) => {
  const z = zone(e), x = items.find((i) => i.id === drag);
  if (!z || !x) return;
  e.preventDefault();
  const k = z.dataset.status ? "status" : "date", v = z.dataset.status || z.dataset.drop, was = x[k] || "";
  if (was !== v) move(x, k, v).then((ok) => ok && toast(k === "date" ? `Перенёс на ${dm(v)}` : `Статус: ${v}`, "Отменить", () => move(x, k, was)));
});
addEventListener("hashchange", () => { const h = location.hash.slice(1); if (h !== view) go(h, false); });
addEventListener("keydown", (e) => { if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && view === "today") { e.preventDefault(); $("#q").focus(); } });

/* ---------- start ---------- */
function start(was = {}) {
  sel = was.sel || sel; month = was.month || month;
  paint(); greet(); go(location.hash.slice(1) || was.view || "today", false);
  if (was.q) { $("#q").value = was.q; hint(); }
  if (was.edit) editor(was.edit);
  setInterval(() => { const d = local(); if (d !== today) { if (sel === today) sel = d; today = d; render(); loadGarmin(true); } greet(); }, 2e4);
  const use = (n) => window.claude?.use ? window.claude.use(n).catch(() => null) : Promise.resolve(null);
  use("mcp").then((m) => { mcp = m; loadGarmin(); range(); });
  use("db").then((d) => {
    db = d;
    const fail = () => { dbErr = "План сейчас недоступен. Открой страницу в Claude под своим аккаунтом."; render(); };
    if (!db) return fail();
    const slow = setTimeout(() => { dbErr = "План долго не отвечает, на экране может быть старая версия."; render(); }, 1e4);
    db.collection("items").onSnapshot((s) => { if (!s.metadata.fromCache) { clearTimeout(slow); dbErr = ""; } if (!s.metadata.fromCache || s.size) itemsOk = true; items = s.docs.map((x) => ({ ...x.data(), id: x.id })); render(); }, () => { clearTimeout(slow); fail(); });
    db.collection("days").onSnapshot((s) => { daysOk = daysOk || !s.metadata.fromCache; days = Object.fromEntries(s.docs.map((x) => [x.id, { ...x.data() }])); render(); }, () => {});
    db.doc("settings/main").onSnapshot((s) => { confOk = confOk || !s.metadata.fromCache; if (s.exists) { const g = conf.gcal; conf = { ...s.data() }; if (conf.look) store.set("look", conf.look); paint(); greet(); render(); if (!g && conf.gcal) range(); } }, () => {});
  });
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ view, sel, month, q: $("#q").value, edit: $("#dlg").open && editing ? { ...editing, ...formData() } : null }));
if (hot?.ready) hot.ready(start); else start(hot?.data ?? {});
}
