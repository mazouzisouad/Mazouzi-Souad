// Mes sorties du week-end : une idée pour samedi, une pour dimanche, à changer ou cocher.
const IDEAS = [
  ["Cinéma", "popcorn"], ["Resto entre amis", "fork-knife"], ["Balade en forêt", "tree"], ["Musée ou expo", "bank"],
  ["Marché", "basket"], ["Piscine", "person-simple-swim"], ["Bowling", "bowling-ball"], ["Pique-nique", "picnic-table"],
  ["Concert", "music-note"], ["Balade à vélo", "bicycle"], ["Brunch", "coffee"], ["Théâtre", "mask-happy"],
];
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const system = ({ ground = { light: "#FFFFFF", dark: "#1F1F1F" }, well = { light: "#F4F4F4", dark: "#2C2C2C" }, ink = { light: "#1A1A1A", dark: "#EFEFEF" }, gray = { light: "#1A1A1AB3", dark: "#EFEFEFB3" }, accent = ink, muted = { light: "#1A1A1A9E", dark: "#EFEFEF8C" } } = {}) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o }), pill = (label, color, { icon, font = 15, ...o }) => HStack({ spacing: 6, clip: "capsule", ...o }, icon ? Icon(icon, { font: 17, weight: "semibold", color }) : null, t(label, font, "semibold", { color, padding: { trailing: icon ? 4 : 0 } }));
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    main: (label, action, args, o = {}) => Button({ action, args }, pill(label, ground, { height: 40, padding: { horizontal: 16 }, background: ink, ...o })),
    quiet: (label, action, args, o = {}) => Button({ action, args }, pill(label, ink, { height: 32, padding: { horizontal: 12 }, border: { color: { color: ink, opacity: 0.2 }, width: 1 }, ...o })),
    round: (icon, label, action, args, o = {}) => Button({ action, args }, Icon(icon, { label, font: 17, color: gray, width: 32, height: 32, ...o })),
    tile: (name, o = {}) => Icon(name, { font: 20, color: accent, width: 36, height: 36, background: well, cornerRadius: 12, ...o }),
    hero: (label, value, font = 34, o = {}) => VStack({ align: "leading", spacing: 2 }, t(label, 15, "regular", { color: gray }), t(value, font, "bold", { contentTransition: "numericText", accentable: true, ...o })),
    pair: (title, line, font = 15, o = {}) => VStack({ align: "leading", spacing: font > 13 ? 6 : 4, maxWidth: "infinity", frameAlign: "leading" }, t(title, font, "semibold", o), line ? t(line, font, "regular", { color: gray, ...o }) : null),
    chip: (value, font = 15, o = {}) => t(value, font, "bold", { color: ground, background: accent, cornerRadius: 10, height: 36, padding: { horizontal: 8 }, ...o }),
    box: (o, ...kids) => VStack({ align: "leading", spacing: 6, padding: 12, background: well, cornerRadius: 16, ...o }, kids),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, lineGap: 3, padding: 4, ...FULL } }; };
const DAY = 86400000;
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
const sayDay = (day, locale, options = { weekday: "short", month: "short", day: "numeric" }) => formatOf(locale, { ...options, timeZone: "UTC" }).format(new Date(day * DAY));
const nextWeekday = (weekday, now, zone) => { const today = dayOf(now, zone); return today + (weekday - partsOf(today).weekday + 7) % 7; };
const count = (n, one, many = one + "s") => n + " " + (+n === 1 ? one : many);
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });

const P = (light, dark) => ({ light, dark }), LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const S = system({ ground: P("#045A7E", "#003A54"), well: P("#014867", "#012A3E"), ink: P("#FFFFFF", "#FFFFFF"), gray: P("#FFFFFFC7", "#FFFFFFB8"), accent: P("#FED48C", "#FED48C"), muted: P("#FFFFFFBF", "#FFFFFF9E") });
const { t, second, quiet, round, tile, hero, box, root: base } = S;
const NAMES = { sat: "Samedi", sun: "Dimanche" };

