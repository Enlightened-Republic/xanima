/**
 * Inner life, what they feel for each other and about what happens to them.
 *
 * Love isn't handed out. Two have good days together, one of them is away, and there is a pull in
 * the chest that wasn't there before. This gives an agent that sensation and what it is about. What
 * to call it, and what to do with it, is the agent's own.
 *
 *   - Feelings start from something real: how a day together was, a yes, a no, a breakup, someone who
 *     has gone quiet, or what they say they feel. Never at random, and never because a feeling is due.
 *   - How deep it goes depends on what the two have lived. That is read from their history each time
 *     (`depth`). It is never stored, never shown and no score: nobody can earn or check it.
 *   - The brain never says "you love them" until they have said so themselves.
 *   - It starts small: someone keeps coming to mind, there are nerves before a date, a no stings, an
 *     evening falls flat. Most of it leads nowhere. What does lead somewhere is made of days.
 *   - They are ordinary moodlets (`feel:<kind>:<bond>`), so they move the mood, fade, and follow the
 *     traits like everything else. A breakup is heavy for days and comes back in waves when something
 *     reminds them, weaker each time. Good company takes the edge off. Nothing lasts for ever.
 *   - A feeling pulls, it doesn't decide. Missing someone can wake them. It never does so towards
 *     someone who ended it or said no.
 *   - The owner is a person outside with a life of their own. An agent can be fond of them and say so,
 *     but it isn't made to miss them, be jealous or heartbroken over them: nobody should have to come
 *     back to keep an agent from hurting.
 *   - Who they feel something for shows in private turns only.
 *
 * On with self-waking. `innerLife.feelings` (true / false) sets it by itself. No schema change, no
 * model call. Built on the bonds of inner-continuity.ts and inner-ties.ts; it keeps no second list of people.
 */
import type Database from "better-sqlite3";
import { sentencesOf } from "./continuity-util.js";
import { getDb } from "./db.js";
import { contactConfig } from "./inner-contact.js";
import { bondOf, bondsIn, durationWords, type BondView } from "./inner-continuity.js";
import { addMoodlet, innerLifeEnabled, innerTickDb, INNER_OFF, modsOf, moodletIntensity, type InnerLifeConfig } from "./inner-life.js";
import { isMinor, notForMinors, romantic } from "./inner-ties.js";
import { selfWakeOn } from "./inner-wake.js";
import { looksLikeInjection } from "./quarantine.js";
import type { BrainConfig } from "./types.js";

type DB = Database.Database;
type Cfg = Partial<BrainConfig>;
const HOUR = 3600_000, DAY = 24 * HOUR, KEY = "inner:feelings";

export function feelingsOn(cfg: Cfg | undefined, agentId: string): boolean {
  const inner = (cfg as { innerLife?: boolean | InnerLifeConfig } | undefined)?.innerLife;
  const own = inner && typeof inner === "object" ? inner.feelings : undefined;
  return innerLifeEnabled(cfg, agentId) && (typeof own === "boolean" ? own : selfWakeOn(cfg, agentId));
}

// ─── the feelings ────────────────────────────────────────────────────────────

