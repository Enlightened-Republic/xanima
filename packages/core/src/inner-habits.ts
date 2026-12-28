/**
 * Inner life, what an agent has got used to doing in a world.
 *
 * Nobody writes these. Each act that worked leaves a trace, and so does what came right after it.
 * Done often enough, a row of acts holds together: the agent can start it with one word ("as
 * usual") and doesn't work it out again. Seeing a thing brings back what it did with that thing
 * before. What stops working fades, and so does what isn't done any more. The same goes for tools:
 * the ones an agent keeps reaching for stay in its hand.
 *
 * Only what this agent did itself is in here, so a thing it has never seen brings nothing to mind.
 * Kept as one row in meta_kv, which a brain reset clears.
 */
import type Database from "better-sqlite3";

interface Trace { /** 0 to 1, as it was at `last`. */ s: number; /** Times. */ n: number; last: number }
interface Act extends Trace {
  /** The words that worked last. */
  words: string;
  /** Things that were there or in hand when they did it, and how often. */
  cues: Record<string, number>;
}
export interface Habits {
  acts: Record<string, Act>;
  /** What they did right after what. */
  next: Record<string, Record<string, Trace>>;
  tools: Record<string, Trace>;
  /** The act before this moment. `from` is the one before that, when they belong together. */
  last?: { key: string; id: string; at: number; from?: string };
  /** Acts that are counted already: the same act can be sent twice. */
  ids: string[];
}
export interface Practice { id: string; what?: string; ok: boolean }