// Le week-end qui vient, ou celui en cours (dimanche : la veille compte encore).
const weekend = ctx => {
  const today = dayOf(ctx.now, ctx.timeZone), sat = partsOf(today).weekday === 0 ? today - 1 : nextWeekday(6, ctx.now, ctx.timeZone);
  return { today, sat, sun: sat + 1, day: { sat, sun: sat + 1 } };
};
const idea = (ctx, d) => IDEAS[((ctx.state.pick[d] % IDEAS.length) + IDEAS.length) % IDEAS.length];
const isDone = (ctx, w, d) => ctx.state.done[w.day[d]] !== undefined;
const dayLine = (w, d) => { const n = w.day[d] - w.today; return n === 0 ? "Aujourd'hui" : n === 1 ? NAMES[d] + ", demain" : n < 0 ? NAMES[d] + ", passé" : NAMES[d] + " " + partsOf(w.day[d]).n; };

widget = {
  layout: 2,
  initialState: { pick: { sat: 0, sun: 2 }, done: {} },
  refreshMinutes: 720,
  timeline(ctx) { return midnights(ctx.now); },
  actions: {
    next(ctx, a) {
      const w = weekend(ctx), other = a.d === "sat" ? "sun" : "sat", p = ctx.state.pick;
      let i = (p[a.d] + 1) % IDEAS.length;
      if (i === p[other] % IDEAS.length) i = (i + 1) % IDEAS.length;
      p[a.d] = i;
      delete ctx.state.done[w.day[a.d]];
    },
    toggle(ctx, a) {
      const w = weekend(ctx), key = w.day[a.d], done = ctx.state.done;
      if (done[key] !== undefined) delete done[key]; else done[key] = ctx.state.pick[a.d];
      const keys = Object.keys(done).sort((x, y) => x - y);
      while (keys.length > 60) delete done[keys.shift()];
    },
  },
  render(ctx) {
    const f = ctx.family, w = weekend(ctx), until = w.sat - w.today;
    const root = { ...base, align: "leading", spacing: 0 };
    const tick = (d, o = {}) => { const on = isDone(ctx, w, d); return round(on ? "check-circle" : "circle", (on ? "Fait, " : "Pas encore fait, ") + idea(ctx, d)[0], "toggle", { d }, { style: on ? "fill" : "regular", color: on ? S.accent : S.gray, ...o }); };
    const swap = (d, o = {}) => round("shuffle", "Autre idée pour " + NAMES[d].toLowerCase(), "next", { d }, o);
    const whole = (s, font, o = {}) => t(s, font, "bold", { lineLimit: 2, ...LEFT, ...o });
    const label = "Week-end du " + sayDay(w.sat, "fr-FR", { day: "numeric" }) + " au " + sayDay(w.sun, "fr-FR", { day: "numeric", month: "short" });
    const days = hero(label, until > 0 ? "Dans " + count(until, "jour") : until === 0 ? "Aujourd'hui" : "Dernier jour");

    if (f === "small") {
      const d = w.sat >= w.today && !isDone(ctx, w, "sat") ? "sat" : "sun", [name, icon] = idea(ctx, d), on = isDone(ctx, w, d);
      return VStack(root,
        HStack({ align: "top", spacing: 4, ...LEFT }, second(w.day[d] === w.today ? "Aujourd'hui" : NAMES[d], 15, LEFT), Icon(icon, { font: 17, color: S.accent, label: name })),
        Spacer({ minLength: 4, maxHeight: 4 }),
        whole(name, 17, on ? { color: S.muted } : {}),
        Spacer({ minLength: 4 }),
        HStack({ spacing: 8, margin: { horizontal: -4, bottom: -4 }, maxWidth: "infinity" },
          swap(d), Spacer({ minLength: 0 }), tick(d)));
    }

    const dayBox = (d, big, last) => {
      const [name, icon] = idea(ctx, d), on = isDone(ctx, w, d);
      if (!big) return box({ spacing: 4, ...FULL },
        t(dayLine(w, d), 15, "semibold", { color: S.accent, minScale: 0.87, ...LEFT }),
        whole(name, 17, on ? { color: S.muted } : {}),
        Spacer({ minLength: 0 }),
        HStack({ spacing: 8, margin: { horizontal: -8, bottom: -8 }, maxWidth: "infinity" }, swap(d), Spacer({ minLength: 0 }), tick(d)));
      return box({ spacing: 12, maxWidth: "infinity", margin: last ? { horizontal: -4, bottom: -4 } : { horizontal: -4 }, ...(last ? { cornerRadius: "concentric" } : {}) },
        HStack({ spacing: 12 }, tile(icon, { background: S.ground }), VStack({ align: "leading", spacing: 4, ...LEFT },
          second(dayLine(w, d), 15), t(name, 20, "bold", { minScale: 0.87, ...(on ? { color: S.muted } : {}) }))),
        HStack({ spacing: 8, maxWidth: "infinity" },
          quiet("Changer", "next", { d }, { icon: "shuffle", label: NAMES[d] }), Spacer({ minLength: 0 }),
          quiet("Fait", "toggle", { d }, { icon: on ? "check-circle" : "circle", width: 96, label: (on ? "Coché, " : "Pas coché, ") + NAMES[d] })));
    };

    if (f === "medium") return HStack({ ...root, spacing: 8, padding: 0, margin: 0 },
      dayBox("sat"), dayBox("sun"));

    const head = HStack(LEFT, days);
    const plan = VStack({ align: "leading", spacing: 0, maxWidth: "infinity", maxHeight: "infinity" }, head, Spacer({ minLength: 12 }), dayBox("sat", true), Spacer({ minLength: 12, maxHeight: 12 }), dayBox("sun", true, f !== "extraLarge"));
    if (f === "large") return VStack(root, plan);

    const picked = [ctx.state.pick.sat % IDEAS.length, ctx.state.pick.sun % IDEAS.length];
    const spare = IDEAS.filter((_, i) => !picked.includes(i)).slice(0, 6);
    const doneCount = Object.keys(ctx.state.done).length;
    const cell = ([name, icon]) => HStack({ spacing: 8, height: 32, ...LEFT }, Icon(icon, { font: 17, color: S.accent }), t(name, 15, "regular", { minScale: 0.87, ...LEFT }));
    const reserve = VStack({ align: "leading", spacing: 8, maxWidth: "infinity" },
      HStack({ ...LEFT }, t("Idées en réserve", 17, "semibold", LEFT), second(doneCount ? count(doneCount, "sortie faite", "sorties faites") : count(IDEAS.length, "idée"))),
      Grid({ hSpacing: 12, vSpacing: 4 }, [0, 2, 4].map(i => GridRow(cell(spare[i]), cell(spare[i + 1])))));
    if (f === "extraWide") return HStack({ ...root, align: "top", spacing: 32 }, plan, VStack({ align: "leading", maxWidth: "infinity", maxHeight: "infinity" }, reserve, Spacer({ minLength: 0 })));
    return VStack(root, plan, Spacer({ minLength: 20, maxHeight: 20 }), reserve);
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const w = weekend(ctx), n = w.sat - w.today; return VStack({ spacing: 0 }, Icon(idea(ctx, n < 0 ? "sun" : "sat")[1], { font: 17, label: "Sortie" }), Text(n > 0 ? "J-" + n : "Go", { font: 15, weight: "semibold", lineLimit: 1, minScale: 0.6 })); },
    rectangular: ctx => VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" },
      Text("Week-end", { font: 15, weight: "semibold", lineLimit: 1 }),
      Text("Sam. " + idea(ctx, "sat")[0], { font: 15, lineLimit: 1, minScale: 0.6 }),
      Text("Dim. " + idea(ctx, "sun")[0], { font: 15, lineLimit: 1, minScale: 0.6 })),
    inline: ctx => { const w = weekend(ctx), d = w.sat >= w.today ? "sat" : "sun"; return Text(NAMES[d] + " : " + idea(ctx, d)[0]); },
  },
};
