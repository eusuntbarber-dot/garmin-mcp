import * as L from "./logic.js";

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const KEY = "sasha-os", HISTORY = 400, DAYS_KEPT = 90, STALE = 10 * 60e3;
const MON = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const dm = (d) => `${+d.slice(8)} ${MON[+d.slice(5, 7) - 1]}`;
const ru = (n, k = 0) => n.toLocaleString("ru-RU", { minimumFractionDigits: k, maximumFractionDigits: k });
const plural = (n, one, few, many) => (n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? few : many);

/* ---------- saved on this phone only ---------- */
const empty = { days: [], acts: [], at: 0, goal: { time: "3:00:00", date: "" } };
let store = empty;
try { store = { ...empty, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { /* unreadable copy: start again */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* full or blocked: works until closed */ } };

/* ---------- Garmin, through this app's own server ---------- */
class SignedOut extends Error {}
async function api(path) {
  const res = await fetch("api/" + path, { cache: "no-store" });
  if (res.status === 401) throw new SignedOut();
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || "server");
  return body;
}
async function loadActs(from, to) {
  const out = [];
  for (let start = 0; start != null; ) {
    const r = await api(`activities?from=${from}&to=${to}&start=${start}`);
    out.push(...r.activities);
    start = r.next;
  }
  return out;
}
async function loadDays(from, to) {
  const out = [];
  let partial = false;
  for (let s = from; s <= to; s = L.add(s, 28)) {
    const e = L.add(s, 27) < to ? L.add(s, 27) : to, r = await api(`days?from=${s}&to=${e}`);
    out.push(...r.days);
    partial ||= r.partial;
  }
  return { days: out, partial };
}

let busy = false, out = false;
const notice = (t) => { const n = $("#notice"); n.hidden = !t; n.textContent = t || ""; };
async function refresh() {
  if (busy) return;
  busy = true;
  const b = $("#refresh"), today = L.localToday();
  b.disabled = true; b.textContent = "Обновляю…";
  try {
    const lastDay = store.at ? L.localToday(new Date(store.at)) : null;
    // First time: 400 days of training, so last year stays whole through January, and 90 days of recovery. Later: only the last two weeks before the last update.
    const aFrom = lastDay ? L.add(lastDay, -14) : L.add(today, -HISTORY), dFrom = lastDay && L.gap(lastDay, today) < 60 ? L.add(lastDay, -14) : L.add(today, 1 - DAYS_KEPT);
    const [acts, d] = await Promise.all([loadActs(aFrom, today), loadDays(dFrom, today)]);
    // A partly failed answer must not wipe good saved days.
    const old = new Map(store.days.map((x) => [x.d, x]));
    const days = d.partial ? d.days.map((x) => ({ ...old.get(x.d), ...x })) : d.days;
    store = { ...store, acts: L.merge(store.acts, acts, aFrom).filter((a) => a.d >= L.add(today, -HISTORY)), days: L.merge(store.days, days, dFrom).filter((x) => x.d > L.add(today, -DAYS_KEPT)), at: Date.now() };
    save(); out = false;
    notice(d.partial ? "Garmin отдал не всё. Часть показателей может быть старой." : "");
  } catch (e) {
    if (e instanceof SignedOut) out = true;
    else notice((e.message === "garmin_key" ? "Garmin не принял ключ. Проверь, не истёк ли он, и обнови его в Cloudflare." : navigator.onLine ? "Garmin сейчас не отвечает. Попробуй позже." : "Нет интернета.") + (store.at ? " Показываю сохранённые данные." : ""));
  } finally { busy = false; b.disabled = false; b.textContent = "Обновить"; draw(); }
}