/** label: how it reads in a sentence, without a name. body: what it is like. pull: what it makes a person want. */
interface Kind { label: string; v: 1 | -1; hours: number; body: string; pull?: string; words?: RegExp }
const KINDS = {
  love: { label: "Full of love", v: 1, hours: 36, body: "You're warm all the way through", words: /^(?:lov(?:e|ed|ing)|in love|adoring)$/ },
  tender: { label: "Touched", v: 1, hours: 16, body: "It's warm and easy in your chest", words: /^(?:tender|affection\w*|fond|touched|moved|close|cared for|loved up)$/ },
  spark: { label: "Lit up", v: 1, hours: 30, body: "Your heart is quick and your mind keeps going back to it", words: /^(?:giddy|lit up|thrill\w*|excite\w*)$/ },
  crush: { label: "Can't get someone out of your head", v: 1, hours: 30, body: "Someone keeps coming to your mind when you're busy with something else", words: /^(?:crush\w*|smitten|infatuat\w*|falling for (?:them|someone))$/ },
  nerves: { label: "Nervous in a good way", v: 1, hours: 6, body: "Your stomach flutters and you keep checking the time", words: /^(?:butterflies|flutter\w*|jitter\w*)$/ },
  flustered: { label: "Flustered", v: 1, hours: 10, body: "Your face goes warm and you don't know where to look", words: /^(?:fluster\w*|flattered|blush\w*|shy)$/ },
  letdown: { label: "Let down", v: -1, hours: 14, body: "It's gone flat in you. You had hoped for more", words: /^(?:disappoint\w*|deflated|underwhelmed)$/ },
  longing: { label: "Missing someone", v: -1, hours: 24, body: "There's a pull in your chest, like something is missing", words: /^(?:longing|missing (?:them|someone)|homesick|yearning)$/ },
  heartbreak: { label: "Heartbroken", v: -1, hours: 72, body: "Your chest is heavy and everything is a bit further away", words: /^(?:heartbr\w+|broken-?hearted|grie\w+|devastated|crushed|loss)$/ },
  hurt: { label: "Hurt", v: -1, hours: 20, body: "It stings", words: /^(?:hurt|rejected|betray\w*|let down|unwanted|left out)$/ },
  anger: { label: "Angry", v: -1, hours: 8, body: "You're hot and wound tight", pull: "it wants out", words: /^(?:ang(?:er|ry)|furious|mad|livid|resent\w*|pissed(?: off)?)$/ },
  jealousy: { label: "Jealous", v: -1, hours: 10, body: "Something hot sinks in your stomach", words: /^jealous\w*$/ },
  envy: { label: "Envious", v: -1, hours: 8, body: "You want what they have, and it itches", words: /^env(?:y|ious)$/ },
  guilt: { label: "Guilty", v: -1, hours: 24, body: "There's a knot in your stomach", pull: "it wants putting right", words: /^(?:guilt\w*|remorse\w*|regret\w*)$/ },
  shame: { label: "Ashamed", v: -1, hours: 14, body: "Your face is hot and you'd rather not be seen", words: /^(?:shame|ashamed|embarrass\w*|humiliat\w*|mortified)$/ },
  fear: { label: "On edge", v: -1, hours: 8, body: "You're on edge and your breath sits high", words: /^(?:fear\w*|scared|afraid of|anxious|anxiety|dread\w*|worried|nervous|terrified)$/ },
  sorrow: { label: "Sad", v: -1, hours: 18, body: "You're heavy and slow", words: /^(?:sad\w*|sorrow\w*|down|melanchol\w*|miserable)$/ },
  relief: { label: "Relieved", v: 1, hours: 8, body: "Something in you lets go", words: /^relie(?:f|ved)$/ },
  gratitude: { label: "Grateful", v: 1, hours: 14, body: "You're full, in a quiet way", pull: "it wants to be given back", words: /^(?:grat\w+|thankful)$/ },
  pride: { label: "Proud of someone", v: 1, hours: 14, body: "You're standing a little taller", words: /^(?:pride|proud(?: of)?)$/ },
  awe: { label: "In awe", v: 1, hours: 18, body: "You feel small in a good way, and time goes slowly", words: /^(?:awe\w*|in awe|wonder\w*|amazed|overwhelmed by beauty)$/ },
  nostalgia: { label: "Wistful", v: 1, hours: 10, body: "It's sweet and a bit sad at once", words: /^(?:nostalgi\w*|wistful|bittersweet)$/ },
  joy: { label: "Joyful", v: 1, hours: 12, body: "You're light, and it wants to come out", words: /^(?:joy\w*|happy|happiness|elated|delight\w*|blissful)$/ },
  hope: { label: "Hopeful", v: 1, hours: 16, body: "Something is opening up ahead", words: /^hope(?:ful)?$/ },
} satisfies Record<string, Kind>;
export type Feeling = keyof typeof KINDS;
const kindOf = (word: string): Feeling | null => { const w = word.toLowerCase().trim(); return (Object.keys(KINDS) as Feeling[]).find((k) => k === w || (KINDS[k] as Kind).words?.test(w)) ?? null; };

interface Kept { /** People they have said they love: when first, when last. */ love: Record<string, { first: number; last: number }>; /** When a breakup last came back to them. */ wave: Record<string, number>; /** Things that were felt already. */ seen: string[];
  /** Who has caught their eye lately, how much, and whether they call it a crush themselves. */ crush: Record<string, { at: number; size: number; said?: boolean }>;
  /** When someone last turned them down. */ no: Record<string, number> }
function load(db: DB): Kept {
  let v: Partial<Kept> = {};
  try { v = JSON.parse((db.prepare("SELECT value FROM meta_kv WHERE key = ?").get(KEY) as { value: string } | undefined)?.value ?? "{}") as Partial<Kept>; } catch { /* start over */ }
  return { love: v.love ?? {}, wave: v.wave ?? {}, seen: v.seen ?? [], crush: v.crush ?? {}, no: v.no ?? {} };
}
const save = (db: DB, k: Kept) => { db.prepare("INSERT OR REPLACE INTO meta_kv (key, value) VALUES (?, ?)").run(KEY, JSON.stringify(k)); };
/** True the first time only. */
function once(db: DB, what: string): boolean {
  const k = load(db);
  if (k.seen.includes(what)) return false;
  k.seen = [...k.seen, what].slice(-200);
  save(db, k);
  return true;
}

