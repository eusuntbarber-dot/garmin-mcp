// Calculations only: no page, no network. Dates are the phone's local dates, YYYY-MM-DD.

const DAY = 864e5;
const ms = (d) => Date.parse(d + "T00:00:00Z");
export const add = (d, n) => new Date(ms(d) + n * DAY).toISOString().slice(0, 10);
export const gap = (a, b) => Math.round((ms(b) - ms(a)) / DAY);
export const monday = (d) => add(d, -((new Date(ms(d)).getUTCDay() + 6) % 7));
export const localToday = (now = new Date()) =>
  [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
const sum = (a) => a.reduce((x, y) => x + (y || 0), 0);
export const avg = (a) => { const v = a.filter((x) => x != null); return v.length ? sum(v) / v.length : null; };

export const isRun = (a) => /running/.test(a.type);
export const isGym = (a) => a.type === "strength_training";
const isFlat = (a) => a.type === "running" || a.type === "treadmill_running";

/** Saunas and stopwatch files are not training; one gym session recorded by two devices counts once. */
export function clean(list) {
  const out = [];
  const unknown = (a) => sum((a.ex || []).filter((e) => e[0] === "UNKNOWN").map((e) => e[2]));
  const min = (a) => +a.t.slice(0, 2) * 60 + +a.t.slice(3);
  for (const a of [...list].sort((x, y) => (x.d + x.t).localeCompare(y.d + y.t))) {
    if (a.type === "meditation" || a.type === "stop_watch") continue;
    const p = out.findLastIndex((x) => isGym(x) && isGym(a) && x.d === a.d && Math.abs(min(x) - min(a)) <= 30);
    if (p >= 0) { if (unknown(a) < unknown(out[p])) out[p] = a; continue; }
    out.push(a);
  }
  return out;
}

/** Recovery and load signals, and what they mean for today. */
export function verdict(days, acts, today) {
  const by = new Map(days.map((d) => [d.d, d]));
  const last = (key, n, from = 0) => Array.from({ length: n }, (_, i) => by.get(add(today, -i - from))?.[key]).filter((v) => v != null);
  const t = by.get(today) || {};
  const signals = [];
  const add1 = (key, label, value, note, state) => signals.push({ key, label, value, note, state });

  // Garmin's own weekly average against its own balanced range, so the app never disagrees with the watch.
  if (t.hrvWeek != null && t.hrvLow != null) add1("hrv", "HRV за 7 дней", `${t.hrvWeek} мс`, `норма Garmin ${t.hrvLow}–${t.hrvHigh}`, t.hrvWeek < t.hrvLow ? "bad" : "ok");
  const rBase = avg(last("rhr", 28, 1));
  if (t.rhr != null && rBase != null) {
    const diff = t.rhr - rBase;
    add1("rhr", "Пульс покоя", `${t.rhr}`, `обычно ${Math.round(rBase)}`, diff >= 5 ? "bad" : "ok");
  }
  const s3 = last("sleep", 3);
  if (t.sleep != null) {
    const mean = avg(s3) / 3600;
    add1("sleep", "Сон", hm(t.sleep), t.score != null ? `оценка ${t.score} из 100` : "прошлая ночь", mean < 7 || (t.score != null && t.score < 60) ? "bad" : "ok");
  }
  const load = (a, b) => sum(acts.filter((x) => { const g = gap(x.d, today); return g >= a && g <= b; }).map((x) => x.load));
  const week = load(0, 6), usual = load(7, 34) / 4;
  let ratio = null;
  if (usual > 0) {
    ratio = week / usual;
    add1("load", "Нагрузка за 7 дней", `${Math.round(ratio * 100)}%`, "от твоей обычной недели", ratio > 1.3 ? "bad" : ratio < 0.8 ? "low" : "ok");
  }
  const recovery = signals.filter((s) => s.key !== "load");
  const bad = signals.filter((s) => s.state === "bad").length;
  let out;
  // Too little recovery data must not read as "all clear".
  if (recovery.length < 2) out = { level: "none", title: "Мало данных за сегодня", text: "Синхронизируй браслет с Garmin Connect и обнови." };
  else if (bad >= 3 || (ratio > 1.5 && bad >= 2)) out = { level: "red", title: "Сегодня отдых", text: "Несколько сигналов сразу хуже нормы. Прогулка или мобильность, без бега." };
  else if (bad >= 1) out = { level: "yellow", title: "Только легко", text: "40–50 минут легко, зоны 1–2. Без интервалов и темпа." };
  else if (ratio != null && ratio < 0.8) out = { level: "blue", title: "Можно добавить", text: "Восстановление в норме, а нагрузки мало. Лёгкая пробежка, объём поднимай постепенно." };
  else out = { level: "green", title: "Готов к работе", text: "Восстановление и нагрузка в норме. Можно ключевую тренировку." };
  return { ...out, signals, ratio };
}

export const hm = (s) => { const m = Math.round(s / 60); return `${Math.floor(m / 60)} ч ${m % 60} мин`; };
export const clock = (s) => { s = Math.round(s); const p = (n) => String(n).padStart(2, "0"); return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`; };
export const pace = (a) => (a.m > 0 ? (a.s / a.m) * 1000 : null);
export const parseTime = (t) => { const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec((t || "").trim()); return m && +m[2] < 60 && +(m[3] || 0) < 60 ? +m[1] * 3600 + +m[2] * 60 + +(m[3] || 0) : null; };

export const MARATHON = 42195;
/** Best recent run turned into a marathon time with Riegel's formula, T2 = T1 × (D2/D1)^1.06. */
export function prediction(acts, today) {
  let best = null;
  for (const a of acts) {
    if (!isRun(a) || a.m < 4900 || !(a.s > 0) || gap(a.d, today) > 120) continue;
    const time = a.s * (MARATHON / a.m) ** 1.06;
    if (!best || time < best.time) best = { time, run: a };
  }
  return best;
}

/** Monday-to-Sunday weeks, oldest first; the last one is the current week. */
export function weeks(acts, today, n) {
  const w0 = monday(today);
  return Array.from({ length: n }, (_, i) => {
    const from = add(w0, -7 * (n - 1 - i)), to = add(from, 6);
    const all = acts.filter((a) => a.d >= from && a.d <= to), runs = all.filter(isRun);
    const z = [0, 1, 2, 3, 4].map((k) => sum(runs.map((r) => r.z[k]))), tot = sum(z);
    return { from, to, now: i === n - 1, km: sum(runs.map((r) => r.m)) / 1000, long: Math.max(0, ...runs.map((r) => r.m)) / 1000, runs: runs.length, z: tot ? z.map((x) => x / tot) : null, zs: z };
  });
}

/** Share of running time in heart-rate zones 1-2 over the last n days. */
export function easyShare(acts, today, n = 28) {
  const z = [0, 0, 0, 0, 0];
  for (const a of acts) if (isRun(a) && gap(a.d, today) < n) a.z.forEach((v, i) => (z[i] += v));
  const t = sum(z);
  return t ? (z[0] + z[1]) / t : null;
}

/** Average pace per month on flat runs of 6 km or more at a heart rate of 145-158. */
export function paceTrend(acts) {
  const m = new Map();
  for (const a of acts) {
    if (!isFlat(a) || a.m < 6000 || !(a.hr >= 145 && a.hr <= 158) || a.up >= 120) continue;
    const k = a.d.slice(0, 7);
    m.set(k, [...(m.get(k) || []), pace(a)]);
  }
  return [...m].sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => ({ month: k, pace: avg(v), n: v.length }));
}

const MUSCLES = {
  BENCH_PRESS: ["Грудь", "Трицепс", "Плечи"], PUSH_UP: ["Грудь", "Трицепс", "Плечи"], FLYE: ["Грудь"],
  PULL_UP: ["Спина", "Бицепс"], ROW: ["Спина", "Бицепс"], SHRUG: ["Спина"], CURL: ["Бицепс"],
  LATERAL_RAISE: ["Плечи"], SHOULDER_PRESS: ["Плечи", "Трицепс"], TRICEPS_EXTENSION: ["Трицепс"],
  LUNGE: ["Ноги", "Ягодицы"], SQUAT: ["Ноги", "Ягодицы"], DEADLIFT: ["Ноги", "Ягодицы", "Спина"], LEG_PRESS: ["Ноги"], LEG_CURL: ["Ноги"],
  CALF_RAISE: ["Икры"], PLYO: ["Ноги", "Икры"], HIP_RAISE: ["Ягодицы"], CRUNCH: ["Пресс"], SIT_UP: ["Пресс"], PLANK: ["Пресс"], CORE: ["Пресс"], LEG_RAISE: ["Пресс"],
};
const NAMES = {
  BENCH_PRESS: "Жим лёжа", PUSH_UP: "Отжимания", FLYE: "Разводка", PULL_UP: "Подтягивания", LAT_PULLDOWN: "Тяга верхнего блока", ROW: "Тяга", SEATED_CABLE_ROW: "Тяга сидя",
  SHRUG: "Шраги", CURL: "Бицепс", LATERAL_RAISE: "Махи в стороны", SHOULDER_PRESS: "Жим вверх", TRICEPS_EXTENSION: "Трицепс", BENCH_DIP: "Отжимания от скамьи",
  LUNGE: "Выпады", SQUAT: "Приседания", DEADLIFT: "Становая", BOX_JUMP: "Прыжки на тумбу", PLYO: "Прыжки", BURPEE: "Бёрпи", SIT_UP: "Пресс", CRUNCH: "Скручивания", PLANK: "Планка", BANDED_EXERCISES: "Упражнения с резиной", LEG_PRESS: "Жим ногами", CALF_RAISE: "Подъём на носки", CABLE_CROSSOVER: "Кроссовер",
};
export const exName = ([cat, sub]) => NAMES[sub] || NAMES[cat] || cat.replace(/_/g, " ").toLowerCase();

export function gym(acts, today, n = 28) {
  const all = acts.filter(isGym), recent = all.filter((a) => gap(a.d, today) < n);
  const muscles = Object.fromEntries(["Грудь", "Спина", "Плечи", "Бицепс", "Трицепс", "Пресс", "Ноги", "Ягодицы", "Икры"].map((m) => [m, 0]));
  let sets = 0, unknown = 0;
  for (const a of recent) for (const e of a.ex) {
    sets += e[2];
    if (e[0] === "UNKNOWN") unknown += e[2];
    for (const m of MUSCLES[e[0]] || []) muscles[m] += e[2];
  }
  return { sessions: recent.length, sets, unknown, muscles: Object.entries(muscles).sort((a, b) => b[1] - a[1]), last: all.slice(-6).reverse() };
}

export function year(acts, y) {
  const list = acts.filter((a) => a.d.startsWith(y)), runs = list.filter(isRun);
  const months = Array(12).fill(0), days = {};
  for (const r of runs) months[+r.d.slice(5, 7) - 1] += r.m / 1000;
  for (const a of list) days[a.d] = (days[a.d] || 0) + a.s / 60;
  return { n: list.length, runs, km: sum(runs.map((r) => r.m)) / 1000, hours: sum(list.map((a) => a.s)) / 3600, months, days, longest: runs.reduce((a, r) => (!a || r.m > a.m ? r : a), null) };
}

/** Replaces everything from `from` on with the fresh rows, so edits and deletions in Garmin show up. */
export const merge = (old, fresh, from) => [...old.filter((x) => x.d < from), ...fresh].sort((a, b) => a.d.localeCompare(b.d));

/** Fitness (42 days), fatigue (7 days) and form from Garmin's training load. Form uses the day before, as usual. */
export function fitness(acts, today, n) {
  const load = new Map();
  for (const a of acts) load.set(a.d, (load.get(a.d) || 0) + (a.load || 0));
  const out = [];
  let ctl = 0, atl = 0;
  if (!acts.length) return out;
  for (let d = acts[0].d; d <= today; d = add(d, 1)) {
    const tsb = ctl - atl, x = load.get(d) || 0;
    ctl += (x - ctl) / 42; atl += (x - atl) / 7;
    out.push({ d, ctl, atl, tsb });
  }
  // The first 42 days have no history behind them, so they would read too low.
  return out.length > 60 ? out.slice(42).slice(-n) : [];
}

export const kind = (a) => (isRun(a) ? "run" : isGym(a) ? "gym" : /cycling|biking|ride/.test(a.type) ? "ride" : "other");
export function split(acts, today, n) {
  const h = { run: 0, gym: 0, ride: 0, other: 0 };
  for (const a of acts) if (gap(a.d, today) < n) h[kind(a)] += a.s / 3600;
  return h;
}