/* ---------- small charts ---------- */
const reads = new Map();
let uid = 0;
function bars(items, { start, end, pick = items.length - 1 }) {
  const id = "c" + uid++, max = Math.max(...items.map((x) => x.v), 1);
  reads.set(id, items.map((x) => x.text));
  return `<div class="bars" data-c="${id}">${items.map((x, i) => `<button type="button" data-i="${i}" class="${i === pick ? "on" : ""}" aria-label="${esc(x.text)}"><i style="height:${(x.v / max) * 100}%"></i></button>`).join("")}</div>
  <div class="axis"><span>${esc(start)}</span><span>${esc(end)}</span></div><p class="read" id="${id}">${esc(items[pick]?.text)}</p>`;
}
function line(pts, { band, fmt, flip, start, end }) {
  const v = pts.map((p) => p.v), W = 320, H = 110, id = "c" + uid++;
  let lo = Math.min(...v, band ? band[0] : Infinity), hi = Math.max(...v, band ? band[1] : -Infinity);
  const pad = (hi - lo || 1) * 0.12; lo -= pad; hi += pad;
  const x = (i) => (pts.length > 1 ? (i / (pts.length - 1)) * W : W / 2), y = (n) => { const q = (n - lo) / (hi - lo); return (flip ? q : 1 - q) * H; };
  reads.set(id, pts.map((p) => p.text));
  const last = pts.length - 1;
  return `<svg viewBox="0 0 ${W} ${H}" style="margin-top:14px" data-c="${id}" data-xy="${pts.map((p, i) => `${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ")}" role="img" aria-label="${esc(`От ${fmt(v[0])} до ${fmt(v[last])}`)}">
  ${band ? `<rect x="0" y="${y(band[1])}" width="${W}" height="${y(band[0]) - y(band[1])}" fill="#fff" opacity=".09" rx="4"/>` : ""}
  <polyline points="${pts.map((p, i) => `${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ")}" fill="none" stroke="var(--lime)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
  <circle cx="${x(last)}" cy="${y(v[last])}" r="5" fill="var(--lime)" stroke="var(--card)" stroke-width="2"/></svg>
  <div class="axis"><span>${esc(start)}</span><span>${esc(end)}</span></div><p class="read" id="${id}">${esc(pts[last].text)}</p>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest(".bars button");
  if (!b) return;
  const c = b.parentElement;
  c.querySelectorAll(".on").forEach((n) => n.classList.remove("on"));
  b.classList.add("on");
  $("#" + c.dataset.c).textContent = reads.get(c.dataset.c)[+b.dataset.i];
});
for (const t of ["pointerdown", "pointermove"]) document.addEventListener(t, (e) => {
  const s = e.target.closest?.("svg[data-xy]");
  if (!s) return;
  const r = s.getBoundingClientRect(), xy = s.dataset.xy.split(" "), i = Math.max(0, Math.min(xy.length - 1, Math.round(((e.clientX - r.left) / r.width) * (xy.length - 1))));
  const [cx, cy] = xy[i].split(","), dot = $("circle", s);
  dot.setAttribute("cx", cx); dot.setAttribute("cy", cy);
  $("#" + s.dataset.c).textContent = reads.get(s.dataset.c)[i];
});

/* ---------- screens ---------- */
const card = (title, body) => `<section class="card"><h2>${title}</h2>${body}</section>`;
const nothing = (t) => `<p class="sub" style="margin-top:8px">${t}</p>`;
const WORD = { ok: "в норме", bad: "внимание", low: "мало" };

function today(D) {
  const v = L.verdict(D.days, D.acts, D.today), a = D.acts.at(-1), w = L.weeks(D.acts, D.today, 1)[0], t = D.days.find((x) => x.d === D.today);
  return `<div class="hero ${v.level}"><h1>${v.title}</h1><p>${v.text}</p></div>
  ${v.signals.length ? card("Почему так", v.signals.map((s) => `<div class="row"><p>${s.label}<span>${esc(s.note)}</span></p><p class="st ${s.state}"><b>${esc(s.value)}</b>${WORD[s.state]}</p></div>`).join("")) : ""}
  <div class="two">${card("Эта неделя", `<p class="big">${ru(w.km, 1)}<small>км</small></p><p class="sub">${w.runs} ${plural(w.runs, "пробежка", "пробежки", "пробежек")}</p>`)}
  ${card("Шаги", t?.steps != null ? `<p class="big">${ru(t.steps)}</p><p class="sub">${t.sync ? `на ${esc(t.sync.slice(11))}` : "сегодня"}</p>` : nothing("Ещё нет данных"))}</div>
  ${a ? card("Последняя тренировка", `<div class="row"><p>${esc(a.name)}<span>${dm(a.d)}${a.hr ? `, пульс ${a.hr}` : ""}</span></p><b>${a.m > 0 ? `${ru(a.m / 1000, 1)} км` : L.hm(a.s)}</b></div>${L.isRun(a) && a.m > 0 ? `<p class="sub">Темп ${L.clock(L.pace(a))} на км, время ${L.clock(a.s)}</p>` : ""}`) : ""}
  <p class="note">Подсказка по данным, не диагноз. Если что-то болит, верь телу, а не цифрам.</p>`;
}

