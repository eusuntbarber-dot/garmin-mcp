import * as L from "./logic.js";

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const KEY = "sasha-os", HISTORY = 400, DAYS_KEPT = 90, STALE = 10 * 60e3;
const MON = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const dm = (d) => `${+d.slice(8)} ${MON[+d.slice(5, 7) - 1]}`;
const ru = (n, k = 0) => n.toLocaleString("ru-RU", { minimumFractionDigits: k, maximumFractionDigits: k });
const plural = (n, one, few, many) => (n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? few : many);

/* ---------- saved on this phone only ---------- */
const empty = { days: [], acts: [], at: 0, goal: { time: "3:00:00", date: "" }, bg: "zurich" };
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
  b.disabled = true; b.innerHTML = "<span>Обновляю…</span>";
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
  } finally { busy = false; b.disabled = false; b.innerHTML = "<span>Обновить</span>"; draw(); }
}

/* ---------- charts: tap or drag to read a value ---------- */
const reads = new Map();
let uid = 0;
function bars(items, { start, end, kind = "run", pick = items.length - 1 }) {
  const id = "c" + uid++, max = Math.max(...items.map((x) => x.v), 1);
  reads.set(id, items.map((x) => x.text));
  return `<div class="bars t-${kind}" data-c="${id}">${items.map((x, i) => `<button type="button" data-i="${i}" class="${i === pick ? "on" : ""}" aria-label="${esc(x.text)}"><i style="height:${(x.v / max) * 100}%"></i></button>`).join("")}</div>
  <div class="axis"><span>${esc(start)}</span><span>${esc(end)}</span></div><p class="read" id="${id}">${esc(items[pick]?.text)}</p>`;
}
/** series: [{ v: [numbers], color }], texts: one line of text per point */
function lines(series, texts, { band, flip, zero, start, end }) {
  const all = series.flatMap((s) => s.v), W = 320, H = 116, id = "c" + uid++, n = texts.length;
  let lo = Math.min(...all, ...(band || []), ...(zero ? [0] : [])), hi = Math.max(...all, ...(band || []));
  const pad = (hi - lo || 1) * 0.1; lo -= pad; hi += pad;
  const x = (i) => (n > 1 ? (i / (n - 1)) * W : W / 2), y = (v) => { const q = (v - lo) / (hi - lo); return (flip ? q : 1 - q) * H; };
  const pts = series.map((s) => s.v.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`));
  reads.set(id, texts);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" data-c="${id}" data-n="${n}" role="img" aria-label="${esc(texts.at(-1))}">
  ${band ? `<rect x="0" y="${y(band[1])}" width="${W}" height="${y(band[0]) - y(band[1])}" fill="#fff" opacity=".13" rx="5"/>` : ""}
  ${zero ? `<line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="#fff" opacity=".35" stroke-dasharray="3 5"/>` : ""}
  ${pts.map((p, k) => `<polyline points="${p.join(" ")}" stroke="${series[k].color}"/><circle data-p="${p.join(" ")}" cx="${p.at(-1).split(",")[0]}" cy="${p.at(-1).split(",")[1]}" r="4.5" fill="${series[k].color}" stroke="#14171a" stroke-width="1.5"/>`).join("")}</svg>
  <div class="axis"><span>${esc(start)}</span><span>${esc(end)}</span></div><p class="read" id="${id}">${esc(texts.at(-1))}</p>`;
}
/** One star per run: left to right is the date, size is distance, colour is pace. Height only spreads the stars. */
function sky(runs, y) {
  const W = 340, H = 230, id = "c" + uid++, good = runs.filter((r) => r.m > 500), t0 = y + "-01-01";
  if (!good.length) return "";
  const ps = good.map(L.pace).sort((a, b) => a - b), q = (f) => ps[Math.floor(f * (ps.length - 1))], cols = ["#d9fffa", "#7cf3e4", "#2dd4bf", "#1f9c8d", "#17695f"];
  const stars = good.map((r) => { const p = L.pace(r), k = [0.2, 0.4, 0.6, 0.8].filter((f) => p > q(f)).length, h = (Math.sin(r.id % 9973) + 1) / 2, h2 = (Math.sin((r.id % 7919) * 1.7) + 1) / 2;
    return { x: 14 + (L.gap(t0, r.d) / 365) * (W - 28), y: 30 + ((h + h2) / 2) * 150, r: 1.6 + Math.sqrt(r.m / 1000) * 1.1, c: cols[k], text: `${dm(r.d)}: ${ru(r.m / 1000, 1)} км, ${L.clock(p)} на км` }; });
  reads.set(id, stars.map((s) => s.text));
  const last = stars.at(-1);
  return `<svg class="sky" viewBox="0 0 ${W} ${H}" data-c="${id}" role="img" aria-label="Галактика: ${good.length} пробежек за год">
  <defs>${cols.map((c, i) => `<radialGradient id="g${i}"><stop offset="0" stop-color="${c}" stop-opacity=".38"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join("")}</defs>
  ${stars.map((s) => `<circle cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="${(s.r * 3.2).toFixed(1)}" fill="url(#g${cols.indexOf(s.c)})"/>`).join("")}
  ${stars.map((s) => `<circle class="star" cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="${s.r.toFixed(1)}" fill="${s.c}"/>`).join("")}
  <circle class="pick" cx="${last.x}" cy="${last.y}" r="11" fill="none" stroke="#fff" stroke-width="1.5"/>
  ${[0, 3, 6, 9].map((m) => `<text x="${14 + (m / 12) * (W - 28)}" y="${H - 12}">${MON[m]}</text>`).join("")}</svg>
  <p class="read" id="${id}">${esc(last.text)}</p>
  <p class="key"><span>быстрее</span>${cols.map((c) => `<i style="--c:${c}"></i>`).join("")}<span>медленнее</span></p>`;
}
function ring(parts) {
  const tot = parts.reduce((a, p) => a + p.h, 0) || 1, C = 2 * Math.PI * 44;
  let at = 0;
  return `<svg viewBox="0 0 112 112" aria-hidden="true">${parts.map((p) => { const len = (p.h / tot) * C, o = `<circle class="t-${p.k}" cx="56" cy="56" r="44" fill="none" stroke="var(--c)" stroke-width="13" stroke-dasharray="${Math.max(len - 2, 0.5)} ${C}" stroke-dashoffset="${-at}" transform="rotate(-90 56 56)"/>`; at += len; return o; }).join("")}</svg>`;
}
for (const t of ["pointerdown", "pointermove"]) document.addEventListener(t, (e) => {
  const s = e.target.closest?.("svg[data-c]");
  if (!s) return;
  const r = s.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width;
  let i = 0;
  if (s.dataset.n) {
    i = Math.max(0, Math.min(s.dataset.n - 1, Math.round(fx * (s.dataset.n - 1))));
    s.querySelectorAll("circle[data-p]").forEach((c) => { const [x, y] = c.dataset.p.split(" ")[i].split(","); c.setAttribute("cx", x); c.setAttribute("cy", y); });
  } else {
    const b = s.viewBox.baseVal, px = fx * b.width, py = ((e.clientY - r.top) / r.height) * b.height, st = [...s.querySelectorAll(".star")];
    const dist = st.map((c) => (c.getAttribute("cx") - px) ** 2 + (c.getAttribute("cy") - py) ** 2);
    i = dist.indexOf(Math.min(...dist));
    $(".pick", s).setAttribute("cx", st[i].getAttribute("cx")); $(".pick", s).setAttribute("cy", st[i].getAttribute("cy"));
  }
  $("#" + s.dataset.c).textContent = reads.get(s.dataset.c)[i];
});

/* ---------- screens: { a, b, facts, cards } ---------- */
const card = (title, pill, body, { foot = "Garmin", wide, state = "" } = {}) => ({ title, pill, body, foot, wide, state });
const big = (v, unit = "") => `<p class="big">${v}${unit ? `<small>${unit}</small>` : ""}</p>`;
const row = (cls, name, note, value, extra) => `<div class="r ${cls}"><i></i><p>${esc(name)}${note ? `<span>${esc(note)}</span>` : ""}</p><p class="m">${esc(value)}${extra ? `<span>${esc(extra)}</span>` : ""}</p></div>`;
const list = (rows) => `<div class="list">${rows.join("")}</div>`;
const none = (t) => `<p class="sub">${t}</p>`;
const pl = { runs: (n) => `${n} ${plural(n, "пробежка", "пробежки", "пробежек")}`, sess: (n) => `${n} ${plural(n, "тренировка", "тренировки", "тренировок")}`, days: (n) => `${n} ${plural(n, "день", "дня", "дней")}` };
const amount = (a) => (a.m > 0 && !L.isGym(a) ? `${ru(a.m / 1000, 1)} км` : `${Math.round(a.s / 60)} мин`);
const session = (a) => row("t-" + L.kind(a), a.name, `${dm(a.d)}${a.hr ? `, пульс ${a.hr}` : ""}`, amount(a), L.isRun(a) && a.m > 0 ? `${L.clock(L.pace(a))} /км` : "");
const sign = (n) => (n > 0 ? "+" : n < 0 ? "−" : "") + ru(Math.abs(n), 1);
const WHY = { hrv: "HRV ниже нормы.", rhr: "Пульс покоя выше обычного.", sleep: "Мало сна.", load: "Нагрузка выросла резко." };

function today(D) {
  const v = L.verdict(D.days, D.acts, D.today), a = D.acts.at(-1), ws = L.weeks(D.acts, D.today, 13), w = ws.at(-1), t = D.days.find((x) => x.d === D.today), bad = v.signals.filter((s) => s.state === "bad"), f = L.fitness(D.acts, D.today, 1)[0];
  const level = { green: ["ok", "Норма"], blue: ["low", "Свежий"], yellow: ["bad", "Внимание"], red: ["bad", "Отдых"], none: ["", "Нет данных"] }[v.level];
  return { a: v.title + ".", b: bad.length ? WHY[bad[0].key] : v.level === "blue" ? "Нагрузки мало." : v.level === "green" ? "Всё в норме." : "", facts: [v.text], cards: [
    v.signals.length && card("Восстановление", level[1], list([...v.signals.map((s) => row("i-" + s.state, s.label, s.note, s.value)), ...(f ? [row(f.tsb < -20 ? "i-bad" : "i-ok", "Форма", "фитнес минус усталость", sign(f.tsb))] : [])]), { state: level[0], foot: "Garmin. Подсказка по данным, не диагноз" }),
    a && card("Последняя тренировка", dm(a.d), `${a.m > 0 && !L.isGym(a) ? big(ru(a.m / 1000, 1), "км") : big(Math.round(a.s / 60), "мин")}<p class="sub">${esc(a.name)}</p>${list([a.m > 0 && L.isRun(a) && row("t-run", "Темп", "", `${L.clock(L.pace(a))} /км`), row("t-run", "Время", "", L.clock(a.s)), a.hr && row("t-run", "Средний пульс", "", a.hr), a.load && row("t-run", "Нагрузка", "", a.load)].filter(Boolean))}`),
    card("Эта неделя", `с ${dm(w.from)}`, big(ru(w.km, 1), "км") + bars(ws.map((x) => ({ v: x.km, text: `${x.now ? "Эта неделя" : `${dm(x.from)} – ${dm(x.to)}`}: ${ru(x.km, 1)} км` })), { start: dm(ws[0].from), end: "сейчас" }), { foot: "Garmin, только бег" }),
    card("Шаги", t?.sync ? `на ${esc(t.sync.slice(11))}` : "сегодня", t?.steps != null ? big(ru(t.steps)) : none("Ещё нет данных за сегодня.")),
  ] };
}

function run(D) {
  const g = store.goal, target = L.parseTime(g.time), p = L.prediction(D.acts, D.today), ws = L.weeks(D.acts, D.today, 13), mean = L.avg(ws.slice(0, 12).map((w) => w.km)), long = Math.max(...ws.map((w) => w.long));
  const easy = L.easyShare(D.acts, D.today), tr = L.paceTrend(D.acts), left = g.date ? L.gap(D.today, g.date) : null, diff = p && target ? p.time - target : null, zw = ws.slice(-8).filter((w) => w.z), fit = L.fitness(D.acts, D.today, 120), f = fit.at(-1);
  const m = (s) => MON[+s.slice(5, 7) - 1];
  return { a: p ? `Марафон: ${L.clock(p.time)}.` : "Прогноза пока нет.", b: diff == null ? "" : diff > 0 ? `До ${g.time} ещё ${L.clock(diff)}.` : `Быстрее цели ${g.time}.`,
    facts: [left != null && left >= 0 && `до старта ${pl.days(left)}`, `${ru(mean)} км в неделю`, `длинная ${ru(long, 1)} км`].filter(Boolean), cards: [
    card("Путь к цели", g.time, p ? `${big(L.clock(p.time))}<p class="sub">Потенциал по скорости: ${dm(p.run.d)}, ${ru(p.run.m / 1000, 1)} км за ${L.clock(p.run.s)}.</p>${list([row(long >= 28 ? "i-ok" : "i-bad", "Самая длинная", "за 12 недель", `${ru(long, 1)} км`), row(mean >= 50 ? "i-ok" : "i-bad", "Средний объём", "12 полных недель", `${ru(mean)} км`)])}` : none("Нужна пробежка от 5 км за последние 120 дней."), { foot: "Формула Ригеля. Мои ориентиры для марафона: длинная от 28 км, объём от 50 км в неделю" }),
    f && card("Фитнес и усталость", f.tsb > 5 ? "Свежий" : f.tsb < -20 ? "Устал" : "Баланс", `${big(ru(f.ctl, 1), "фитнес")}<p class="key"><span><i style="--c:#86a7ff"></i>фитнес</span><span><i style="--c:#fff"></i>усталость</span><span><i style="--c:#4ade80"></i>форма</span></p>${lines([{ v: fit.map((x) => x.atl), color: "#fff" }, { v: fit.map((x) => x.ctl), color: "#86a7ff" }, { v: fit.map((x) => x.tsb), color: "#4ade80" }], fit.map((x) => `${dm(x.d)}: ${ru(x.ctl)} / ${ru(x.atl)} / ${sign(x.tsb)}`), { zero: true, start: dm(fit[0].d), end: dm(f.d) })}`, { state: f.tsb < -20 ? "bad" : "ok", foot: "Расчёт по нагрузке Garmin, средние за 42 и 7 дней", wide: true }),
    card("Лёгкий бег", "28 дней", easy == null ? none("Нет данных о зонах.") : `${big(Math.round(easy * 100), "% в зонах 1–2")}<p class="key"><span><i class="z0"></i>зоны 1–2</span><span><i class="z1"></i>зона 3</span><span><i class="z2"></i>зоны 4–5</span></p><div class="list">${zw.map((w) => { const q = [w.z[0] + w.z[1], w.z[2], w.z[3] + w.z[4]]; return `<div class="zone"><span>${dm(w.from)}</span><div>${q.map((x, i) => (x > 0.004 ? `<i class="z${i}" style="flex:${x}"></i>` : "")).join("")}</div><span class="m">${Math.round(q[0] * 100)}%</span></div>`; }).join("")}</div>`, { foot: "Зоны Garmin. Ориентир около 80%" }),
    tr.length > 1 && card("Темп при том же пульсе", "145–158", big(L.clock(tr.at(-1).pace), "на км") + lines([{ v: tr.map((x) => x.pace), color: "#2dd4bf" }], tr.map((x) => `${m(x.month)} ${x.month.slice(0, 4)}: ${L.clock(x.pace)}, ${pl.runs(x.n)}`), { flip: true, start: m(tr[0].month), end: m(tr.at(-1).month) }), { foot: "Ровные пробежки от 6 км. Выше = быстрее" }),
    card("Последние тренировки", "10", list(D.acts.slice(-10).reverse().map(session))),
    card("Моя цель", left != null && left >= 0 ? pl.days(left) : "дата?", `<form id="goal"><label>Время на марафоне<input id="g-time" autocomplete="off" placeholder="3:00:00" value="${esc(g.time)}"></label><label>Дата старта<input id="g-date" type="date" value="${esc(g.date)}"></label><button class="btn">Сохранить</button><p id="g-msg" class="sub" role="status"></p></form>`, { foot: "Хранится только на этом телефоне" }),
  ] };
}

function gymTab(D) {
  const g = L.gym(D.acts, D.today), max = Math.max(...g.muscles.map((m) => m[1]), 1), top = g.muscles[0], weak = g.muscles.filter((m) => !m[1]).map((m) => m[0].toLowerCase());
  return { a: `${g.sets} ${plural(g.sets, "подход", "подхода", "подходов")} за 28 дней.`, b: g.sets && weak.length ? `Мало: ${weak.slice(0, 2).join(" и ")}.` : "", facts: [pl.sess(g.sessions), top[1] ? `больше всего: ${top[0].toLowerCase()}` : ""].filter(Boolean), cards: [
    card("Подходы по мышцам", "28 дней", `<div class="list t-gym">${g.muscles.map(([m, n]) => `<div class="hb"><span>${m}</span><u><i style="width:${(n / max) * 100}%"></i></u><span class="m">${n}</span></div>`).join("")}</div>`, { foot: `Упражнения определяет Garmin${g.unknown ? `, не распознано подходов: ${g.unknown}` : ""}. Один подход может работать на несколько мышц` }),
    card("Последние тренировки", String(g.last.length), g.last.length ? list(g.last.map((a) => { const k = a.ex.filter((e) => e[0] !== "UNKNOWN" && e[2]); return row("t-gym", dm(a.d), k.map((e) => `${L.exName(e)} ×${e[2]}`).join(", ") || "Упражнения не распознаны", `${Math.round(a.s / 60)} мин`); })) : none("Силовых пока нет."), { wide: true }),
  ] };
}

function body(D) {
  const N = 30, col = "#86a7ff", h = D.days.findLast((x) => x.hrvLow != null), s = D.days.findLast((x) => x.sleep != null), n7 = L.avg(D.days.filter((x) => L.gap(x.d, D.today) < 7).map((x) => x.sleep));
  const chart = (title, k, f, unit, foot, opt = {}) => {
    const p = D.days.filter((x) => x[k] != null && L.gap(x.d, D.today) < N), l = p.at(-1);
    return p.length > 1 ? card(title, l.d === D.today ? "сегодня" : dm(l.d), big(f(l[k]), unit) + lines([{ v: p.map((x) => x[k]), color: opt.color || col }], p.map((x) => `${dm(x.d)}: ${f(x[k])}`), { band: opt.band, start: dm(p[0].d), end: dm(l.d) }), { foot }) : card(title, "", none("Мало данных."));
  };
  return { a: s ? `Сон ${L.hm(s.sleep)}.` : "Данных о сне нет.", b: s?.score != null ? `Оценка ${s.score}.` : "", facts: [s && s.d !== D.today && `ночь на ${dm(s.d)}`, n7 && `в среднем за неделю ${L.hm(n7)}`].filter(Boolean), cards: [
    chart("Сон", "sleep", L.hm, "", s?.need ? `Garmin. Нужно ${L.hm(s.need * 60)}` : "Garmin"),
    chart("HRV ночью", "hrv", String, "мс", h ? `Полоса: норма Garmin ${h.hrvLow}–${h.hrvHigh}` : "Garmin", { color: "#2dd4bf", band: h && [h.hrvLow, h.hrvHigh] }),
    chart("Пульс покоя", "rhr", String, "уд/мин", "Garmin", { color: "#ff8a7a" }),
    chart("Стресс", "stress", String, "из 100", "Среднее за день. Ниже = спокойнее", { color: "#ffb84d" }),
    chart("Body Battery", "bb", String, "из 100", "Максимум за день", { color: "#4ade80" }),
  ] };
}

function yearTab(D) {
  // In January the finished year says more than an empty one.
  let y = D.today.slice(0, 4);
  if (D.today.slice(5) < "02-01") y = String(y - 1);
  const Y = L.year(D.acts, y), first = D.acts[0]?.d, cut = first && first > `${y}-01-07`, pick = y === D.today.slice(0, 4) ? +D.today.slice(5, 7) - 1 : 11, top = [...Y.runs].sort((a, b) => b.m - a.m).slice(0, 6);
  const inYear = D.acts.filter((a) => a.d.startsWith(y)), h = L.split(inYear, D.today, 1e4), NAME = { run: "Бег", gym: "Зал", ride: "Велосипед", other: "Другое" }, parts = Object.keys(h).map((k) => ({ k, h: h[k] })).filter((p) => p.h > 0);
  const cal = MON.map((m, i) => { const p = `${y}-${String(i + 1).padStart(2, "0")}`, n = new Date(Date.UTC(+y, i + 1, 0)).getUTCDate(), off = L.gap(L.monday(p + "-01"), p + "-01"); return `<div><p>${m}</p><div>${'<i class="x"></i>'.repeat(off)}${Array.from({ length: n }, (_, k) => { const v = Y.days[`${p}-${String(k + 1).padStart(2, "0")}`] || 0; return `<i class="${v > 60 ? "c" : v > 30 ? "b" : v > 0 ? "a" : ""}"></i>`; }).join("")}</div></div>`; }).join("");
  return { a: `${ru(Y.hours)} ${plural(Math.round(Y.hours), "час", "часа", "часов")} за ${y}.`, b: `${ru(Y.km)} км бегом.`, facts: [pl.sess(Y.n), `${Object.keys(Y.days).length} активных дней`, cut && `данные с ${dm(first)}`].filter(Boolean), cards: [
    card("Галактика пробежек", pl.runs(Y.runs.length), big(ru(Y.km), `км за ${y}`) + sky(Y.runs, y), { foot: "Одна звезда = одна пробежка. Размер = дистанция, высота ничего не значит", wide: true }),
    card("Километры по месяцам", y, big(ru(Math.max(...Y.months)), "км в лучшем месяце") + bars(Y.months.map((v, i) => ({ v, text: `${MON[i]}: ${ru(v)} км` })), { start: "янв", end: "дек", pick })),
    card("Каждый день", `${Object.keys(Y.days).length} дн.`, `<p class="key"><span><i class="a"></i>до 30 мин</span><span><i class="b"></i>30–60</span><span><i class="c"></i>больше часа</span></p><div class="cal">${cal}</div>`),
    card("Виды спорта", `${ru(Y.hours)} ч`, `<div class="ring">${ring(parts)}${list(parts.map((p) => row("t-" + p.k, NAME[p.k], "", `${ru(p.h, 1)} ч`)))}</div>`),
    card("Самые длинные", "Топ 6", top.length ? list(top.map(session)) : none("Пробежек пока нет.")),
  ] };
}

/* ---------- frame ---------- */
const TABS = [
  ["today", "Сегодня", today, '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>'],
  ["run", "Бег", run, '<path d="M3 12h4l3-8 4 16 3-8h4"/>'],
  ["gym", "Зал", gymTab, '<path d="M4 9v6M7 6v12M17 6v12M20 9v6M7 12h10"/>'],
  ["body", "Тело", body, '<path d="M12 20S4 15 4 9.3A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8 2.3C20 15 12 20 12 20z"/>'],
  ["year", "Год", yearTab, '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>'],
];
const BGS = [
  ["zurich", "Озеро", "Daniel Lerman", "a-body-of-water-with-trees-and-mountains-in-the-background-_OGXPAB7nbo"],
  ["mountains", "Горы", "Ilia Bronskiy", "matterhorn-reflected-in-tranquil-lake-at-sunrise-zermatt-7bYsjkMTqpw"],
  ["sunset", "Закат", "Jordan Self", "golden-sunset-over-a-rocky-ocean-coast-with-waves-PTyk3eRB77U"],
  ["kona", "Океан", "Elvis Gomez", "concrete-walkway-by-the-ocean-with-waves-and-distant-town-ZIj21J90wus"],
];
let tab = TABS.some((t) => t[0] === location.hash.slice(1)) ? location.hash.slice(1) : "today";
const paintBg = () => { $("#bg").style.backgroundImage = `url(bg/${(BGS.find((b) => b[0] === store.bg) || BGS[0])[0]}.jpg)`; };

function draw(enter) {
  const nav = $("#tabs"), view = $("#view"), ready = store.at > 0;
  $("#date").textContent = new Date().toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" });
  nav.hidden = !ready || out; $("#refresh").hidden = out || (!ready && !busy);
  if (out) { notice(""); view.innerHTML = `<div class="start"><h1>Твой бег. <em>Твои данные.</em></h1><p>Прямо из Garmin. Войти можешь только ты.</p><a class="btn" href="login">Войти через GitHub</a></div>`; return; }
  if (!ready) { view.innerHTML = busy ? `<div class="start"><h1>Загружаю <em>твой год</em></h1><p>Первый раз это занимает дольше обычного.</p></div>` : `<div class="start"><h1>Не получилось загрузить</h1><button class="btn" id="again" type="button">Попробовать ещё раз</button></div>`; return; }
  if (document.activeElement?.closest?.("#goal")) return; // don't wipe what is being typed
  reads.clear();
  nav.innerHTML = TABS.map(([id, name, , icon]) => `<button type="button" data-tab="${id}" aria-label="${name}" ${id === tab ? 'aria-current="page"' : ""}><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><b>${name}</b></button>`).join("") + `<button type="button" id="open-set" aria-label="Настройки"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg></button>`;
  const s = TABS.find((t) => t[0] === tab)[2]({ today: L.localToday(), days: store.days, acts: L.clean(store.acts) });
  view.innerHTML = `<div class="head"><h1>${esc(s.a)} <em>${esc(s.b)}</em></h1><p class="facts">${s.facts.map(esc).join("<i>/</i>")}</p></div>
  <div class="grid ${enter === true ? "enter" : ""}">${s.cards.filter(Boolean).map((c, i) => `<section class="card ${c.wide ? "wide" : ""}" style="--i:${i}"><header><h2>${esc(c.title)}</h2>${c.pill ? `<span class="pill ${c.state}">${esc(c.pill)}</span>` : ""}</header>${c.body}<p class="foot">${esc(c.foot)}</p></section>`).join("")}</div>`;
}

function drawSettings() {
  const cur = BGS.find((b) => b[0] === store.bg) || BGS[0];
  $("#set").innerHTML = `<h2 id="set-t">Фон</h2><div class="bgs">${BGS.map(([id, n]) => `<button type="button" data-bg="${id}" aria-pressed="${id === cur[0]}" style="background-image:url(bg/${id}-s.jpg)">${n}</button>`).join("")}</div>
  <p class="sub">Фото: <a href="https://unsplash.com/photos/${cur[3]}" target="_blank" rel="noopener">${cur[2]}, Unsplash</a></p>
  <p class="sub">Последнее обновление: ${new Date(store.at).toLocaleString("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</p>
  <div class="acts"><button class="btn" type="button" id="close-set">Готово</button><button class="btn glass" type="button" id="logout">Выйти и стереть данные</button></div>`;
}

document.addEventListener("click", async (e) => {
  if (e.target.id === "set") { e.target.close(); return; } // tap outside
  const b = e.target.closest("button");
  if (!b) return;
  if (b.parentElement.dataset.c) {
    b.parentElement.querySelectorAll(".on").forEach((n) => n.classList.remove("on"));
    b.classList.add("on");
    $("#" + b.parentElement.dataset.c).textContent = reads.get(b.parentElement.dataset.c)[+b.dataset.i];
  }
  if (b.dataset.tab) { document.activeElement?.blur(); tab = b.dataset.tab; history.replaceState(null, "", "#" + tab); draw(true); scrollTo(0, 0); }
  if (b.id === "refresh" || b.id === "again") { const p = refresh(); draw(); await p; }
  if (b.id === "open-set") { drawSettings(); $("#set").showModal(); }
  if (b.id === "close-set") $("#set").close();
  if (b.dataset.bg) { store = { ...store, bg: b.dataset.bg }; save(); paintBg(); drawSettings(); $(`[data-bg=${store.bg}]`).focus(); }
  if (b.id === "logout") {
    $("#set").close();
    try { const r = await fetch("logout", { method: "POST" }); if (!r.ok) throw 0; } catch { notice("Не получилось выйти. Проверь интернет."); scrollTo(0, 0); return; }
    localStorage.removeItem(KEY); store = empty; out = true; paintBg(); draw(); scrollTo(0, 0);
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

paintBg();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
if (Date.now() - store.at > STALE) { const p = refresh(); draw(true); await p; } else draw(true);
