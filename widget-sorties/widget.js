// Mon carnet du week-end : ce que j'ai fait, où je suis allé(e), où j'ai mangé, ce que j'ai acheté.
// Les notes arrivent par data.json : la personne les dit à Claude dans une conversation.
const KINDS = {
  resto: ["Resto", "fork-knife"], sortie: ["Sortie", "map-pin"], achat: ["Achat", "shopping-bag"], autre: ["Autre", "star"],
};
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const system = ({ ground = { light: "#FFFFFF", dark: "#1F1F1F" }, well = { light: "#F4F4F4", dark: "#2C2C2C" }, ink = { light: "#1A1A1A", dark: "#EFEFEF" }, gray = { light: "#1A1A1AB3", dark: "#EFEFEFB3" }, accent = ink, muted = { light: "#1A1A1A9E", dark: "#EFEFEF8C" } } = {}) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o });
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    hero: (label, value, font = 34, o = {}) => VStack({ align: "leading", spacing: 2 }, t(label, 15, "regular", { color: gray }), t(value, font, "bold", { contentTransition: "numericText", accentable: true, ...o })),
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
const count = (n, one, many = one + "s") => n + " " + (+n === 1 ? one : many);
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });

const P = (light, dark) => ({ light, dark }), LEFT = { maxWidth: "infinity", frameAlign: "leading" };
// Bordeaux pâle : fond rose bordeaux clair, encre bordeaux profond ; en mode sombre, un bordeaux sourd.
const S = system({ ground: P("#F2E2E6", "#38151F"), well: P("#E6CCD3", "#4A1D2A"), ink: P("#4A0F1F", "#F7E8EC"), gray: P("#4A0F1FB8", "#F7E8ECB8"), accent: P("#8C1C3A", "#F0A6B8"), muted: P("#4A0F1F9E", "#F7E8EC9E") });
const { t, second, hero, box, root: base } = S;
const DAYNAMES = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
const EURO = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 2, minimumFractionDigits: 0 });
const money = n => EURO.format(n);

// Du vendredi au lundi on regarde le week-end qui vient ou qui est en cours ; du lundi au jeudi, celui qui vient de passer.
const weekend = ctx => {
  const today = dayOf(ctx.now, ctx.timeZone), wd = partsOf(today).weekday;
  const sat = wd === 6 ? today : wd === 0 ? today - 1 : wd === 5 ? today + 1 : today - wd - 1;
  return { today, fri: sat - 1, sat, sun: sat + 1, past: sat + 1 < today };
};
const entriesOf = (ctx, w) => {
  const list = Array.isArray(ctx.state.data?.entries) ? ctx.state.data.entries : [];
  return list.map(e => ({ ...e, d: dayOf(e.day, ctx.timeZone) }))
    .filter(e => e.d >= w.fri && e.d <= w.sun && e.what)
    .sort((a, b) => a.d - b.d);
};
const kindOf = e => KINDS[e.kind] ?? KINDS.autre;
const amountOf = e => (typeof e.amount === "number" && e.amount > 0 ? e.amount : 0);