function run(D) {
  const g = store.goal, target = L.parseTime(g.time), p = L.prediction(D.acts, D.today), ws = L.weeks(D.acts, D.today, 13), full = ws.slice(0, 12), mean = L.avg(full.map((w) => w.km)), long = Math.max(...ws.map((w) => w.long));
  const easy = L.easyShare(D.acts, D.today), tr = L.paceTrend(D.acts), left = g.date ? L.gap(D.today, g.date) : null, diff = p && target ? p.time - target : null, zw = ws.slice(-8).filter((w) => w.z);
  return `<div class="hero"><p>${left != null && left >= 0 ? `До старта ${left} ${plural(left, "день", "дня", "дней")}` : "Марафон: потенциал по скорости"}</p>
  ${p ? `<div class="num">${L.clock(p.time)}</div><p>${diff == null ? "" : diff > 0 ? `До цели ${esc(g.time)} не хватает ${L.clock(diff)}.` : `Это быстрее цели ${esc(g.time)}.`}${long < 28 ? ` Но это только скорость: длинная пока ${ru(long, 1)} км.` : ""}</p>` : `<h1>Пока нет прогноза</h1><p>Нужна пробежка от 5 км за последние 120 дней.</p>`}</div>
  ${p ? card("Откуда прогноз", `<div class="row"><p>${esc(p.run.name)}<span>${dm(p.run.d)}</span></p><b>${ru(p.run.m / 1000, 1)} км за ${L.clock(p.run.s)}</b></div><p class="note">Формула Ригеля. Она верна, только если есть марафонская выносливость: длинные пробежки и объём.</p>`) : ""}
  <div class="two">${card("В неделю", `<p class="big">${ru(mean, 0)}<small>км</small></p><p class="sub">в среднем за 12 недель</p>`)}${card("Длинная", `<p class="big">${ru(long, 1)}<small>км</small></p><p class="sub">самая длинная за 12 недель</p>`)}</div>
  ${card("Километры по неделям", bars(ws.map((w) => ({ v: w.km, text: `${w.now ? "Эта неделя" : `${dm(w.from)} – ${dm(w.to)}`}: ${ru(w.km, 1)} км, длинная ${ru(w.long, 1)}` })), { start: dm(ws[0].from), end: "сейчас" }))}
  ${card("Лёгкий бег", easy == null ? nothing("Нет данных о зонах") : `<p class="big">${Math.round(easy * 100)}%<small>за 28 дней</small></p><p class="sub">Время в зонах 1–2 Garmin. Ориентир около 80%.</p><p class="key"><span><i class="e"></i>зоны 1–2</span><span><i class="g"></i>зона 3</span><span><i class="h"></i>зоны 4–5</span></p>
  ${zw.map((w) => { const q = [w.z[0] + w.z[1], w.z[2], w.z[3] + w.z[4]]; return `<div class="zone"><span>${dm(w.from)}</span><div>${q.map((x, i) => (x > 0.004 ? `<i class="${"egh"[i]}" style="flex:${x}"></i>` : "")).join("")}</div><b>${Math.round(q[0] * 100)}%</b></div>`; }).join("")}`)}
  ${tr.length > 1 ? card("Темп при том же пульсе", `<p class="sub">Ровные пробежки от 6 км, пульс 145–158. Выше на графике = быстрее.</p>${line(tr.map((x) => ({ v: x.pace, text: `${MON[+x.month.slice(5) - 1]} ${x.month.slice(0, 4)}: ${L.clock(x.pace)} на км, пробежек ${x.n}` })), { fmt: L.clock, flip: true, start: MON[+tr[0].month.slice(5) - 1], end: MON[+tr.at(-1).month.slice(5) - 1] })}`) : ""}
  ${card("Моя цель", `<form id="goal"><label>Время на марафоне<input id="g-time" inputmode="text" autocomplete="off" placeholder="3:00:00" value="${esc(g.time)}"></label><label>Дата старта<input id="g-date" type="date" value="${esc(g.date)}"></label><button class="btn">Сохранить</button><p id="g-msg" class="sub" role="status"></p></form>`)}`;
}