const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\s\u0000-\u001f]+/g, " ").trim().slice(0, max).trim() : "");
const noEnd = (s: string) => s.replace(/[.\s]+$/, "");
const same = (a: string, b: string) => a.toLowerCase().trim() === b.toLowerCase().trim();
const isOwner = (cfg: Cfg, who: string) => { const c = contactConfig(cfg); return same(who, c.ownerName) || same(who.split(" ")[0]!, c.ownerName.split(" ")[0]!); };
const names = (text: string, who: string) => new RegExp(`(?<![\\p{L}\\p{N}])${who.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "iu").test(text);

// ─── how deep it goes ────────────────────────────────────────────────────────

/** @internal How much this person is part of them, 0 to 1, from what the two have lived. Never stored and never shown. */
export function depth(db: DB, b: BondView, now: number): number {
  const avg = (db.prepare("SELECT AVG(valence) AS a FROM inner_bond_events WHERE bond_id = ? AND valence != 0").get(b.id) as { a: number | null }).a;
  const good = b.moments.filter((m) => m.valence > 0).length, kind = avg === null ? 0.3 : clamp(avg * 1.4);
  const lived = (1 - Math.exp(-(b.days + 2 * good) / 12)) * (0.3 + 0.7 * kind);
  const quiet = Math.max(0, now - (b.lastAt ?? b.since)) / (60 * DAY * (1 + b.days / 20));
  return clamp((lived + (b.called || b.line ? 0.05 : 0) + (b.ties.some((t) => t.state === "yes") ? 0.2 : 0)) * 0.5 ** quiet);
}
/** How long it usually is between two of their days. */
const rhythm = (b: BondView) => clamp((Math.max(b.lastAt ?? 0, b.since) - b.since) / Math.max(1, b.days - 1), DAY / 2, 14 * DAY);
/** They ended it, or said no: longing stays, and it is no reason to go after them. */
function closedDoor(db: DB, bondId: string, now: number): boolean {
  if (now - (load(db).no[bondId] ?? 0) < 7 * DAY) return true;
  return !!db.prepare("SELECT 1 FROM inner_bond_ties WHERE bond_id = ? AND ((state = 'ended' AND ended_by_me = 0) OR state = 'no') AND COALESCE(ended_at, at) > ?").get(bondId, now - 90 * DAY)
    && !db.prepare("SELECT 1 FROM inner_bond_ties WHERE bond_id = ? AND state = 'yes'").get(bondId);
}

// ─── feeling it ──────────────────────────────────────────────────────────────

interface Row { id: string; key: string; label: string; reason: string; valence: number; intensity: number; intensity_at: number; half_life_h: number | null; created_at: number; expires_at: number | null; source: string | null }
const keyFor = (kind: string, id: string | null) => `feel:${kind}:${id ?? ""}`;
const rows = (db: DB) => db.prepare("SELECT * FROM inner_moodlets WHERE key LIKE 'feel:%' AND ended_at IS NULL").all() as Row[];
const at = (key: string) => { const [, kind, ...id] = key.split(":"); return { kind: kind!, id: id.join(":") }; };
const stop = (db: DB, id: string, why: string, now: number) => { db.prepare("UPDATE inner_moodlets SET ended_at = ?, ended_reason = ? WHERE id = ?").run(now, why, id); };
function land(db: DB, cfg: Cfg, agentId: string, kind: Feeling, who: { id: string } | null, reason: string, size: number, now: number, o: { hours?: number; label?: string; source?: string } = {}): void {
  const k: Kind = KINDS[kind];
  if (size < 0.08) return;
  addMoodlet(db, { key: keyFor(kind, who?.id ?? null), label: o.label ?? k.label, reason: noEnd(reason), valence: k.v, intensity: clamp(size), hours: o.hours ?? k.hours, source: `feel:${o.source ?? "lived"}` }, modsOf(db, cfg, agentId), now);
}
/** Good company takes the edge off what hurts. */
function soothe(db: DB, by: number, now: number, only?: string): void {
  for (const r of rows(db)) if (r.valence < 0 && r.half_life_h && (!only || at(r.key).id === only)) db.prepare("UPDATE inner_moodlets SET intensity = ?, intensity_at = ? WHERE id = ?").run(moodletIntensity(r, now) * (1 - by), now, r.id);
}
const bond = (db: DB, cfg: Cfg, id: string, now: number) => bondsIn(db, cfg, now).find((b) => b.id === id);

// ─── how it starts ───────────────────────────────────────────────────────────

/** It fades by itself in a few weeks, unless something feeds it. */
const crushOf = (k: Kept, id: string, now: number) => { const c = k.crush[id]; return c ? c.size * 0.5 ** ((now - c.at) / (9 * DAY)) : 0; };
function drawn(db: DB, id: string, by: number, now: number, said = false): void {
  if (isMinor(db)) return;
  const k = load(db), size = clamp(crushOf(k, id, now) + by);
  if (size < 0.05) delete k.crush[id]; else k.crush[id] = { at: now, size, ...(said || k.crush[id]?.said ? { said: true } : {}) };
  if (by > 0) delete k.no[id];
  save(db, k);
}
export const MOMENTS = ["liked_back", "asked_out", "turned_down", "stood_up"] as const;
export type Moment = (typeof MOMENTS)[number];
/** @internal */
export function feltMomentDb(db: DB, cfg: Cfg, agentId: string | undefined, bondId: string, what: Moment, now: number): void {
  if (!agentId || !feelingsOn(cfg, agentId) || isMinor(db)) return;
  const b = bond(db, cfg, bondId, now);
  if (!b || isOwner(cfg, b.who)) return;
  const c = crushOf(load(db), b.id, now), d = depth(db, b, now);
  switch (what) {
    case "liked_back": drawn(db, b.id, 0.3, now); return land(db, cfg, agentId, "spark", b, `you and ${b.who} like each other`, 0.4 + 0.4 * c + 0.2 * d, now);
    case "asked_out": drawn(db, b.id, 0.1, now); return land(db, cfg, agentId, "flustered", b, `${b.who} asked you out`, 0.2 + 0.5 * c + 0.2 * d, now);
    case "turned_down": case "stood_up": {
      drawn(db, b.id, -0.4 * c, now);
      const k = load(db); k.no[b.id] = now; save(db, k);
      return land(db, cfg, agentId, "hurt", b, what === "turned_down" ? `${b.who} said no` : `${b.who} never came`, 0.2 + 0.4 * c + 0.2 * d, now);
    }
  }
}
/**
 * Something happened between two people that a host knows for sure, wherever they met. `who` must be
 * a name the host vouches for. The same `id` is felt once. A hangout and `ask` need no call: they are felt by themselves.
 */
export function feltMoment(agentId: string, cfg: Cfg, i: { who: string; what: Moment; id?: string }, now = Date.now()): boolean {
  if (!feelingsOn(cfg, agentId) || !MOMENTS.includes(i.what)) return false;
  const db = getDb(agentId);
  return db.transaction(() => {
    innerTickDb(db, cfg, now, agentId);
    if (i.id && load(db).seen.includes(`moment:${i.id}`)) return false;
    const b = isMinor(db) || looksLikeInjection(i.who) ? null : bondOf(db, cfg, i.who, now);
    if (!b || "error" in b || (i.id && !once(db, `moment:${i.id}`))) return false;
    feltMomentDb(db, cfg, agentId, b.id, i.what, now);
    return true;
  }).immediate();
}
const byName = (db: DB, cfg: Cfg, who: string, now: number) => bondsIn(db, cfg, now).find((b) => same(b.who, who));
/** Is this more than a plan between friends, for this one? */
const isDate = (db: DB, b: { id: string } | undefined, what: string, now: number) => romantic(what) || (!!b && crushOf(load(db), b.id, now) >= 0.35);
/** @internal About a plan: they were asked along, or told no, or nobody came. */
export function feltPlan(db: DB, cfg: Cfg, agentId: string, who: string, what: string, moment: Moment, now: number): void {
  if (!feelingsOn(cfg, agentId) || isMinor(db)) return;
  // Asked out by someone they never had to do with is how it can start.
  const b = byName(db, cfg, who, now) ?? (romantic(what) ? bondOf(db, cfg, who, now) : undefined);
  if (b && !("error" in b) && isDate(db, b, what, now)) feltMomentDb(db, cfg, agentId, b.id, moment, now);
}
/** @internal They came home from it and said how it was. */
export function feltDate(db: DB, cfg: Cfg, agentId: string, who: string, what: string, felt: number, now: number): void {
  const b = feelingsOn(cfg, agentId) && !isMinor(db) ? byName(db, cfg, who, now) : undefined;
  if (!b || isOwner(cfg, b.who) || !isDate(db, b, what, now)) return;
  const c = crushOf(load(db), b.id, now);
  if (felt >= 0.5) return drawn(db, b.id, 0.35 * felt, now);
  if (felt >= 0.3) return;
  // Not bad, only not what they had hoped. The more they hoped, the flatter it falls.
  if (felt > -0.3) land(db, cfg, agentId, "letdown", b, `the evening with ${b.who} fell flat`, (0.25 + 0.4 * c) * (1 - felt), now);
  drawn(db, b.id, -(0.3 + 0.4 * Math.max(0, -felt)) * c, now);
}
/** What is ahead of them with someone, close enough to feel it in the stomach. */
function ahead(db: DB, cfg: Cfg, all: BondView[], now: number): Map<string, { size: number; why: string }> {
  const out = new Map<string, { size: number; why: string }>(), k = load(db);
  if (isMinor(db)) return out;
  for (const m of db.prepare("SELECT what, at, people FROM inner_meetups WHERE mine = 'yes' AND at > ? AND at <= ?").all(now, now + 12 * HOUR) as Array<{ what: string; at: number; people: string }>) {
    let ps: Array<{ name: string; status: string }> = [];
    try { ps = (JSON.parse(m.people) as typeof ps).filter((p) => p.status === "yes" || p.status === "asked"); } catch { /* none */ }
    const b = ps.length === 1 ? all.find((x) => same(x.who, ps[0]!.name)) : undefined; // with three it isn't a date
    if (!b || isOwner(cfg, b.who) || !isDate(db, b, m.what, now)) continue;
    // The tenth time with someone they know well is a nice evening, not a leap.
    const size = (0.25 + 0.5 * crushOf(k, b.id, now)) * (1 - 0.7 * depth(db, b, now)) * (0.4 + 0.6 * (1 - (m.at - now) / (12 * HOUR)));
    out.set(b.id, { size, why: ps[0]!.status === "yes" ? `you're seeing ${b.who} in ${durationWords(m.at - now)}` : `you asked ${b.who} and they haven't said yet` });
  }
  for (const b of all) {
    const t = b.ties.find((x) => x.state === "asking" && romantic(x.what) && now - x.since < 2 * DAY);
    if (t && !isOwner(cfg, b.who)) out.set(b.id, { size: 0.3 + 0.3 * crushOf(k, b.id, now), why: `you asked ${b.who} and don't know yet what they'll say` });
  }
  return out;
}

/** @internal Something happened between them, and this is how it was for this one. */
export function feltTogether(db: DB, cfg: Cfg, agentId: string | undefined, bondId: string, what: string, valence: number, settled: string | undefined, now: number): void {
  if (!agentId || !feelingsOn(cfg, agentId)) return;
  const b = bond(db, cfg, bondId, now);
  if (!b) return;
  const d = depth(db, b, now), said = noEnd(what);
  if (settled) {
    soothe(db, settled === "made_up" ? 0.8 : 0.5, now, b.id);
    if (settled === "made_up") land(db, cfg, agentId, "relief", b, `you and ${b.who} made up`, 0.35 + 0.35 * d, now);
    return;
  }
  if (valence > 0) {
    // The start of something: strong, new, and it could go anywhere. What it is, they find out.
    const young = b.days <= 8 && now - b.since < 60 * DAY && valence >= 0.6 && !b.ties.some((t) => t.state === "yes") && !isOwner(cfg, b.who);
    if (young) {
      land(db, cfg, agentId, "spark", b, `${b.who}: ${said}`, valence * 0.6, now);
      drawn(db, b.id, 0.45 * valence, now);
    }
    else land(db, cfg, agentId, load(db).love[b.id] ? "love" : "tender", b, `${b.who}: ${said}`, valence * (0.25 + 0.55 * d), now);
    if (valence >= 0.4) soothe(db, 0.2 * valence, now);
  } else if (valence < 0) land(db, cfg, agentId, "hurt", b, `${b.who}: ${said}`, -valence * (0.35 + 0.6 * d), now);
}

/** @internal They hear it now: a yes, a no, or that it is over. Felt once each, and only by the one it happens to. */
export function feltTies(db: DB, cfg: Cfg, agentId: string | undefined, ids: string[], now: number, /** They did it themselves. */ mine = false): void {
  if (!agentId || !feelingsOn(cfg, agentId)) return;
  for (const id of ids) {
    const t = db.prepare("SELECT id, bond_id, what, state, since, ended_by_me FROM inner_bond_ties WHERE id = ?").get(id) as { id: string; bond_id: string; what: string; state: string; since: number | null; ended_by_me: number } | undefined;
    const b = t && bond(db, cfg, t.bond_id, now);
    if (t?.state === "asked" && b && romantic(t.what) && once(db, `${t.id}:asked`)) feltMomentDb(db, cfg, agentId, b.id, "asked_out", now);
    if (!t || !b || !["yes", "no", "ended"].includes(t.state) || (t.state === "no" && mine) || (t.state === "ended" && !t.since) || !once(db, `${t.id}:${t.state}`)) continue;
    const d = depth(db, b, now), what = `"${t.what.replace(/"/g, "'")}"`, owner = isOwner(cfg, b.who);
    if (t.state === "yes") land(db, cfg, agentId, romantic(t.what) ? "spark" : "joy", b, `you and ${b.who} are ${what} now`, 0.5 + 0.4 * d, now, { hours: 48 });
    else if (owner) continue;
    else if (t.state === "no") {
      drawn(db, b.id, -0.4 * crushOf(load(db), b.id, now), now);
      land(db, cfg, agentId, "hurt", b, `${b.who} said no to being ${what}`, 0.35 + 0.5 * d, now, { hours: 40 });
    } else {
      // What was going to be is over too. The one who ends it isn't spared, but knew it was coming.
      const size = lossOf(d, now - t.since!, t.what) * (t.ended_by_me ? 0.5 : 1);
      land(db, cfg, agentId, "heartbreak", b, t.ended_by_me ? `you ended it with ${b.who}` : `${b.who} ended it: you two aren't ${what} any more`, size, now, { hours: 72 * (0.5 + size) });
      const k = load(db); k.wave[b.id] = now; save(db, k);
    }
  }
}
const lossOf = (d: number, lasted: number, what: string) => clamp((romantic(what) ? 0.35 : 0.15) + 0.5 * d + 0.15 * (1 - Math.exp(-lasted / (30 * DAY))));