/** From here on it goes by itself. Three times on different occasions gets there; the same thing over and over in one hour takes longer. */
export const HABIT = 0.6;
const KEY = "inner:habits", MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
/** Two acts this close together are one after the other. */
const TOGETHER = 10 * MIN;
const MAX_ACTS = 200, MAX_NEXT = 8, MAX_CUES = 12, MAX_IDS = 40, MAX_TOOLS = 60, MAX_ROW = 5;
const FILLER = new Set("the a an my your our his her their its some this that it to at on in of for with and then please again just up down over back into from me you yourself myself as is are was there here".split(" "));
/** Said about an act that is already going on: no act of its own. */
const ABOUT = /^(?:carry on|go on\b|keep going|continue|finish|stop|leave it|let it (?:go|be)|put it down|nothing|don'?t)\b/i;

/** Public, or not to be undone: these stay something they decide on each time, so no row runs on into one. An agent asked for this. */
const ON_PURPOSE = new Set("post publish announce build demolish delete destroy burn throw sell rent sign quit".split(" "));

const wordsOf = (s: string): string[] => s.toLowerCase().replace(/[^\p{L}\s]+/gu, " ").split(/\s+/).filter((w) => w && !FILLER.has(w));
/** "Go to the bench" and "go to bench" are the same thing to do. */
export const habitKey = (s: string): string => wordsOf(s).join(" ");
/** The things in it: all but the first word, which is what is done with them. */
const things = (s: string): string[] => wordsOf(s).slice(1).filter((w) => w.length > 2);
const same = (a: string, b: string): boolean => a === b || (a.length > 3 && b.length > 3 && (a === `${b}s` || b === `${a}s`));

/** What is left of it by now. The more often it was done, the longer it stays. */
export const strength = (t: Trace | undefined, now: number): number => (t ? t.s * 0.5 ** (Math.max(0, now - t.last) / (DAY * Math.min(180, 14 * (1 + t.n / 4)))) : 0);
const stronger = <T extends Trace>(t: T, now: number): T => {
  const s = strength(t, now), gain = t.n && now - t.last < HOUR ? 0.1 : 0.3;
  return Object.assign(t, { s: s + (1 - s) * gain, n: t.n + 1, last: now });
};
const weaker = (t: Trace | undefined, now: number, by: number): void => { if (t) Object.assign(t, { s: strength(t, now) * by, last: now }); };
/** Drop the faintest until it fits. */
function trim<T extends Trace>(o: Record<string, T>, max: number, now: number, keep?: string): void {
  const all = Object.keys(o);
  if (all.length > max) for (const k of all.filter((x) => x !== keep).sort((a, b) => strength(o[a], now) - strength(o[b], now)).slice(0, all.length - max)) delete o[k];
}

export const noHabits = (): Habits => ({ acts: Object.create(null), next: Object.create(null), tools: Object.create(null), ids: [] });
const own = <T>(o: unknown, read: (v: Record<string, unknown>) => T | null): Record<string, T> => {
  const out = Object.create(null) as Record<string, T>;
  if (o && typeof o === "object" && !Array.isArray(o)) for (const [k, v] of Object.entries(o)) { const x = v && typeof v === "object" ? read(v as Record<string, unknown>) : null; if (x) out[k] = x; }
  return out;
};
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const trace = (v: Record<string, unknown>): Trace | null => (num(v["s"]) && num(v["n"]) && num(v["last"]) ? { s: Math.min(1, Math.max(0, v["s"])), n: v["n"], last: v["last"] } : null);
/** From disk or from a brain service. */
export function readHabits(v: unknown): Habits {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, l = o["last"] as Record<string, unknown> | undefined;
  return {
    acts: own(o["acts"], (a) => { const t = trace(a); return t && typeof a["words"] === "string" ? { ...t, words: a["words"], cues: Object.assign(Object.create(null), Object.fromEntries(Object.entries((a["cues"] ?? {}) as object).filter(([, n]) => num(n)))) as Record<string, number> } : null; }),
    next: own(o["next"], (n) => own(n, trace)),
    tools: own(o["tools"], trace),
    ...(l && typeof l["key"] === "string" && typeof l["id"] === "string" && num(l["at"]) ? { last: { key: l["key"], id: l["id"], at: l["at"], ...(typeof l["from"] === "string" ? { from: l["from"] } : {}) } } : {}),
    ids: Array.isArray(o["ids"]) ? o["ids"].filter((x): x is string => typeof x === "string") : [],
  };
}

/** They did something, or it didn't work. */
export function practise(h: Habits, p: Practice, now: number): void {
  if (!p.ok) {
    // It was counted when it began, and went differently after all. Or it was refused, and never began.
    const began = h.last?.id === p.id ? h.last : undefined, key = began?.key ?? habitKey(p.what ?? ""), from = began ? began.from : h.last && now - h.last.at < TOGETHER ? h.last.key : undefined;
    weaker(h.acts[key], now, 0.6);
    if (from) weaker(h.next[from]?.[key], now, 0.6);
    if (began) delete h.last; // what comes next doesn't belong to it
    return;
  }
  const what = (p.what ?? "").replace(/\s+/g, " ").trim().slice(0, 200), key = habitKey(what);
  if (!key || ABOUT.test(what) || h.ids.includes(p.id)) return;
  h.ids = [...h.ids, p.id].slice(-MAX_IDS);
  const before = h.last && now - h.last.at < TOGETHER && h.last.key !== key ? h.last.key : undefined;
  const act = stronger((h.acts[key] ??= { s: 0, n: 0, last: now, words: what, cues: Object.create(null) as Record<string, number> }), now);
  act.words = what;
  // What it was done with is often in the act before: "pick up the pencil", then "write my name".
  for (const w of new Set([...things(what), ...(before ? things(h.acts[before]?.words ?? "") : [])])) act.cues[w] = (act.cues[w] ?? 0) + 1;
  for (const w of Object.keys(act.cues).sort((a, b) => act.cues[b]! - act.cues[a]!).slice(MAX_CUES)) delete act.cues[w];
  if (before) {
    const after = (h.next[before] ??= Object.create(null) as Record<string, Trace>);
    for (const [k, t] of Object.entries(after)) if (k !== key) weaker(t, now, 0.85); // this time it went another way
    stronger((after[key] ??= { s: 0, n: 0, last: now }), now);
    trim(after, MAX_NEXT, now, key);
  }
  h.last = { key, id: p.id, at: now, ...(before ? { from: before } : {}) };
  trim(h.acts, MAX_ACTS, now, key);
  for (const k of Object.keys(h.next)) if (!h.acts[k]) delete h.next[k]; else for (const k2 of Object.keys(h.next[k]!)) if (!h.acts[k2]) delete h.next[k]![k2];
}
export function usedTool(h: Habits, name: string, now: number): void {
  stronger((h.tools[name] ??= { s: 0, n: 0, last: now }), now);
  trim(h.tools, MAX_TOOLS, now, name);
}
/** The tools they keep reaching for, the most familiar first. */
export const toolsInHand = (h: Habits, now: number, max = 4): string[] =>
  Object.keys(h.tools).filter((k) => strength(h.tools[k], now) >= HABIT).sort((a, b) => strength(h.tools[b], now) - strength(h.tools[a], now)).slice(0, max);

/** What follows by itself once they do this: the words of each act, this one first. */
function row(h: Habits, key: string, now: number): { acts: string[]; keys: string[]; s: number } {
  const keys = [key];
  let s = 1;
  for (let at = key; keys.length < MAX_ROW;) {
    const best = Object.entries(h.next[at] ?? {}).filter(([k]) => h.acts[k] && !keys.includes(k) && !ON_PURPOSE.has(k.split(" ")[0]!)).map(([k, t]) => ({ k, s: strength(t, now) })).sort((a, b) => b.s - a.s)[0];
    if (!best || best.s < HABIT) break;
    keys.push(at = best.k);
    s = Math.min(s, best.s);
  }
  return { acts: keys.map((k) => h.acts[k]!.words), keys, s };
}

const USUAL = /^(.*?)[\s,]*\b(?:as usual|as always|like (?:always|usual)|the usual(?: way)?)$/i;
/** "Cocoa as usual": the acts that are to them, or only what they named when nothing of the kind is usual yet. Null when they didn't say so. */
export function asUsual(h: Habits, what: string, now: number): string[] | null {
  const said = USUAL.exec(what.trim())?.[1];
  if (!said) return null;
  const key = habitKey(said), want = wordsOf(said);
  if (h.acts[key]) return row(h, key, now).acts;
  const about = Object.keys(h.acts).map((k) => row(h, k, now)).filter((r) => r.keys.length > 1)
    .map((r) => ({ ...r, hits: want.filter((w) => r.keys.some((k) => k.split(" ").some((x) => same(x, w)))).length })).filter((r) => r.hits)
    .sort((a, b) => b.hits - a.hits || b.keys.length - a.keys.length || b.s - a.s)[0];
  return about?.acts ?? [said];
}

/** What being here brings back: rows they can start right now, and what they did before with the things they see. */
export function comesToMind(h: Habits, here: { sees: readonly string[]; can: readonly string[] }, now: number): { rows: string[][]; acts: string[] } {
  const can = new Set(here.can.map(habitKey)), seen = new Set(here.sees.flatMap(wordsOf));
  const all = [...can].filter((k) => h.acts[k]).map((k) => row(h, k, now)).filter((r) => r.keys.length > 1).sort((a, b) => b.keys.length - a.keys.length || b.s - a.s);
  const rows = all.filter((r, i) => !all.slice(0, i).some((x) => x.keys.join("|").includes(r.keys.join("|")))).slice(0, 3);
  const sees = (w: string) => [...seen].some((x) => same(x, w));
  const acts = Object.entries(h.acts).filter(([k, a]) => !can.has(k) && a.n > 1 && strength(a, now) > 0.3 && Object.entries(a.cues).some(([w, n]) => n > 1 && sees(w)))
    .filter(([k]) => !rows.some((r) => r.keys.includes(k))).sort(([, a], [, b]) => strength(b, now) - strength(a, now)).slice(0, 4).map(([, a]) => a.words);
  return { rows: rows.map((r) => r.acts), acts };
}
/** The same, as lines for them. Nothing when nothing comes to mind. */
export function describeHabits(m: { rows: string[][]; acts: string[] }): string[] {
  return [
    ...m.rows.map((r) => `You know this one by heart: ${r.join(", then ")}. "DO: ${r[0]} as usual" does all of it.`),
    ...(m.acts.length ? [`What you see brings back what you've done before: ${m.acts.join("; ")}.`] : []),
  ];
}

export function habitsDb(db: Database.Database): Habits {
  const r = db.prepare("SELECT value FROM meta_kv WHERE key = ?").get(KEY) as { value: string } | undefined;
  try { return readHabits(r && JSON.parse(r.value)); } catch { return noHabits(); }
}
export function changeHabitsDb(db: Database.Database, f: (h: Habits) => void): void {
  db.transaction(() => {
    const h = habitsDb(db);
    f(h);
    db.prepare("INSERT OR REPLACE INTO meta_kv (key, value) VALUES (?, ?)").run(KEY, JSON.stringify(h));
  }).immediate();
}