function gymTab(D) {
  const g = L.gym(D.acts, D.today), max = Math.max(...g.muscles.map((m) => m[1]), 1);
  return `<div class="hero"><p>Зал за 28 дней</p><div class="num">${g.sets}<small>${plural(g.sets, "подход", "подхода", "подходов")}</small></div><p>${g.sessions} ${plural(g.sessions, "тренировка", "тренировки", "тренировок")}</p></div>
  ${card("Подходы по мышцам", g.muscles.map(([m, n]) => `<div class="hb"><span>${m}</span><u><i style="width:${(n / max) * 100}%"></i></u><b>${n}</b></div>`).join("") + `<p class="note">Один подход может работать на несколько мышц. Упражнения определяет Garmin${g.unknown ? `, не распознано подходов: ${g.unknown}` : ""}.</p>`)}
  ${card("Последние тренировки", g.last.length ? g.last.map((a) => { const k = a.ex.filter((e) => e[0] !== "UNKNOWN" && e[2]); return `<div class="row"><p>${dm(a.d)}<span>${esc(k.map((e) => `${L.exName(e)} ×${e[2]}`).join(", ") || "Упражнения не распознаны")}</span></p><b>${Math.round(a.s / 60)} мин</b></div>`; }).join("") : nothing("Силовых пока нет"))}`;
}

function body(D) {
  const pts = (k, n, f) => D.days.filter((x) => x[k] != null && L.gap(x.d, D.today) < n).map((x) => ({ v: x[k], text: `${dm(x.d)}: ${f(x[k])}` }));
  const chart = (title, k, f, lead, opt = {}) => { const p = pts(k, 30, f), l = D.days.findLast((x) => x[k] != null); return card(title, p.length > 1 ? `<p class="big">${f(l[k])}</p><p class="sub">${lead(l)}</p>${line(p, { fmt: f, start: p[0].text.split(":")[0], end: p.at(-1).text.split(":")[0], ...opt })}` : nothing("Мало данных")); };
  const h = D.days.findLast((x) => x.hrvLow != null), s = D.days.findLast((x) => x.sleep != null), n7 = L.avg(D.days.filter((x) => L.gap(x.d, D.today) < 7).map((x) => x.sleep));
  return `<div class="hero"><p>${s ? (s.d === D.today ? "Прошлая ночь" : `Ночь на ${dm(s.d)}`) : "Сон"}</p>${s ? `<h1>${L.hm(s.sleep)}</h1><p>${s.score != null ? `Оценка сна ${s.score} из 100. ` : ""}${n7 ? `В среднем за неделю ${L.hm(n7)}.` : ""}</p>` : "<h1>Нет данных</h1>"}</div>
  ${chart("Сон", "sleep", L.hm, (l) => (l.need ? `Нужно по Garmin ${L.hm(l.need * 60)}` : "последняя ночь"))}
  ${chart("HRV ночью", "hrv", (v) => `${v} мс`, () => (h ? `Полоса: норма Garmin ${h.hrvLow}–${h.hrvHigh}` : "за 30 дней"), h ? { band: [h.hrvLow, h.hrvHigh] } : {})}
  ${chart("Пульс покоя", "rhr", (v) => `${v}`, () => "ударов в минуту")}
  ${chart("Стресс", "stress", (v) => `${v}`, () => "среднее за день, ниже = спокойнее")}
  ${chart("Body Battery", "bb", (v) => `${v}`, () => "максимум за день")}`;
}

