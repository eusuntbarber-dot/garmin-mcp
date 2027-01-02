// The next post or training on a race bib, and the plan of the coming days, from Google Calendar.
const settingsOf = ctx => ctx.settings ?? Object.fromEntries(Object.entries(widget.settings).map(([key, s]) => [key, s.default]));
const FULL = { maxWidth: "infinity", maxHeight: "infinity" }, LEFT = { maxWidth: "infinity", frameAlign: "leading" }, P = { privacy: true };
const DAY = 86400000, HOUR = 3600000, TEN = 600000, EVERY = 30, LATE = (EVERY * 2 + 1) * 60000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const partsOf = day => { const d = new Date(day * DAY); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, n: d.getUTCDate(), weekday: d.getUTCDay() }; };
const daysFrom = (first, n) => Array.from({ length: n }, (_, i) => first + i);

const MONTHS = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"], WEEK = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
const date = day => partsOf(day).n + " " + MONTHS[partsOf(day).month - 1], wd = day => WEEK[partsOf(day).weekday];

const ground = { light: "#1B57B5", dark: "#102A56" }, ink = "#FFFFFF", gray = "#FFFFFFC7", bib = { light: "#FFFFFF", dark: "#E8EEF8" }, band = { light: "#FFD45C", dark: "#F2C64B" }, dark = "#12233F";
const base = { containerBackground: { linear: [ground, ground] }, tint: band, color: ink, design: "rounded", lineGap: 3, padding: 4, ...FULL };
const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o });
const again = o => Button({ action: "refresh" }, Icon("arrow-clockwise", { label: "Обновить", font: 17, color: gray, width: 32, height: 32, ...o }));
const reload = () => Button({ action: "refresh" }, HStack({ background: ink, clip: "capsule", height: 40, padding: { horizontal: 16 } }, t("Обновить", 15, "semibold", { color: { light: "#1B57B5", dark: "#102A56" } })));

// The bib: a yellow band with the day between 2 pin holes, and the big number under it.
const hole = () => Circle({ fill: ground, width: 6, height: 6 });
const Bib = (top, number, { width, height, strip = 28, font = 34, side = null, secret = {}, radius = "concentric" }) =>
  VStack({ spacing: 0, width, height, background: bib, cornerRadius: radius },
    HStack({ spacing: 4, height: strip, maxWidth: "infinity", padding: { horizontal: 10 }, background: band }, hole(), t(top, font > 28 ? 15 : 13, "semibold", { color: dark, maxWidth: "infinity", textAlign: "center", minScale: 0.8, ...secret }), hole()),
    HStack({ spacing: 12, ...FULL, padding: { horizontal: 12 } }, t(number, font, "bold", { color: dark, minScale: 0.6, accentable: true, contentTransition: "numericText", ...(side ? { width: 100, frameAlign: "leading" } : { maxWidth: "infinity", textAlign: "center" }), ...secret }), side));

// Google leaves the list out when there is no event. Another shape is a failure.
const EVENT = /^https:\/\/www\.google\.com\/calendar\/event\?/, safe = u => (EVENT.test(u) && !/[\\\s]/.test(u) ? String(u) : "");
const when = x => (x?.dateTime ? Date.parse(x.dateTime) : x?.date ? new Date(x.date + "T00:00").getTime() : NaN);
const rowsOf = ({ data: d }) => {
  if (d && d.timeZone && d.events === undefined && !d.nextPageToken) return [];
  if (!d || !Array.isArray(d.events)) throw new Error("list_events gave another shape");
  return d.events.filter(e => e && e.status !== "cancelled" && !e.attendees?.some?.(p => p?.self && p.responseStatus === "declined"))
    .map(e => ({ title: String(e.summary || "Без названия").slice(0, 120), a: when(e.start), b: when(e.end), all: !e.start?.dateTime, open: safe(e.htmlLink) })).filter(e => e.b > e.a).sort((x, y) => x.a - y.a);
};
const pick = (list, now) => { const on = list.findLast(e => e.a <= now && e.b > now), next = list.find(e => e.a > now); return on && !(next && next.a - now <= TEN && now - on.a >= TEN) ? on : next; };

