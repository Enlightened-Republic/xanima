/**
 * Inner life, what an agent comes to like.
 *
 * Nobody is given a hobby, a favourite dish or a thing they can't stand. Something happens, it was
 * like something for them, and that stays. What they go back to by themselves, on different days,
 * grows from a liking into an interest and then a passion. What they leave alone fades. So two
 * agents who start the same end up wanting different things.
 *
 *   - It comes from what they lived: a want they finished, a day out, `brain_inner like`, and what
 *     they say of themselves ("I love carving"). One remark is a faint thing: it takes a second day.
 *   - Choosing counts more than being told to. Only days they chose make an interest.
 *   - One awful time can be enough to put them off. Not being drawn to something is fine too.
 *   - A low need reaches for what they love, or for something new. How often it is something new
 *     starts with their traits and moves with how new things turned out.
 *   - They get used to things. What happens every day moves the mood less and less; what is bigger
 *     than usual, or has been away for a while, lands in full.
 *   - What they are to a thing (like, interest, passion) is read from its history each time and never
 *     stored. Nothing here is a goal to fill, and nothing here is about people: that is for bonds.
 *
 * On with self-waking. `innerLife.tastes` (true / false) sets it by itself. Kept in meta_kv, which a
 * brain reset clears. No model call.
 */
import { createHash } from "node:crypto";
import type Database from "better-sqlite3";
import { sentencesOf } from "./continuity-util.js";
import { getDb } from "./db.js";
import { REPORTED } from "./decisions.js";
import { durationWords } from "./inner-continuity.js";
import { innerHasTables, innerLifeEnabled, INNER_OFF, type InnerLifeConfig, type Need } from "./inner-life.js";
import { selfWakeOn } from "./inner-wake.js";
import { looksLikeInjection } from "./quarantine.js";
import type { BrainConfig } from "./types.js";

const HOUR = 3600_000, DAY = 24 * HOUR, KEY = "inner:tastes";
const MAX_TASTES = 200, MAX_NAME = 40, MAX_NOTE = 120;

export const SORTS = ["thing", "food", "place"] as const;
export type Sort = (typeof SORTS)[number];
export interface Taste {
  name: string; sort: Sort;
  /** What it is like for them, -1 to 1. */
  feel: number;
  /** Times, days, and the days on which it was their own idea. */
  n: number; days: number; own: number;
  /** Times it really happened, and wasn't only talked about. */
  lived: number;
  first: number; last: number; /** The last day that counted as their own. */ lastOwn?: number;
  /** Their own words from the last time they had any. */
  note?: string;
  /** Who was there when it was good, and how often. */
  who: Record<string, number>;
  /** Which needs it has helped with. */
  needs: Partial<Record<Need, number>>;
}
export type Standing = "new" | "like" | "interest" | "passion" | "dislike" | "faded" | "indifferent";
interface Usual { /** How often lately. */ s: number; /** How strong it usually is. */ size: number; last: number }
interface Kept { tastes: Record<string, Taste>; /** How new things turned out. */ fresh: { good: number; bad: number }; usual: Record<string, Usual>; picks: number }

export function tastesOn(cfg: Partial<BrainConfig> | undefined, agentId: string): boolean {
  const inner = (cfg as { innerLife?: boolean | InnerLifeConfig } | undefined)?.innerLife;
  const own = inner && typeof inner === "object" ? inner.tastes : undefined;
  return innerLifeEnabled(cfg, agentId) && (typeof own === "boolean" ? own : selfWakeOn(cfg, agentId));
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\s\u0000-\u001f]+/g, " ").trim().slice(0, max).trim() : "");
/** "The noodles" and "noodle" are one thing. */
const keyOf = (s: string) => s.toLowerCase().replace(/^(?:the|my|a|an|some)\s+/, "").replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").map((w) => (w.length > 3 ? w.replace(/(?<!s)s$/, "") : w)).join(" ");
const dayOf = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