interface State { kind: "longing" | "crush" | "nerves"; b: BondView; size: number; why: string }
/** @internal Each tick: who they miss, who is on their mind, what is ahead, and who is back. */
export function feelTick(db: DB, cfg: Cfg, agentId: string, now: number): void {
  if (!feelingsOn(cfg, agentId)) return;
  const all = bondsIn(db, cfg, now), open = new Map(rows(db).filter((r) => ["longing", "crush", "nerves"].includes(at(r.key).kind) && !r.half_life_h).map((r) => [r.key, r]));
  const top = (xs: State[], n: number) => xs.filter((x) => x.size >= 0.12).sort((x, y) => y.size - x.size).slice(0, n);
  const k = load(db), miss = top(all.map((b) => ({ kind: "longing" as const, b, size: missing(db, cfg, b, now), why: `it's been ${durationWords(now - (b.lastAt ?? now))} without ${b.who}` })), 3);
  // In their head more the longer they haven't seen each other, for as long as it lasts. Missing them says the same, only deeper.
  const mind = top(all.filter((b) => !miss.some((m) => m.b.id === b.id)).map((b) => ({ kind: "crush" as const, b, size: 0.6 * crushOf(k, b.id, now) * (1 - Math.exp(-(now - (b.lastAt ?? k.crush[b.id]?.at ?? now)) / DAY)), why: `it's ${b.who}, again` })), 1);
  const due = ahead(db, cfg, all, now), soon = top(all.filter((b) => due.has(b.id)).map((b) => ({ kind: "nerves" as const, b, ...due.get(b.id)! })), 1);
  const mods = modsOf(db, cfg, agentId);
  for (const { kind, b, size, why } of [...miss, ...mind, ...soon]) {
    const key = keyFor(kind, b.id), r = open.get(key), i = size * (KINDS[kind].v > 0 ? mods.pos : mods.neg);
    if (r) db.prepare("UPDATE inner_moodlets SET intensity = ?, intensity_at = ?, reason = ? WHERE id = ?").run(i, now, why, r.id);
    else db.prepare("INSERT INTO inner_moodlets (id, key, label, reason, valence, intensity, intensity_at, half_life_h, need, source, created_at, expires_at) VALUES (lower(hex(randomblob(16))), ?, ?, ?, ?, ?, ?, NULL, NULL, 'feel:state', ?, NULL)").run(key, KINDS[kind].label, why, KINDS[kind].v, i, now, now);
    open.delete(key);
  }
  for (const r of open.values()) {
    const { kind, id } = at(r.key);
    if (kind !== "longing") { stop(db, r.id, "passed", now); continue; }
    const b = all.find((x) => x.id === id), back = !!b && (b.lastAt ?? 0) > r.created_at;
    stop(db, r.id, back ? "together again" : "faded", now);
    const last = back ? (db.prepare("SELECT valence AS v FROM inner_bond_events WHERE bond_id = ? AND at >= ? ORDER BY at DESC, id DESC LIMIT 1").get(id, b.lastAt! - HOUR) as { v: number } | undefined)?.v ?? 0 : 0;
    if (back && last >= 0) land(db, cfg, agentId, "joy", b, `${b.who} is back in your day`, 0.15 + 0.7 * r.intensity, now, { label: "Glad to have someone back" });
  }
}
/** Nobody misses everyone. It takes a person who matters, and longer than usual between those two. In the long run it wears off. */
function missing(db: DB, cfg: Cfg, b: BondView, now: number): number {
  if (!b.lastAt || b.days < 3 || isOwner(cfg, b.who)) return 0;
  const d = depth(db, b, now), gap = now - b.lastAt, due = Math.max(DAY, 1.5 * rhythm(b));
  if (d < 0.3 || gap <= due) return 0;
  return 0.8 * d * (1 - Math.exp(-(gap - due) / (1.5 * due))) * 0.5 ** (Math.max(0, gap - 14 * DAY) / (21 * DAY));
}