// What each family draws: the next event, all events in order, and the words for a day and an hour.
const view = ctx => {
  const { daysAhead, showAllDayEvents } = settingsOf(ctx), now = ctx.now, day = x => dayOf(x, ctx.timeZone), today = day(now), on = e => Math.max(today, day(e.a));
  const list = ctx.state.events.filter(e => e.b > now && on(e) < today + daysAhead && (showAllDayEvents || !e.all));
  const timed = pick(list.filter(e => !e.all), now), whole = list.find(e => e.all), it = timed && !(whole && on(whole) < on(timed)) ? timed : whole;
  const clock = formatOf("ru", { hour: "numeric", minute: "2-digit", hour12: ctx.units.hours === 12, timeZone: ctx.timeZone }), hm = x => clock.format(new Date(x));
  const word = d => (d === today ? "Сегодня" : d === today + 1 ? "Завтра" : wd(d) + ", " + date(d)), live = e => !e.all && e.a <= now;
  return { h12: ctx.units.hours === 12, now, today, on, list: it ? [it, ...list.filter(e => e !== it)] : [], it, hm, word, live, day,
    top: e => (e.all ? "Весь день" : live(e) ? "Идёт до" : word(on(e))), number: e => (e.all ? date(on(e)) : hm(live(e) ? e.b : e.a)),
    line: e => (e.all ? word(on(e)) + ", весь день" : live(e) ? "Идёт до " + hm(e.b) : word(on(e)) + ", " + hm(e.a)) };
};
const opens = (e, node) => (e.open ? Link(e.open, node) : node);

// 2 weeks from today: a day with a plan is a filled tile, today has a ring.
const weeks = (v, width, height) => {
  const days = daysFrom(v.today, 7), all = [...days, ...days.map(d => d + 7)], busy = new Set(v.list.flatMap(e => daysFrom(v.on(e), Math.min(14, Math.max(1, v.day(e.b - 1) - v.on(e) + 1))))), w = (width - 48) / 7, h = Math.min(48, (height - 32) / 2);
  const cell = d => { const full = busy.has(d); return ZStack({ width: w, height: h }, full ? RoundedRectangle({ radius: 10, fill: band, ...P }) : null, d === v.today ? RoundedRectangle({ radius: 10, stroke: ink, lineWidth: 2 }) : null, t(partsOf(d).n, 15, full || d === v.today ? "bold" : "regular", { color: full ? dark : ink })); };
  return VStack({ spacing: 8, width }, HStack({ spacing: 8 }, days.map(d => t(wd(d), 13, "regular", { color: gray, width: w, textAlign: "center" }))), HStack({ spacing: 8 }, all.slice(0, 7).map(cell)), HStack({ spacing: 8 }, all.slice(7).map(cell)));
};