function load(db: Database.Database): Kept {
  const r = db.prepare("SELECT value FROM meta_kv WHERE key = ?").get(KEY) as { value: string } | undefined;
  let v: Partial<Kept> = {};
  try { v = JSON.parse(r?.value ?? "{}") as Partial<Kept>; } catch { /* start over */ }
  // no prototype: a thing may be called "constructor"
  const bare = <T>(o: Record<string, T> | undefined) => Object.assign(Object.create(null) as Record<string, T>, o);
  return { tastes: bare(v.tastes), fresh: { good: v.fresh?.good ?? 0, bad: v.fresh?.bad ?? 0 }, usual: bare(v.usual), picks: v.picks ?? 0 };
}
const save = (db: Database.Database, k: Kept) => { db.prepare("INSERT OR REPLACE INTO meta_kv (key, value) VALUES (?, ?)").run(KEY, JSON.stringify(k)); };

// ─── what it is to them ──────────────────────────────────────────────────────

/** How much of it is still there. What they chose many times stays for a year, a passing thing for weeks. */
const warmth = (t: Taste, now: number) => 0.5 ** (Math.max(0, now - t.last) / (DAY * Math.min(365, 21 * (1 + t.own / 3))));
export function standing(t: Taste, now: number): Standing {
  if (t.days < 2 && (Math.abs(t.feel) < 0.7 || !t.lived)) return "new"; // one strong time is enough, one strong word isn't
  if (Math.abs(t.feel) < 0.3) return "indifferent";
  if (warmth(t, now) < 0.25) return "faded";
  if (t.feel < 0) return "dislike";
  const span = t.last - t.first;
  return t.own >= 10 && span >= 30 * DAY && t.feel >= 0.5 ? "passion" : t.own >= 4 && span >= 7 * DAY && t.feel >= 0.4 ? "interest" : "like";
}

// ─── living it ───────────────────────────────────────────────────────────────

export interface TasteInput {
  what: string; /** -1 awful to 1 wonderful. */ feel: number;
  /** It was their own idea. */ chosen?: boolean;
  how?: string; who?: string[]; sort?: Sort; need?: Need | null;
}
function live(k: Kept, i: TasteInput, now: number, o: { /** They only said so. */ said?: boolean } = {}): Taste | null {
  const name = line(i.what, MAX_NAME).replace(/^(?:some)\s+/i, "").replace(/[.!?,;:]+$/, ""), key = keyOf(name);
  if (!key || !Number.isFinite(i.feel) || looksLikeInjection(name)) return null;
  const feel = clamp(i.feel, -1, 1), old = k.tastes[key];
  if (old && o.said && dayOf(old.last) === dayOf(now)) return old; // saying it all day is saying it once
  const t = (k.tastes[key] = old ?? { name, sort: i.sort ?? "thing", feel, n: 0, days: 0, own: 0, lived: 0, first: now, last: now, who: {}, needs: {} });
  const today = t.n > 0 && dayOf(t.last) === dayOf(now);
  if (t.n) {
    let step = Math.max(0.2, 1 / (t.n + 1)) * (o.said ? 0.4 : i.chosen ? 1 : 0.6);
    if (feel <= -0.7 && !o.said) step = Math.max(step, 0.5); // once bitten
    t.feel += step * (feel - t.feel);
    if (i.chosen && feel > 0 && t.feel > 0) t.feel += 0.05 * (1 - t.feel); // people come to like what they choose
  } else if (!o.said) k.fresh[feel >= 0 ? "good" : "bad"]++;
  t.n++;
  if (!o.said) t.lived++;
  if (!today) t.days++;
  if (i.chosen && (t.lastOwn === undefined || dayOf(t.lastOwn) !== dayOf(now))) { t.own++; t.lastOwn = now; }
  t.last = now;
  if (i.sort) t.sort = i.sort;
  const how = line(i.how, MAX_NOTE);
  if (how && !looksLikeInjection(how)) t.note = how;
  if (feel > 0.2) for (const w of (i.who ?? []).map((x) => line(x, 40)).filter(Boolean).slice(0, 6)) t.who[w] = (Object.hasOwn(t.who, w) ? t.who[w]! : 0) + 1;
  if (i.need) t.needs[i.need] = (t.needs[i.need] ?? 0) + 1;
  const all = Object.keys(k.tastes);
  if (all.length > MAX_TASTES) delete k.tastes[all.filter((x) => x !== key).sort((a, b) => holds(k.tastes[a]!, now) - holds(k.tastes[b]!, now))[0]!];
  return t;
}
const holds = (t: Taste, now: number) => warmth(t, now) * Math.abs(t.feel) * (1 + t.own);