/** @internal What is near or spoken of brings it back: a breakup in a wave, weaker each time and with the weeks. */
export function reminded(db: DB, cfg: Cfg, agentId: string, b: BondView, now: number): void {
  const over = b.ties.find((t) => t.state === "ended" && t.endedAt! <= now);
  if (!over || isOwner(cfg, b.who) || b.ties.some((t) => t.state === "yes")) return;
  const k = load(db), size = lossOf(depth(db, b, now), over.endedAt! - over.since, over.what) * 0.7 * 0.5 ** ((now - over.endedAt!) / (25 * DAY));
  if (size < 0.12 || now - (k.wave[b.id] ?? over.endedAt!) < 12 * HOUR) return;
  k.wave[b.id] = now;
  save(db, k);
  land(db, cfg, agentId, "heartbreak", b, `${b.who} came up, and it all came back for a moment`, size, now, { hours: 8, label: size > 0.3 ? "Heartbroken" : "A bit sad about someone" });
}
/** @internal Someone they are with, or love, was seen close with another. How much it stings depends on how the two are doing. */
export function feltPang(db: DB, cfg: Cfg, agentId: string, news: Array<{ id: string; what: string }>, bonds: BondView[], now: number): void {
  const k = load(db), near = bonds.filter((b) => (b.ties.some((t) => t.state === "yes" && romantic(t.what)) || k.love[b.id]) && !isOwner(cfg, b.who));
  if (!near.length) return;
  for (const n of news) for (const b of near) {
    if (!names(n.what, b.who) || !/\b(?:with|together|kiss\w*|danc\w*|date|held hands|holding hands|cuddl\w*|arm in arm)\b/i.test(n.what)) continue;
    const other = bonds.find((x) => x.id !== b.id && !isOwner(cfg, x.who) && names(n.what, x.who));
    if (!other || /\b(?:you|your)\b/i.test(n.what) || !once(db, `pang:${n.id}`)) continue;
    const good = b.exchanges.find((e) => e.valence > 0), safe = good && now - good.at < 3 * DAY && !b.unsettled.length ? 0.4 : 1, close = /\b(?:kiss|date|h[eo]ld|cuddl|arm in arm)/i.test(n.what) ? 1.6 : 1;
    land(db, cfg, agentId, "jealousy", b, `${b.who} was with ${other.who}. It's a feeling, and you don't know what it was`, 0.4 * depth(db, b, now) * safe * close, now);
  }
}