widget = {
  layout: 2,
  initialState: { data: null },
  refreshMinutes: 60,
  async load(ctx) { ctx.state.data = storage.get("data", null); },
  timeline(ctx) { return midnights(ctx.now); },
  actions: {
    async refresh(ctx) { await widget.load(ctx); },
  },
  render(ctx) {
    const f = ctx.family, w = weekend(ctx), items = entriesOf(ctx, w), total = items.reduce((s, e) => s + amountOf(e), 0);
    const root = { ...base, align: "leading", spacing: 0 };
    const title = (w.past ? "Week-end du " : "Ce week-end, ") + sayDay(w.sat, "fr-FR", { day: "numeric" }) + "–" + sayDay(w.sun, "fr-FR", { day: "numeric", month: "short" });
    const spent = total ? money(total) + " dépensés" : "Rien dépensé";
    const font = f === "extraWide" ? 15 : 13;
    const meta = e => [DAYNAMES[partsOf(e.d).weekday], e.where].filter(Boolean).join(" · ");
    const row = (h, wide) => e => HStack({ spacing: 12, height: h, maxWidth: "infinity" },
      Icon(kindOf(e)[1], { font: 17, color: S.accent, label: kindOf(e)[0] }),
      VStack({ align: "leading", spacing: font > 13 ? 6 : 4, ...LEFT },
        t(e.what, font, "semibold", { privacy: true, ...LEFT }),
        second(meta(e), font, { privacy: true, ...LEFT })),
      amountOf(e) ? t(money(amountOf(e)), font, "semibold", { monospacedDigit: true, fixedSize: true, privacy: true }) : null);
    const tiny = h => e => VStack({ align: "leading", spacing: 4, height: h, maxWidth: "infinity", frameAlign: "topLeading" },
      t(e.what, 15, "semibold", { lineLimit: 3, privacy: true, ...LEFT }),
      Spacer({ minLength: 0 }),
      HStack({ spacing: 6, ...LEFT }, Icon(kindOf(e)[1], { font: 17, color: S.accent, label: kindOf(e)[0] }),
        amountOf(e) ? t(money(amountOf(e)), 15, "semibold", { monospacedDigit: true, privacy: true, ...LEFT }) : second(DAYNAMES[partsOf(e.d).weekday], 15, LEFT)));
    const list = (head, h) => List({ id: "notes", spacing: 0 }, Header({ height: 32 }, t(head, f === "small" ? 15 : 17, "semibold", { minScale: 0.8, ...LEFT })), items.map(f === "small" ? tiny(h) : row(h)));
    const pitch = avail => avail / Math.max(1, Math.floor(avail / 48));
    const book = Icon("notebook", { font: 28, style: "duotone", color: S.ink, fill: S.accent, label: "Carnet vide" });
    const empty = VStack({ align: "leading", spacing: 8, ...FULL, frameAlign: "bottomLeading" },
      f === "small" ? null : book,
      t("Rien de noté", 20, "bold", { accentable: true, lineLimit: 2 }));

    if (f === "small") {
      if (!items.length) return VStack(root, HStack({ align: "top", ...LEFT }, second("Week-end", 15, LEFT), book), empty);
      return VStack(root, list(count(items.length, "note"), ctx.height - 72));
    }
    if (f === "medium") {
      if (!items.length) return HStack({ ...root, align: "top", spacing: 16 },
        VStack({ align: "leading", spacing: 0, width: 150, maxHeight: "infinity" }, second("Ce week-end", 15), empty),
        VStack({ align: "leading", spacing: 0, ...FULL }, [w.fri, w.sat, w.sun].map(d => HStack({ spacing: 8, ...FULL },
          t(DAYNAMES[partsOf(d).weekday].slice(0, 3) + ". " + partsOf(d).n, 15, "semibold", LEFT), second("—", 15)))));
      return VStack(root, list(count(items.length, "note") + " · " + (total ? money(total) : "0 €"), (ctx.height - 72) / 2));
    }
    const top = hero(title, total || !items.length ? money(total) : count(items.length, "note"), 34, { privacy: true });
    const line = second(total ? "Dépensés en " + count(items.length, "sortie") : "Aucune dépense notée", 15);
    const daySheet = VStack({ spacing: 0, ...FULL }, [w.fri, w.sat, w.sun].map(d => HStack({ spacing: 12, ...FULL },
      t(DAYNAMES[partsOf(d).weekday] + " " + partsOf(d).n, 17, "semibold", { width: 120, frameAlign: "leading" }),
      second("Rien de noté", 15, LEFT))));
    const avail = f === "large" ? ctx.height - 146 : f === "extraWide" ? ctx.height - 72 : ctx.height - 258;
    const body = items.length ? list(items.length > 1 ? "Ce que j'ai fait" : "Ma sortie", pitch(avail)) : daySheet;
    const sums = Object.entries(KINDS).filter(([k]) => k !== "autre").map(([k, [label, icon]]) => {
      const mine = items.filter(e => (KINDS[e.kind] ? e.kind : "autre") === k);
      return box({ spacing: 8, maxWidth: "infinity" }, Icon(icon, { font: 17, color: S.accent }), t(label, 15, "semibold"),
        second(mine.length ? money(mine.reduce((s, e) => s + amountOf(e), 0)) : "—", 15, { privacy: true, monospacedDigit: true }));
    });
    const kinds = HStack({ spacing: 8, maxWidth: "infinity", margin: { horizontal: -4 } }, sums);
    if (f === "large") return VStack(root, top, Spacer({ minLength: 16, maxHeight: 16 }), body);
    if (f === "extraWide") return HStack({ ...root, align: "top", spacing: 32 },
      VStack({ align: "leading", spacing: 0, ...FULL }, top, line, Spacer({ minLength: 16 }), kinds), VStack({ spacing: 0, ...FULL }, body));
    return VStack(root, top, Spacer({ minLength: 16, maxHeight: 16 }), kinds, Spacer({ minLength: 16, maxHeight: 16 }), body);
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const n = entriesOf(ctx, weekend(ctx)).length; return VStack({ spacing: 0 }, Icon("notebook", { font: 17, label: "Notes du week-end" }), Text(String(n), { font: 15, weight: "semibold", lineLimit: 1, minScale: 0.6 })); },
    rectangular: ctx => { const items = entriesOf(ctx, weekend(ctx)), total = items.reduce((s, e) => s + amountOf(e), 0);
      return VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" },
        Text("Week-end", { font: 15, weight: "semibold", lineLimit: 1 }),
        Text(items.length ? count(items.length, "note") : "Rien de noté", { font: 15, lineLimit: 1, minScale: 0.6 }),
        Text(total ? money(total) + " dépensés" : "Rien dépensé", { font: 15, lineLimit: 1, minScale: 0.6, privacy: true })); },
    inline: ctx => { const n = entriesOf(ctx, weekend(ctx)).length; return Text("Week-end : " + (n ? count(n, "note") : "rien de noté")); },
  },
};