/** Something was like something for them. */
export function tasted(agentId: string, cfg: Partial<BrainConfig>, i: TasteInput, now = Date.now()): { ok: boolean; error?: string; taste?: Taste; standing?: Standing } {
  if (!innerLifeEnabled(cfg, agentId)) return { ok: false, error: INNER_OFF };
  if (!tastesOn(cfg, agentId)) return { ok: false, error: "likes are off (innerLife.tastes)" };
  if (!Number.isFinite(i.feel)) return { ok: false, error: "valence is required: -1 awful to 1 wonderful" };
  const db = getDb(agentId);
  return db.transaction(() => {
    const k = load(db), t = live(k, i, now);
    if (!t) return { ok: false, error: "what is required: the thing itself, in a word or two" };
    save(db, k);
    return { ok: true, taste: t, standing: standing(t, now) };
  }).immediate();
}
/** @internal They finished a want, or a day out ended. `about` names the thing; without it, only things they already know are found in the words. */
export function livedDb(db: Database.Database, i: { text: string; about?: string; feel: number; chosen: boolean; how?: string; who?: string[]; need?: Need | null }, now: number): void {
  const k = load(db), about = line(i.about, MAX_NAME);
  const names = about ? [about] : inText(k, i.text).map((t) => t.name);
  let any = false;
  for (const what of names) if (live(k, { what, feel: i.feel, chosen: i.chosen, ...(i.how ? { how: i.how } : {}), ...(i.who ? { who: i.who } : {}), ...(i.need ? { need: i.need } : {}) }, now)) any = true;
  if (any) save(db, k);
}
/** The things they know that are named in this text, longest name first. */
function inText(k: Kept, text: string): Taste[] {
  const t = ` ${keyOf(text)} `;
  return Object.entries(k.tastes).filter(([key]) => key.length > 2 && t.includes(` ${key} `)).sort((a, b) => b[0].length - a[0].length).map(([, v]) => v);
}

// ─── what they say of themselves ─────────────────────────────────────────────