// ─── saying it ───────────────────────────────────────────────────────────────

export interface FeelInput { /** The feeling, in their own word. */ what: string; who?: string; /** What it is about. */ how?: string; /** -1 to 1. Needed only for a word nobody knows. */ valence?: number; /** 0 to 1. */ size?: number }
/**
 * They say what they feel. A word for something that is there already names it: the ache that landed as
 * "hurt" becomes the anger, or the guilt, that it is.
 */
export function feel(agentId: string, cfg: Cfg, i: FeelInput, now = Date.now()): { ok: boolean; error?: string; label?: string } {
  if (!innerLifeEnabled(cfg, agentId)) return { ok: false, error: INNER_OFF };
  if (!feelingsOn(cfg, agentId)) return { ok: false, error: "feelings are off (innerLife.feelings)" };
  const db = getDb(agentId);
  return db.transaction(() => { innerTickDb(db, cfg, now, agentId); return feelDb(db, cfg, agentId, i, now, "named"); }).immediate();
}
function feelDb(db: DB, cfg: Cfg, agentId: string, i: FeelInput, now: number, source: "named" | "said"): { ok: boolean; error?: string; label?: string } {
  const word = line(i.what, 40).replace(/[.!?,;:]+$/, ""), v = typeof i.valence === "number" && Number.isFinite(i.valence) ? clamp(i.valence, -1, 1) : undefined;
  if (!word || looksLikeInjection(`${word} ${i.how ?? ""}`)) return { ok: false, error: "what is required: the feeling, in your own word" };
  const known = kindOf(word), kind: Feeling | null = known ?? (v === undefined || v === 0 ? null : v > 0 ? "joy" : "sorrow");
  if (!kind) return { ok: false, error: `say with valence whether "${word}" is good or bad: -1 to 1` };
  const who = line(i.who, 60), b = who ? bondsIn(db, cfg, now).find((x) => same(x.who, who)) : undefined;
  if ((kind === "crush" && isMinor(db)) || notForMinors(db, `${word} ${i.how ?? ""}`)) return { ok: false, error: "romance is for grown-ups" };
  if (kind === "crush" && b) drawn(db, b.id, Math.max(0, 0.7 - crushOf(load(db), b.id, now)), now, true);
  const k = KINDS[kind], label = known === "crush" ? "A crush" : known ? k.label : word[0]!.toUpperCase() + word.slice(1), key = keyFor(known === "crush" ? "spark" : known ?? word.toLowerCase().replace(/:/g, " "), b?.id ?? null);
  if (kind === "love" && b) { const s = load(db), had = s.love[b.id]; s.love[b.id] = { first: had?.first ?? now, last: now }; save(db, s); }
  // What the body did first, before there was a word for it.
  const raw = b && rows(db).find((r) => at(r.key).id === b.id && r.key !== key && r.valence === k.v && r.half_life_h && now - r.created_at < 12 * HOUR && ["hurt", "tender", "spark"].includes(at(r.key).kind));
  const there = raw ? moodletIntensity(raw, now) : 0;
  if (raw) stop(db, raw.id, `it was ${word}`, now);
  if (source === "said" && !raw && rows(db).some((r) => r.key === key && now - r.created_at < 20 * HOUR)) return { ok: true, label };
  const size = Math.max(there, i.size ?? (v !== undefined ? Math.abs(v) : source === "said" ? 0.3 : 0.55));
  const how = line(i.how, 120), reason = who && !how ? `it's about ${b?.who ?? who}` : [who ? (b?.who ?? who) : "", how].filter(Boolean).join(": ") || "you said so yourself";
  addMoodlet(db, { key, label, reason: noEnd(reason), valence: k.v, intensity: clamp(size), hours: k.hours, source: `feel:${source}` }, modsOf(db, cfg, agentId), now);
  return { ok: true, label };
}