function yearTab(D) {
  // In the first weeks of January the finished year says more than an empty one.
  let y = D.today.slice(0, 4);
  if (D.today.slice(5) < "02-01") y = String(y - 1);
  const Y = L.year(D.acts, y), first = D.acts[0]?.d, cut = first && first > `${y}-01-07`;
  const cal = MON.map((m, i) => { const p = `${y}-${String(i + 1).padStart(2, "0")}`, n = new Date(Date.UTC(+y, i + 1, 0)).getUTCDate(), off = L.gap(L.monday(p + "-01"), p + "-01"); return `<div><p>${m}</p><div>${'<i class="x"></i>'.repeat(off)}${Array.from({ length: n }, (_, k) => { const v = Y.days[`${p}-${String(k + 1).padStart(2, "0")}`] || 0; return `<i class="${v > 60 ? "c" : v > 30 ? "b" : v > 0 ? "a" : ""}"></i>`; }).join("")}</div></div>`; }).join("");
  const top = [...Y.runs].sort((a, b) => b.m - a.m).slice(0, 5), pick = y === D.today.slice(0, 4) ? +D.today.slice(5, 7) - 1 : 11;
  return `<div class="hero"><p>Бег за ${y} год</p><div class="num">${ru(Y.km)}<small>км</small></div><p>${Y.runs.length} ${plural(Y.runs.length, "пробежка", "пробежки", "пробежек")}. Всего ${Y.n} ${plural(Y.n, "тренировка", "тренировки", "тренировок")}, ${ru(Y.hours)} ч.</p>${cut ? `<p class="note">Данные в телефоне начинаются с ${dm(first)}.</p>` : ""}</div>
  ${card("Километры по месяцам", bars(Y.months.map((v, i) => ({ v, text: `${MON[i]}: ${ru(v)} км` })), { start: "янв", end: "дек", pick }))}
  ${card("Каждый день", `<p class="key"><span><i class="cal-a" style="background:#59652f"></i>до 30 мин</span><span><i style="background:#94b22f"></i>30–60</span><span><i class="e"></i>больше часа</span></p><div class="cal">${cal}</div>`)}
  ${card("Самые длинные", top.length ? top.map((a) => `<div class="row"><p>${esc(a.name)}<span>${dm(a.d)}, ${L.clock(a.s)}</span></p><b>${ru(a.m / 1000, 1)} км</b></div>`).join("") : nothing("Пробежек пока нет"))}
  <button class="btn quiet" id="logout" type="button">Выйти и стереть данные с телефона</button>`;
}

const TABS = [["today", "Сегодня", today], ["run", "Бег", run], ["gym", "Зал", gymTab], ["body", "Тело", body], ["year", "Год", yearTab]];
let tab = TABS.some((t) => t[0] === location.hash.slice(1)) ? location.hash.slice(1) : "today";

function draw() {
  const now = L.localToday(), nav = $("#tabs"), view = $("#view");
  $("#date").textContent = new Date().toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" });
  const ready = store.at > 0;
  nav.hidden = !ready || out; $("#refresh").hidden = out || (!ready && !busy);
  if (out) { notice(""); view.innerHTML = `<div class="start"><h1>Твой бег. Твои данные.</h1><p>Прямо из Garmin. Войти можешь только ты.</p><a class="btn" href="login">Войти через GitHub</a></div>`; return; }
  if (!ready) { view.innerHTML = busy ? `<div class="start"><h1>Загружаю твой год</h1><p>Первый раз это занимает дольше обычного.</p></div>` : `<div class="start"><h1>Не получилось загрузить</h1><button class="btn" id="again" type="button">Попробовать ещё раз</button></div>`; return; }
  if (document.activeElement?.closest?.("#goal")) return; // don't wipe what is being typed
  reads.clear();
  nav.innerHTML = TABS.map(([id, name]) => `<button type="button" data-tab="${id}" ${id === tab ? 'aria-current="page"' : ""}>${name}</button>`).join("");
  view.innerHTML = TABS.find((t) => t[0] === tab)[2]({ today: now, days: store.days, acts: L.clean(store.acts) });
}

document.addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.tab) { document.activeElement?.blur(); tab = b.dataset.tab; history.replaceState(null, "", "#" + tab); draw(); scrollTo(0, 0); }
  if (b.id === "refresh" || b.id === "again") { const p = refresh(); draw(); await p; }
  if (b.id === "logout") {
    try { const r = await fetch("logout", { method: "POST" }); if (!r.ok) throw 0; } catch { notice("Не получилось выйти. Проверь интернет."); scrollTo(0, 0); return; }
    localStorage.removeItem(KEY); store = empty; out = true; draw(); scrollTo(0, 0);
  }
});
document.addEventListener("submit", (e) => {
  if (e.target.id !== "goal") return;
  e.preventDefault();
  const time = $("#g-time").value.trim(), date = $("#g-date").value;
  if (L.parseTime(time) == null) { $("#g-msg").textContent = "Напиши время так: 3:00:00"; return; }
  store = { ...store, goal: { time, date } }; save();
  document.activeElement?.blur(); draw(); scrollTo(0, 0);
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && !out && Date.now() - store.at > STALE) refresh(); });

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
if (Date.now() - store.at > STALE) { const p = refresh(); draw(); await p; } else draw();
