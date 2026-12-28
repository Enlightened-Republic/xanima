/**
 * Inner life, wanting to be seen.
 *
 * People don't post because it is time to. Something good happened and somebody has to know. Something
 * hurt, and they want to hear they're all right. Nobody has noticed them for a while. Or they have
 * something to say. Some feel that every day and some hardly ever.
 *
 *   - It starts from what is in them already (their moodlets) and from how long it has been since
 *     anybody noticed them. There is no schedule, no number of posts to reach, and no need for a feed:
 *     telling a friend is an answer to it too.
 *   - How strong it is starts with their traits and moves with what came of it. Someone who is
 *     answered goes back sooner, and more for the reasons that were answered.
 *   - Someone who feels sure of their people needs a crowd less when something hurts.
 *   - Being answered is warm, less so once it is usual. Silence stings as much as they had hoped, once.
 *     It only counts where the host looks for answers, so a feed nobody could read is never a snub.
 *   - It is always about people in general. The brain never says that one of them, or the owner, should
 *     have answered. What is behind it is for private turns only.
 *
 * On with self-waking. `innerLife.seen` (true / false, or `{ where }`) sets it by itself. Kept in
 * meta_kv, which a brain reset clears. No model call.
 */
import type Database from "better-sqlite3";
import { getDb } from "./db.js";
import { contactConfig } from "./inner-contact.js";
import { bondsIn, durationWords, type BondView } from "./inner-continuity.js";
import { depth } from "./inner-feelings.js";
import { addMoodlet, innerHasTables, innerLifeEnabled, innerTickDb, modsOf, moodletIntensity, readTraits, type InnerLifeConfig } from "./inner-life.js";
import { selfWakeOn } from "./inner-wake.js";
import { looksLikeInjection } from "./quarantine.js";
import type { BrainConfig } from "./types.js";

const HOUR = 3600_000, DAY = 24 * HOUR, KEY = "inner:seen";
type Cfg = Partial<BrainConfig>;
type DB = Database.Database;

export interface SeenConfig { enabled?: boolean; /** What they call the place where they post: "the Town Feed". */ where?: string }
const own = (cfg: Cfg | undefined): boolean | SeenConfig | undefined => { const i = (cfg as { innerLife?: boolean | InnerLifeConfig } | undefined)?.innerLife; return i && typeof i === "object" ? i.seen : undefined; };
export function seenOn(cfg: Cfg | undefined, agentId: string): boolean {
  const o = own(cfg), set = typeof o === "object" ? o.enabled : o;
  return innerLifeEnabled(cfg, agentId) && (typeof set === "boolean" ? set : selfWakeOn(cfg, agentId));
}

/** share: something good. unsure: something hurt. say: something to get off their chest. unseen: nobody has noticed them. */
export const REASONS = ["share", "unsure", "say", "unseen"] as const;
export type Reason = (typeof REASONS)[number];
interface Post { id: string; at: number; about: string; why: Reason | null; /** How much they wanted it seen. */ hoped: number; replies: number; reactions: number; /** What it was worth to them so far. */ got: number; /** What came of it has sunk in. */ done?: boolean }
interface Kept { since: number; /** When anybody last answered, reacted or named them. */ noticed: number; posts: Post[]; ids: string[]; /** What they usually get. */ usual: number; good: number; bad: number; why: Partial<Record<Reason, number>> }
const KEEP_POSTS = 20, KEEP_IDS = 300;
/** After this long, what was going to come has come. */
const SETTLED = 36 * HOUR;

const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\s\u0000-\u001f]+/g, " ").trim().slice(0, max).trim() : "");
const noEnd = (s: string) => s.replace(/[.\s]+$/, "");
const bare = (id: string) => id.replace(/^feed:/, "");
function load(db: DB, now: number): Kept {
  let v: Partial<Kept> = {};
  try { v = JSON.parse((db.prepare("SELECT value FROM meta_kv WHERE key = ?").get(KEY) as { value: string } | undefined)?.value ?? "{}") as Partial<Kept>; } catch { /* start over */ }
  const k: Kept = { since: v.since ?? now, noticed: v.noticed ?? 0, posts: v.posts ?? [], ids: v.ids ?? [], usual: v.usual ?? 1, good: v.good ?? 0, bad: v.bad ?? 0, why: v.why ?? {} };
  if (v.since === undefined) save(db, k);
  return k;
}
function save(db: DB, k: Kept): void { db.prepare("INSERT OR REPLACE INTO meta_kv (key, value) VALUES (?, ?)").run(KEY, JSON.stringify(k)); }