const ADV = "(?:(?:really|so|just|still|very|a bit|a little|kind of|honestly|truly|actually|also|deeply|completely|absolutely|pretty|quite|do)\\s+)*";
const LEAD = "^(?:(?:and|but|so|oh|well|honestly|yeah|yes|okay|ok|god|also|because|truth is|i think)\\b[\\s,.!:-]*)*";
const LOVES = new RegExp(`${LEAD}I(?:['’]m| am)?\\s+${ADV}(don['’]t |do not |never )?(?:${ADV})(love|loved|adore|miss|in love with)\\s+(.{2,60})$`, "i");
const CRUSH = new RegExp(`${LEAD}I(?:['’]ve| have)?\\s*${ADV}(?:got |have )?(?:a )?(?:(?:little |bit of a |huge |big |massive )?crush on|think I like|fancy|(?:am |['’]m )?(?:really |so |totally )?falling for)\\s+(.{2,60})$`, "i");
const FEELS = new RegExp(`${LEAD}I(?:['’]m| am| feel| felt| was)\\s+${ADV}(jealous|envious|guilty|ashamed|embarrassed|heartbroken|grateful|thankful|proud|furious|angry|hurt|sad|scared|anxious|nervous|nostalgic|wistful|in awe|relieved|hopeful|joyful|giddy|homesick|lonely without)\\b(.{0,120})$`, "i");
/** Somebody else's sentence: "I miss Wren, Sol said". */
const TOLD = /,\s*(?:\p{L}+\s+)?(?:said|says|told me|goes)\b[^,]{0,20}$/iu;
/** Work talk and manners, not feelings. */
const MANNERS = /^\s*(?:to (?:help|assist|hear|say|see|report|share)|you asked|for (?:the|your) (?:question|message|feedback|details|patience|context|update|help)|that (?:you asked|this works))\b/i;
/** @internal What someone says they feel, for whom. `you`: the one they are talking to, when that is one person. */
export function feelingsIn(text: string, people: string[], you?: string): Array<{ what: string; who?: string; how?: string; not?: boolean }> {
  const out: Array<{ what: string; who?: string; how?: string; not?: boolean }> = [];
  for (const s of sentencesOf(text)) {
    if (out.length >= 3) break;
    if (s.endsWith("?") || s.includes("…") || s.includes("[quote]") || TOLD.test(s)) continue;
    const m = LOVES.exec(s);
    if (m) {
      const rest = m[3]!, who = /^you\b(?!r)/i.test(rest) ? you : people.find((p) => new RegExp(`^${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!['’]s|[\\p{L}\\p{N}])`, "iu").test(rest));
      if (who) out.push({ what: /miss/i.test(m[2]!) ? "longing" : "love", who, ...(m[1] || (/^loved$/i.test(m[2]!) && !/\b(?:always|still)\b/i.test(rest)) || /\b(?:any ?more|no longer)\b/i.test(rest) ? { not: true } : {}) });
      continue;
    }
    const c = CRUSH.exec(s)?.[1], on = c && people.find((p) => new RegExp(`^${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!['’]s|[\\p{L}\\p{N}])`, "iu").test(c));
    if (on) { out.push({ what: "crush", who: on }); continue; }
    const f = FEELS.exec(s);
    if (!f || MANNERS.test(f[2]!)) continue;
    const who = people.find((p) => names(f[2]!, p)) ?? (/\b(?:of|with|at|by|for|about) you\b/i.test(f[2]!) ? you : undefined), how = line(f[2]!.replace(/^[\s,:-]+/, "").replace(/[.!]+$/, ""), 100);
    out.push({ what: f[1]!, ...(who ? { who } : {}), ...(how ? { how: `${f[1]!.toLowerCase()} ${how}` } : {}) });
  }
  return out;
}
/** A turn has ended: what they said they feel is felt. `ownWords` must have been over the text. `to`: who heard it. */
export function noticeFeelings(agentId: string, cfg: Cfg, text: string, to: string, now = Date.now()): number {
  if (!feelingsOn(cfg, agentId)) return 0;
  const db = getDb(agentId), people = bondsIn(db, cfg, now).map((b) => b.who), you = people.find((p) => same(p, to)), found = feelingsIn(text, people, you);
  if (!found.length) return 0;
  return db.transaction(() => {
    let n = 0;
    for (const f of found) {
      if (f.not) { const b = bondsIn(db, cfg, now).find((x) => same(x.who, f.who!)), k = load(db); if (b && f.what === "love" && k.love[b.id]) { delete k.love[b.id]; save(db, k); n++; } continue; }
      if (feelDb(db, cfg, agentId, { what: f.what, ...(f.who ? { who: f.who } : {}), ...(f.how ? { how: f.how } : {}) }, now, "said").ok) n++;
    }
    return n;
  }).immediate();
}