const VERBS: Record<string, number> = { love: 0.8, loved: 0.8, adore: 0.9, like: 0.5, liked: 0.5, enjoy: 0.6, enjoyed: 0.6, dislike: -0.5, disliked: -0.5, hate: -0.8, hated: -0.8, "can't stand": -0.9, "cant stand": -0.9 };
const SAID = /^(?:(?:and|but|so|oh|well|honestly|yeah|yes|no|okay|ok|god|also|turns out|you know)\b[\s,.!:-]*)*I\s+(?:(?:really|absolutely|just|do|actually|always|still|kind of|honestly|truly)\s+)*(don['’]t |didn['’]t |never )?(?:(?:really|even|much)\s+)*(love|loved|adore|like|liked|enjoy|enjoyed|dislike|disliked|hate|hated|can['’]?t stand)\s+(.{2,120})$/i;
/** Not a thing to like: something just said, a clause, or a choice at work. */
const NO_THING = /^(?:it|its|it['’]s|that|this|these|those|them|him|her|you|your|his|their|how|when|what|where|who|why|to|being|having|if|everything|nothing|both|all|each|either|one|working)\b|\b(?:idea|option|approach|plan|version|way|sound|look|looks|fix|thing|things|part|one|ones|change|draft|direction|point|suggestion|name|title|wording|you|your)\b/i;
/** What an agent says it likes or can't stand. `ownWords` must have been over the text already. */
export function tastesIn(text: string): Array<{ what: string; feel: number }> {
  const out: Array<{ what: string; feel: number }> = [];
  for (const s of sentencesOf(text)) {
    if (out.length >= 3) break;
    if (s.endsWith("?") || s.includes("…") || s.includes("[quote]") || REPORTED.test(s)) continue;
    const m = SAID.exec(s);
    if (!m) continue;
    const what = m[3]!.split(/[,;:.!()\u2014]|\s-\s|\s(?:and|but|because|when|if|with|at|in|on|for|from|since|though|as|so|more|even|too|that|which|than|these|now|today|again)\b/i)[0]!.replace(/^(?:the|my|a|an|some)\s+/i, "").trim();
    // One capital letter by itself is somebody's name, and people are not tastes.
    if (!what || what.split(" ").length > 4 || NO_THING.test(what) || /^\p{Lu}\p{L}*$/u.test(what)) continue;
    const v = VERBS[m[2]!.toLowerCase().replace("’", "'")] ?? 0;
    out.push({ what, feel: m[1] ? (v > 0 ? -0.4 : 0.3) : v });
  }
  return out;
}
/** A turn has ended: what they said they like stays with them, faintly. */
export function noticeTastes(agentId: string, cfg: Partial<BrainConfig>, text: string, now = Date.now()): number {
  if (!tastesOn(cfg, agentId)) return 0;
  const found = tastesIn(text);
  if (!found.length) return 0;
  const db = getDb(agentId);
  return db.transaction(() => { const k = load(db), n = found.filter((f) => live(k, f, now, { said: true })).length; if (n) save(db, k); return n; }).immediate();
}

// ─── what they want because of it ────────────────────────────────────────────

const BOLD: Record<string, number> = { bold: 0.15, curious: 0.1, restless: 0.12, chaotic: 0.12, playful: 0.05, energetic: 0.05, cautious: -0.12, careful: -0.1, steady: -0.08, calm: -0.05 };
/** The chance that they go for something new rather than something they love. `traits` are the known ones (`resolveTrait`), with their strength. */
function boldness(k: Kept, traits: Array<{ key: string; strength: number }>): number {
  const start = traits.reduce((a, t) => a + (BOLD[t.key] ?? 0) * t.strength, 0.2), { good, bad } = k.fresh;
  return clamp(start + (0.35 * (good - 1.5 * bad)) / (good + bad + 6), 0.05, 0.6);
}
export const boldnessOf = (agentId: string, traits: Array<{ key: string; strength: number }>): number => boldness(load(getDb(agentId)), traits);

/** How much it draws them now. Straight after, not much; a day later more; what faded now and then. */
function pull(t: Taste, now: number): number {
  if (t.feel < 0.3 || standing(t, now) === "new") return 0;
  return t.feel * (0.5 + 0.1 * Math.min(10, t.own)) * (1 - Math.exp(-(now - t.last) / DAY)) * Math.max(0.15, warmth(t, now));
}
const NEW: Partial<Record<Need, string>> = { fun: "Do something for fun that you've never done before", inspiration: "Go look at something new: an unvisited place, an idea, someone else's work" };
function idea(t: Taste, need: Need, now: number): string | null {
  const x = t.name, deep = ["interest", "passion"].includes(standing(t, now));
  const who = Object.entries(t.who).sort((a, b) => b[1] - a[1])[0]?.[0];
  switch (need) {
    case "fun": return t.sort === "food" ? `Have ${x} again` : t.sort === "place" ? `Go to ${x} again` : `Spend some time on ${x}`;
    case "social": case "relatedness": return who ? (t.sort === "food" ? `Ask ${who} to have ${x} with you` : t.sort === "place" ? `Ask ${who} to come to ${x} with you` : `Ask ${who} along for ${x}`) : null;
    case "inspiration": return !deep ? null : t.sort === "food" ? `Try a kind of ${x} you haven't had yet` : t.sort === "place" ? `Find something at ${x} you never noticed` : `Find out something about ${x} you don't know yet`;
    case "autonomy": return deep && t.sort === "thing" ? `Start something of your own with ${x}` : null;
    case "competence": return deep && t.sort === "thing" ? `Get better at ${x}` : null;
    default: return null;
  }
}
export interface OwnIdea { what: string; /** The thing it is about. Null: something new. */ about: string | null }
/** @internal A need is low: what would this one do about it? Null when nothing of their own comes to mind. */
export function ownIdeaDb(db: Database.Database, need: Need, traits: Array<{ key: string; strength: number }>, now: number): OwnIdea | null {
  const k = load(db), ideas = Object.values(k.tastes).map((t) => ({ t, w: pull(t, now) ** 2, what: idea(t, need, now) })).filter((x) => x.what && x.w > 0.01);
  if (!ideas.length) return null;
  // Not the strongest every time: people aren't clockwork. Drawn from this brain's own history, so it can be told again.
  const h = createHash("sha256").update(`${need}:${k.picks}:${Object.values(k.tastes).map((t) => `${t.name}${t.first}${t.n}`).join()}`).digest(), roll = (i: number) => h.readUInt32BE(i) / 2 ** 32;
  k.picks++;
  save(db, k);
  if (NEW[need] && roll(0) < boldness(k, traits)) return { what: NEW[need]!, about: null };
  let at = roll(4) * ideas.reduce((a, x) => a + x.w, 0);
  const hit = ideas.find((x) => (at -= x.w) <= 0) ?? ideas.at(-1)!;
  return { what: hit.what!, about: hit.t.name };
}

// ─── getting used to things ──────────────────────────────────────────────────

/** @internal How strongly a feeling lands, given how usual it has become. Remembers it. Bad things are got used to more slowly. */
export function settleDb(db: Database.Database, key: string, valence: 1 | -1, size: number, now: number): number {
  const k = load(db), u = k.usual[key], s = u ? u.s * 0.5 ** ((now - u.last) / (3 * DAY)) : 0;
  const usual = u ? Math.min(size, u.size) : 0, lands = usual / (1 + (valence > 0 ? 0.4 : 0.15) * s) + (size - usual);
  // Someone who has not had it for long starts afresh.
  k.usual[key] = { s: s + 1, size: u && s > 0.3 ? u.size + 0.25 * (size - u.size) : size, last: now };
  save(db, k);
  return lands;
}

// ─── knowing it ──────────────────────────────────────────────────────────────

const WORDS: Partial<Record<Standing, string>> = { like: "You like", interest: "You're really into", passion: "You love", dislike: "You don't like" };
const tasteWords = (t: Taste, now: number) => {
  const st = standing(t, now), lead = st === "faded" ? (t.feel > 0 ? "You used to like" : "You once didn't like") : WORDS[st];
  return lead ? `${lead} ${t.name}${t.note ? ` ("${t.note.replace(/["“”„]/g, "'")}")` : ""}` : "";
};
/** @internal What this text brings to mind, for the agent alone. */
export function tastesNamed(db: Database.Database, text: string, now: number, max = 2): Array<{ key: string; text: string }> {
  return inText(load(db), text).map((t) => ({ key: keyOf(t.name), text: tasteWords(t, now) })).filter((x) => x.text).slice(0, max);
}
export interface TasteView extends Taste { standing: Standing }
/** Everything they have a feeling about, what means most first. */
export const tastesOf = (agentId: string, now = Date.now()): TasteView[] => { const db = getDb(agentId); return Object.values(load(db).tastes).sort((a, b) => holds(b, now) - holds(a, now)).map((t) => ({ ...t, standing: standing(t, now) })); };
/** One line of who they have become, for when the brain can't be asked. */
export function tastesLine(agentId: string, now = Date.now()): string {
  const all = tastesOf(agentId, now), of = (...s: Standing[]) => all.filter((t) => s.includes(t.standing)).slice(0, 5).map((t) => t.name).join(", ");
  const love = of("passion", "interest"), like = of("like"), not = of("dislike");
  return [love ? `You're into ${love}.` : "", like ? `You like ${like}.` : "", not ? `You don't like ${not}.` : ""].filter(Boolean).join(" ");
}
/** Lines for `brain_inner status`. */
export function formatTastes(agentId: string, cfg: Partial<BrainConfig>, now = Date.now()): string[] {
  if (!tastesOn(cfg, agentId)) return [];
  const all = tastesOf(agentId, now).filter((t) => t.standing !== "new" && t.standing !== "indifferent").slice(0, 15);
  return all.length ? ["What you like and don't:", ...all.map((t) => `  ${tasteWords(t, now)}. ${t.own ? `${t.own} day${t.own === 1 ? "" : "s"} by choice, l` : "L"}ast ${durationWords(now - t.last)} ago.`)] : [];
}