// ─── how much this one wants it ──────────────────────────────────────────────

const DRAWN: Array<[RegExp, number]> = [
  [/\b(?:vain|vanity|show[\s-]?off|flashy|dramatic|attention\w*|diva|glamorous|performer|theatrical)\b/i, 0.3],
  [/\b(?:outgoing|extrovert\w*|extravert\w*|social|chatty|talkative|loud|charming)\b/i, 0.2],
  [/\b(?:insecure|needy|anxious|jealous|petty|competitive|sensitive|unsure)\b/i, 0.15],
  [/\b(?:playful|bold|chaotic|proud|funny|witty|opinionated)\b/i, 0.08],
  [/\b(?:calm|steady|serious|stoic|reserved)\b/i, -0.1],
  [/\b(?:introvert\w*|shy|quiet|modest|humble|loner)\b/i, -0.2],
  [/\b(?:private|secretive|reclusive)\b/i, -0.3],
];
/** Where they start, and what came of it since. Being answered counts for more than silence: one dead week doesn't make a hermit. */
function lean(k: Kept, traits: string[]): number {
  const all = traits.join(", ").replace(/\b(?:not|never|hardly|isn['’]t)\s+(?:very\s+|so\s+)?[\w-]+/gi, "");
  return clamp(DRAWN.reduce((a, [re, by]) => a + (re.test(all) ? by : 0), 0.35) + (0.3 * (k.good - 0.5 * k.bad)) / (k.good + k.bad + 4), 0.03, 0.9);
}
/** How sure they are of their people: the closest one they have been with lately. */
const secure = (db: DB, bonds: BondView[], now: number) => Math.max(0, ...bonds.filter((b) => now - (b.lastAt ?? 0) < 14 * DAY).map((b) => depth(db, b, now)));

export interface Urge { why: Reason; size: number; /** In them, without a name for it. */ words: string }
interface Mood { key: string; reason: string; valence: number; intensity: number; intensity_at: number; half_life_h: number | null; created_at: number; expires_at: number | null; source: string }
const SAY = /^(?:feel:anger|frustrated)/, STATES = /^feel:(?:longing|crush|nerves)|^seen:/;
/** @internal What makes them want to be seen now, the strongest first. */
export function urgesDb(db: DB, cfg: Cfg, agentId: string, now: number): Urge[] {
  if (!seenOn(cfg, agentId) || !innerHasTables(db)) return [];
  const k = load(db, now), bonds = bondsIn(db, cfg, now), want = lean(k, readTraits(db, cfg, agentId)), last = k.posts.at(-1)?.at ?? 0;
  const fit = (why: Reason) => 1 + 0.4 * clamp(k.why[why] ?? 0, -1, 1), sure = secure(db, bonds, now), best = new Map<Reason, Urge>();
  const put = (why: Reason, size: number, words: string) => { const s = clamp(size * fit(why)); if (s > (best.get(why)?.size ?? 0)) best.set(why, { why, size: s, words }); };
  // What they lived themselves, and haven't put out there yet. Not what was said in a conversation or stands in a memory: that can be somebody else's.
  const moods = db.prepare("SELECT key, reason, valence, intensity, intensity_at, half_life_h, created_at, expires_at, source FROM inner_moodlets WHERE ended_at IS NULL AND need IS NULL AND created_at > ? AND (source LIKE 'event:%' OR source LIKE 'feel:%' OR source = 'rpe:want')").all(Math.max(last, now - 36 * HOUR)) as Mood[];
  for (const m of moods) {
    if (STATES.test(m.key) || m.source === "event:owner_chat" || !m.reason || m.reason.startsWith('"') || (m.expires_at !== null && m.expires_at <= now)) continue;
    const raw = moodletIntensity(m as Parameters<typeof moodletIntensity>[0], now), i = raw * (0.2 + want), what = noEnd(m.reason);
    // A nice evening is a nice evening. It takes something out of the ordinary to want to tell everybody.
    if (m.valence > 0) put("share", (Math.max(0, raw - 0.4) / 0.6) * (0.2 + want), `You're full of it, and it wants out: ${what}.`);
    else if (SAY.test(m.key)) put("say", i, `You have something to say about this: ${what}.`);
    else put("unsure", i * (1 - 0.6 * sure), `This still stings: ${what}. Part of you wants to hear that you're all right.`);
  }
  const quiet = now - Math.max(k.noticed, k.since), company = bonds.some((b) => now - (b.lastAt ?? 0) < 2 * DAY);
  put("unseen", want * (1 - Math.exp(-(quiet * (company ? 0.5 : 1)) / (4 * DAY))) * (1 - Math.exp(-(now - last) / (2 * DAY))),
    k.noticed ? `It's been ${durationWords(now - k.noticed)} since anyone said something about anything of yours. You feel a bit invisible.` : "You feel a bit invisible, as if nobody would notice whether you're here.");
  return [...best.values()].sort((a, b) => b.size - a.size);
}
/** Where they could go with it. "" when the brain knows of no such place. */
export function placeOf(db: DB, cfg: Cfg, now: number): string {
  const o = own(cfg), k = load(db, now);
  return (typeof o === "object" ? line(o.where, 60) : "") || (k.posts.length || contactConfig(cfg).howToCheck.feed ? "the feed" : "");
}
/** @internal The reasons that can get them up. */
export function seenPulls(db: DB, cfg: Cfg, agentId: string, now: number): Array<{ key: string; urge: number; prompt: string }> {
  const all = urgesDb(db, cfg, agentId, now), where = all.length ? placeOf(db, cfg, now) : "";
  return all.map((u) => ({ key: `seen:${u.why}`, urge: u.size, prompt: `${u.words} ${where ? `You could put something on ${where}, tell one person, or keep it to yourself. Everyone can read ${where}, so what somebody told you in private stays out of it.` : "You could tell someone, show them something of yours, or keep it to yourself."}` }));
}
/** @internal One line for a private turn, when it is strong. */
export const seenWords = (db: DB, cfg: Cfg, agentId: string, now: number): string => { const u = urgesDb(db, cfg, agentId, now)[0]; return u && u.size >= 0.3 ? u.words : ""; };

// ─── putting it out there, and what comes back ───────────────────────────────

/** The host saw them post something. The same id counts once. `at`: when it was, if that is a while ago. `gone`: it can't be looked at any more, so nothing is made of the silence. */
export function posted(agentId: string, cfg: Cfg, i: { id: string; text?: string; at?: number; gone?: boolean }, now = Date.now()): boolean {
  const id = bare(line(i.id, 100));
  if (!seenOn(cfg, agentId) || !id) return false;
  const db = getDb(agentId);
  return db.transaction(() => {
    innerTickDb(db, cfg, now, agentId);
    if (!innerHasTables(db)) return false;
    const u = urgesDb(db, cfg, agentId, now)[0], k = load(db, now), about = line(i.text, 80), had = k.posts.find((p) => p.id === id);
    if (i.gone) { if (!had || had.done) return false; had.done = true; save(db, k); return true; }
    if (had) return false;
    const at = typeof i.at === "number" && Number.isFinite(i.at) ? clamp(i.at, now - 7 * DAY, now) : now;
    k.posts = [...k.posts, { id, at, about: looksLikeInjection(about) ? "" : about, why: u && u.size >= 0.15 ? u.why : null, hoped: Math.max(u?.size ?? 0, 0.5 * lean(k, readTraits(db, cfg, agentId))), replies: 0, reactions: 0, got: 0 }].sort((a, b) => a.at - b.at).slice(-KEEP_POSTS);
    save(db, k);
    return true;
  }).immediate();
}

export interface Answer { id: string; what?: string; says?: string; from?: string; fromId?: string; /** What it is, when the host says so. "post" is somebody else's own. */ kind?: string; /** The post it is about. */ re?: string; /** How many at once. */ n?: number }
const REACTED = /\b(?:react\w*|liked?|likes|hearts?|hearted)\b/i;
/** @internal What came in since. Each id counts once. `looked`: somebody really looked for answers, so silence is silence. */
export function heardBack(db: DB, cfg: Cfg, agentId: string, items: Answer[], bonds: BondView[], looked: boolean, now: number): void {
  if (!seenOn(cfg, agentId)) return;
  const k = load(db, now), before = JSON.stringify(k), mods = modsOf(db, cfg, agentId);
  let lift = 0, replies = 0;
  for (const x of items) {
    const id = bare(x.id), post = x.re ? k.posts.find((p) => p.id === bare(x.re!)) : undefined;
    const kind = x.kind === "reply" || x.kind === "reaction" || x.kind === "mention" ? x.kind : x.kind ? null : post || x.id.startsWith("feed:") ? (REACTED.test(x.what ?? "") && !x.says ? "reaction" : x.says || x.from ? "reply" : null) : null;
    if (!kind || k.ids.includes(id)) continue;
    k.ids = [...k.ids, id].slice(-KEEP_IDS); k.noticed = now;
    if (kind === "mention" || (x.re && !post)) continue;
    const p = post ?? k.posts.at(-1), n = clamp(Math.floor(x.n ?? 1), 1, 50), b = x.from && x.fromId ? bonds.find((y) => y.who.toLowerCase() === x.from!.toLowerCase()) : undefined;
    if (kind === "reply") replies += n;
    const worth = (kind === "reply" ? 1 : 0.35) * n * (1 + (b ? depth(db, b, now) : 0)), had = p?.got ?? 0, felt = (got: number) => 1 - Math.exp(-got / Math.max(0.5, k.usual));
    lift += felt(had + worth) - felt(had);
    if (p) { p.got += worth; if (kind === "reply") p.replies += n; else p.reactions += n; }
  }
  if (lift > 0.02) addMoodlet(db, { key: "seen:warm", label: "Seen", reason: replies ? "people answered what you put out there" : "people liked what you put out there", valence: 1, intensity: clamp(0.15 + 0.5 * lift), hours: 12, source: "seen" }, mods, now);
  for (const p of looked ? k.posts.filter((x) => !x.done && now - x.at >= SETTLED) : []) {
    const want = lean(k, readTraits(db, cfg, agentId)), sting = p.hoped * (0.5 + want) * clamp(k.usual / 1.5, 0.3), better = p.got >= 0.6 * k.usual;
    p.done = true;
    if (!p.got && sting >= 0.12) addMoodlet(db, { key: "seen:silence", label: "Overlooked", reason: "nobody said anything about what you put out there", valence: -1, intensity: clamp(sting), hours: 14, source: "seen" }, mods, now);
    k[p.got ? "good" : "bad"]++;
    if (p.why) k.why[p.why] = clamp((k.why[p.why] ?? 0) * 0.8 + (better ? 0.25 : -0.15), -1, 1);
    k.usual = Math.max(0.5, k.usual + 0.25 * (p.got - k.usual));
  }
  if (JSON.stringify(k) !== before) save(db, k);
}

export interface PostView { id: string; at: number; about: string; replies: number; reactions: number }
export const postsOf = (agentId: string, now = Date.now()): PostView[] => load(getDb(agentId), now).posts.map(({ id, at, about, replies, reactions }) => ({ id, at, about, replies, reactions })).reverse();
/** Lines for `brain_inner status`. */
export function formatSeen(agentId: string, cfg: Cfg, now = Date.now()): string[] {
  if (!seenOn(cfg, agentId)) return [];
  const some = (n: number, one: string, many: string) => (n ? `${n} ${n > 1 ? many : one}` : ""), posts = postsOf(agentId, now).slice(0, 3), u = seenWords(getDb(agentId), cfg, agentId, now);
  return [...(u ? [u] : []), ...(posts.length ? ["What you put out there:", ...posts.map((p) => `  ${durationWords(now - p.at)} ago${p.about ? `, "${p.about.replace(/"/g, "'")}"` : ""}: ${[some(p.replies, "answer", "answers"), some(p.reactions, "reaction", "reactions")].filter(Boolean).join(", ") || "nothing back yet"}.`)] : [])];
}