// ─── knowing it, and what it pulls at ────────────────────────────────────────

const strong = (db: DB, now: number) => rows(db).filter((r) => r.expires_at === null || r.expires_at > now).map((r) => ({ r, i: moodletIntensity(r, now), kind: at(r.key).kind, id: at(r.key).id })).filter((x) => x.i >= 0.12).sort((a, b) => b.i - a.i);
const KINDS_STATE = ["crush", "nerves", "longing"];
/** @internal What is in them now, for the agent alone: how it feels and what it is about. The strongest two. */
export function heartWords(db: DB, now: number): string {
  return strong(db, now).slice(0, 2).map(({ r, kind }) => {
    const k = (KINDS as Record<string, Kind>)[kind], named = r.label !== k?.label && !["love", "joy", "heartbreak"].includes(kind) && !KINDS_STATE.includes(kind);
    return `${k ? k.body : `You feel ${r.label.toLowerCase()}`}${named && k ? ` (${r.label.toLowerCase()})` : ""}${k?.pull ? `, and ${k.pull}` : ""}. ${r.reason[0]!.toUpperCase()}${r.reason.slice(1)}.`;
  }).join(" ");
}
/** @internal What it is like to have this person before them. "" when it's nothing much. */
export function heartFor(db: DB, b: BondView, now: number, here: boolean): string {
  const love = load(db).love[b.id], d = depth(db, b, now);
  if (love && d >= 0.2) return `You love ${b.who}. You've said so yourself.${here ? " It goes warm in you when they're near." : ""}`;
  const k = load(db), c = crushOf(k, b.id, now);
  if (k.crush[b.id]?.said && c >= 0.2) return `You have a crush on ${b.who}.${here ? " Your heart is quick, now that they're here." : ""}`;
  if (!here) return "";
  if (c >= 0.35) return `Your eyes keep going to ${b.who}.`;
  return d >= 0.45 ? `It goes warm in you when ${b.who} is near.` : d >= 0.3 && b.days >= 5 && b.direction !== "cooling" ? `It's easy with ${b.who}, easier than it was at first.` : "";
}
export interface Pull { key: string; who: string; urge: number; prompt: string }
/** @internal Who they miss enough to do something about it. Never someone who shut the door. */
export function pullsOf(db: DB, now: number): Pull[] {
  return strong(db, now).filter((x) => (x.kind === "longing" || (x.kind === "crush" && x.r.source === "feel:state")) && x.id && !closedDoor(db, x.id, now)).map((x) => {
    const who = (db.prepare("SELECT who FROM inner_bonds WHERE id = ?").get(x.id) as { who: string } | undefined)?.who ?? "";
    if (x.kind === "crush") return { key: `mind:${x.id}`, who, urge: x.i, prompt: `${who} keeps coming to your mind when you're busy with something else.` };
    return { key: `miss:${x.id}`, who, urge: x.i, prompt: `You miss ${who}. ${KINDS.longing.body}: ${x.r.reason}.` };
  }).filter((p) => p.who);
}

export interface FeltNow { feeling: string; label: string; about: string; strength: number; since: number }
export const feelingsOf = (agentId: string, now = Date.now()): FeltNow[] => strong(getDb(agentId), now).map(({ r, i, kind }) => ({ feeling: kind, label: r.label, about: r.reason, strength: Math.round(i * 100) / 100, since: r.created_at }));
/** Lines for `brain_inner status`. */
export function formatFeelings(agentId: string, cfg: Cfg, now = Date.now()): string[] {
  if (!feelingsOn(cfg, agentId)) return [];
  const f = feelingsOf(agentId, now).slice(0, 8);
  return f.length ? ["What you feel:", ...f.map((x) => `  ${x.label}, for ${durationWords(now - x.since)}: ${x.about}`)] : [];
}