widget = {
  layout: 2,
  settings: {
    daysAhead: { title: "Дней вперёд", type: "number", min: 1, max: 30, step: 1, default: 14 },
    showAllDayEvents: { title: "События на весь день", type: "toggle", default: true },
  },
  initialState: { events: [], at: 0 }, refreshMinutes: EVERY,
  leftOut: { small: ["refresh"] },
  async load(ctx) {
    const from = new Date(ctx.now).setHours(0, 0, 0, 0);
    const r = await connector.call("list_events", { startTime: new Date(from).toISOString(), endTime: new Date(from + 31 * DAY).toISOString(), timeZone: ctx.timeZone, orderBy: "startTime", pageSize: 40 });
    ctx.state.events = rowsOf(r).filter(e => e.b > ctx.now).slice(0, 30);
    ctx.state.at = ctx.now;
  },
  timeline(ctx) {
    const at = ctx.state.events.filter(e => e.b > ctx.now).slice(0, 4).flatMap(e => [e.a - HOUR, e.a - TEN, e.a, e.a + TEN, e.b]);
    return [...new Set([...at, new Date(ctx.now).setHours(24, 0, 1, 0)])].filter(x => x > ctx.now).sort((x, y) => x - y).map(x => ({ at: x, state: {} }));
  },
  relevantNow(ctx) { return ctx.state.events.some(e => !e.all && ctx.now >= e.a - HOUR && ctx.now < e.a + TEN); },
  actions: { async refresh(ctx) { await widget.load(ctx); } },

  render(ctx) {
    const f = ctx.family, v = view(ctx), { it, list } = v, W = ctx.width - 40, H = ctx.height - 40, small = f === "small";
    const head = (label, o = {}) => t(label, 17, "semibold", { ...LEFT, ...o });
    const titled = (label, node) => VStack({ align: "leading", spacing: 8 }, HStack({ height: 32, width: node.w }, head(label), again({ frameAlign: "trailing" })), node.n);

    if (!it) {
      const failed = ctx.loadError && v.now - ctx.state.at > LATE, words = failed ? "Календарь не загрузился" : !ctx.state.at ? "Открываю план" : "В плане пока пусто";
      const today = date(v.today);
      if (small) return VStack({ ...base, align: "leading", spacing: 0 }, Bib("Сегодня", today, { width: W, height: 62, strip: 22, font: 28 }), Spacer({ minLength: 0 }), t(words, 15, "semibold", { lineLimit: 2, textAlign: "leading" }));
      const say = VStack({ align: "leading", spacing: 0, ...FULL, frameAlign: "topLeading" }, t(words, 17, "semibold", { ...LEFT, lineLimit: 2, textAlign: "leading" }), Spacer({ minLength: 0 }), reload());
      if (f === "medium") return HStack({ ...base, spacing: 16 }, Bib("Сегодня", today, { width: 122, height: H }), say);
      const wide = f === "extraWide", w = wide ? (W - 32) / 2 : W, room = (wide ? H : Math.min(H, 318)) - 122 - 24;
      const top = HStack({ spacing: 16, width: w, height: 122 }, Bib("Сегодня", today, { width: 122, height: 122 }), say), grid = weeks(v, w, wide ? H - 40 : room);
      if (wide) return HStack({ ...base, align: "top", spacing: 32 }, VStack({ spacing: 0, width: w, height: H }, Bib("Сегодня", today, { width: w, height: 180, font: 48 }), Spacer({ minLength: 0 }), HStack({ height: 110, width: w }, say)), VStack({ align: "leading", spacing: 16, width: w }, head("Две недели"), grid));
      if (f === "extraLarge") return VStack({ ...base, spacing: 0 }, Bib("Сегодня", today, { width: w, height: 190, font: 48 }), Spacer({ minLength: 0 }), HStack({ height: 100, width: w }, say), Spacer({ minLength: 0 }), weeks(v, w, 150));
      return VStack({ ...base, spacing: 0 }, top, Spacer({ minLength: 0 }), grid);
    }

    if (small) return List({ ...base, id: "plan", spacing: 0, padding: { horizontal: 4 } }, Header({ height: 32 }, t("План: " + list.length, 15, "semibold", { ...LEFT, minScale: 0.8 })),
      list.map(e => VStack({ align: "leading", spacing: 6, height: ctx.height - 68, ...LEFT }, Bib(v.top(e), v.number(e), { width: W, height: 54, strip: 20, font: 28, secret: P, radius: 16 }), opens(e, t(e.title, 13, "semibold", { lineLimit: 2, textAlign: "leading", height: 36, ...LEFT, frameAlign: "topLeading", ...P })))));

    const lineRow = e => opens(e, t((e === it ? "" : (v.on(e) === v.today ? "" : wd(v.on(e)) + " ") + (e.all ? "весь день" : v.hm(e.a)) + " · ") + e.title, 13, "semibold", { lineLimit: 2, textAlign: "leading", height: 47, ...LEFT, frameAlign: "topLeading", ...P }));
    if (f === "medium") return HStack({ ...base, spacing: 16, padding: { horizontal: 4 } }, VStack({ align: "leading", spacing: 8, width: 122, height: H }, Bib(v.top(it), v.number(it), { width: 122, height: 82, font: v.h12 ? 20 : 34, secret: P }), Button({ action: "refresh" }, HStack({ spacing: 6, height: 32 }, Icon("arrow-clockwise", { font: 17, color: gray }), t("Обновить", 13, "regular", { color: gray, padding: { trailing: 4 } })))),
      List({ id: "plan", spacing: 0 }, Header({ height: 32 }, t("План", 15, "semibold", LEFT)), list.map(lineRow)));

    // Larger: the bib takes the title too, the rest is a list with the time in its own column.
    const wide = f === "extraWide", w = wide ? (W - 32) / 2 : W, rest = list.slice(1);
    const top = opens(it, Bib(v.top(it), v.number(it), { width: w, height: 78, strip: 26, font: v.h12 ? 20 : 34, secret: P, side: t(it.title, 15, "semibold", { color: dark, lineLimit: 2, textAlign: "leading", ...LEFT, ...P }) }));
    const row = h => e => opens(e, HStack({ align: "top", spacing: 12, height: h, ...LEFT, frameAlign: "topLeading" }, VStack({ align: "leading", spacing: 4, width: v.h12 ? 76 : 48, frameAlign: "leading" }, t(e.all ? "День" : v.hm(e.a), 13, "bold", { color: band, ...P }), t(wd(v.on(e)) + " " + partsOf(v.on(e)).n, 13, "regular", { color: gray, ...P })), t(e.title, 13, "semibold", { lineLimit: 2, textAlign: "leading", ...LEFT, ...P })));
    const more = h => ZStack({ align: "topTrailing", ...FULL }, List({ id: "plan", spacing: 0 }, Header({ height: 32, padding: { trailing: 32 } }, head("Дальше: " + rest.length, { minScale: 0.8 })), rest.map(row(h))), again({ frameAlign: "trailing" }));
    const grid = (gw, gh) => titled("Две недели", { w: gw, n: weeks(v, gw, gh) });
    if (wide) return HStack({ ...base, align: "top", spacing: 32 }, VStack({ spacing: 0, width: w, height: H }, top, Spacer({ minLength: 0 }), rest.length ? VStack({ align: "leading", spacing: 16 }, head("Две недели"), weeks(v, w, 144)) : grid(w, 144)),
      rest.length ? VStack({ width: w, height: H }, more(Math.floor((H - 40) / 5))) : VStack({ align: "leading", spacing: 12, width: w, height: H, frameAlign: "topLeading" }, head("Дальше пока пусто"), reload()));
    if (!rest.length) return VStack({ ...base, spacing: 0 }, top, Spacer({ minLength: 0 }), grid(w, 144));
    if (f === "large") return VStack({ ...base, spacing: 12 }, top, more(Math.floor((H - 78 - 12 - 32) / 4)));
    return VStack({ ...base, spacing: 16 }, top, more(Math.floor((H - 78 - 32 - 124 - 32) / 5)), weeks(v, w, 124));
  },

  lockScreen: {
    circular: ctx => { const v = view(ctx), e = v.it; return e ? VStack({ spacing: 0 }, t(e.all ? "День" : v.live(e) ? "до" : v.on(e) === v.today ? "План" : wd(v.on(e)) + " " + partsOf(v.on(e)).n, 13, "regular", { color: "secondary", ...P }), t(e.all ? date(v.on(e)) : v.number(e), 17, "semibold", { color: undefined, minScale: 0.6, ...P })) : Icon("calendar", { font: 28, label: "В плане пока пусто" }); },
    rectangular: ctx => { const v = view(ctx), e = v.it; return VStack({ align: "leading", spacing: 0, ...LEFT }, Text(e ? v.line(e) : "План", { font: 15, weight: "semibold", lineLimit: 1, minScale: 0.6, ...P }), Text(e ? e.title : ctx.state.at ? "Пока пусто" : "Открываю", { font: 15, lineLimit: 2, textAlign: "leading", ...P })); },
    inline: ctx => { const v = view(ctx), e = v.it; return e ? Text("План: " + (v.live(e) ? "до " + v.hm(e.b) : (v.on(e) === v.today ? "сегодня" : v.on(e) === v.today + 1 ? "завтра" : date(v.on(e))) + (e.all ? "" : " " + v.hm(e.a))), P) : Text("План: пока пусто"); },
  },
  extraWide: ctx => widget.render(ctx),
};
