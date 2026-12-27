/**
 * Inner life, sight (schema v38): what the eyes do before anyone has to think.
 *
 * A host that can draw what an agent has in front of it hands every picture to `see`, about once a
 * second. Most of them end here, for free: a street walked every day does not ask for attention.
 * What is new, what has changed and what moves does, and only then is anything looked at properly.
 *
 *   - `see` works on a tiny grey version of the picture (32 x 24), like the edge of the eye. It
 *     knows nothing about what is in it, only how far it is from what they are used to there.
 *   - Getting used to things: each time a view comes back it counts for less, and it grows new
 *     again with time away (days for something seen once, months for something seen often).
 *   - Turning the head or walking changes the whole picture. That is not news by itself; a new
 *     view is. Standing still, a small change is.
 *   - Too close to a wall to see anything is said as such, so the body can step back.
 *   - `keepSight` stores what was seen: the host's picture, a few words, and what the agent felt.
 *     `inFront` gives a turn what is before their eyes now, `sightsOf` what they remember seeing.
 *
 * The picture itself stays with the host. Nothing here names a place or a thing nobody has seen.
 */
import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { durationWords } from "./inner-continuity.js";

export const SIGHT_W = 32, SIGHT_H = 24;
const CELLS = SIGHT_W * SIGHT_H, MIN = 60_000, DAY = 24 * 60 * MIN;
/** How many views are known by heart. The least used go first; ones they had a feeling about stay. */
export const MAX_VIEWS = 2000;
/** Below this spread of light and dark there is nothing to make out. */
const FLAT = 5;
/** Two views nearer than this are the same view. */
const SAME = 0.16;
/** The same stirring in the same view is looked at again after this long, then twice that, and so on. */
const STIR = 10_000, STIR_MAX = 15 * MIN;
/** From here on something is worth a look. */
const WORTH_A_LOOK = 0.35;

export interface View {
  /** The picture, 32 x 24, light 0 to 255, row by row. */
  grey: ArrayLike<number>;
  /** Where it was seen from, in the world's words or as a number. Never a place they haven't been to. */
  place?: string;
  /** They walked or turned since the last picture. */
  moving?: boolean;
  /** The host knows that something is right in front of their eyes. */
  blocked?: boolean;
}
export interface SeeOptions { /** The least time between two looks, in seconds. What was passed in a hurry stays new. Default 5. */ lookEvery?: number }
export type SightWhy = "new" | "changed" | "familiar" | "blocked";
export interface Glimpse {
  /** Is it worth looking at properly? */
  look: boolean; why: SightWhy;
  /** 0 = known by heart, 1 = nothing like it before. */
  novelty: number;
  /** How much of the picture is different from the one before, 0 to 1. */
  change: number;
  /** Where in the picture the change is, 0 to 1 from the left and the top. Eyes can go there. */
  at?: { x: number; y: number };
  /** The view this belongs to. Hand it to `keepSight`. */
  view: string | null;
}
/** A thing in a picture, and where: x and y from 0 to 1, from the top left. */
export interface SeenThing { what: string; x: number; y: number }
/** Where to turn the eyes for something they have in mind. `picture`, `x` and `y` point at it in what they saw. */
export interface Found { what: string; x: number; y: number; picture: string | null; place: string; at: number }
export interface SightInput { /** What was where in the picture, so that they can turn to it by name later. */ things?: SeenThing[]; view?: string | null; /** What is there, in a few words. */ what: string; /** What it was like for them, in their own words. */ felt?: string; /** Where the host keeps the picture. */ picture?: string; place?: string }
export interface Sight { id: string; what: string; felt: string; picture: string | null; place: string; at: number; things: SeenThing[] }

interface ViewRow { id: string; place: string; sig: Buffer; seen: number; first_at: number; last_at: number }
const oneLine = (s: unknown, max: number) => { const t = (typeof s === "string" ? s : "").replace(/[\s\u0000-\u001f]+/g, " ").trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };

/** Light and dark evened out, so noon and dusk of one street are nearer to each other than two streets. */
function signature(grey: ArrayLike<number>): { sig: Buffer; spread: number } {
  let sum = 0, sq = 0;
  for (let i = 0; i < CELLS; i++) { const v = grey[i]!; sum += v; sq += v * v; }
  const mean = sum / CELLS, spread = Math.sqrt(Math.max(0, sq / CELLS - mean * mean)), sig = Buffer.alloc(CELLS);
  for (let i = 0; i < CELLS; i++) sig[i] = Math.max(0, Math.min(255, Math.round(128 + ((grey[i]! - mean) / Math.max(spread, FLAT)) * 48)));
  return { sig, spread };
}
/** 0 = the same view, 1 = nothing in common. A step to the side or a small turn is forgiven. */
function apart(a: Uint8Array, b: Uint8Array): number {
  let best = Infinity;
  for (const dy of [0, -1, 1]) for (const dx of [0, -1, 1, -2, 2, -4, 4]) {
    let d = 0, n = 0;
    for (let y = Math.max(0, dy); y < SIGHT_H + Math.min(0, dy); y++) for (let x = Math.max(0, dx); x < SIGHT_W + Math.min(0, dx); x++) { d += Math.abs(a[y * SIGHT_W + x]! - b[(y - dy) * SIGHT_W + (x - dx)]!); n++; }
    if (d / n < best) best = d / n;
  }
  return Math.min(1, best / 54); // two unrelated pictures are about 54 apart: 48 * 2 / sqrt(pi)
}
/** How much of a view they still have: all of it at first, less with time, slower the more often they saw it. */
const kept = (seen: number, away: number) => Math.exp(-away / (DAY * 3 * Math.min(60, seen)));
/** How used to it they are. The second look at a thing is still a look; the tenth hardly. */
const used = (seen: number) => 1 - 1 / (1 + seen / 3);

/** What moved between two pictures from the same spot. */
function moved(a: ArrayLike<number>, b: ArrayLike<number>): { change: number; at?: { x: number; y: number } } {
  let n = 0, sx = 0, sy = 0;
  for (let i = 0; i < CELLS; i++) if (Math.abs(a[i]! - b[i]!) > 14) { n++; sx += i % SIGHT_W; sy += Math.floor(i / SIGHT_W); }
  return n ? { change: n / CELLS, at: { x: (sx / n + 0.5) / SIGHT_W, y: (sy / n + 0.5) / SIGHT_H } } : { change: 0 };
}

/** One picture. Remembers the view, and says whether there is anything in it to look at. */
export function seeDb(db: Database.Database, v: View, now: number, o: SeeOptions = {}): Glimpse {
  if (!v || v.grey?.length !== CELLS) throw new Error(`a view is ${SIGHT_W} x ${SIGHT_H} greys, ${CELLS} numbers`);
  const place = oneLine(v.place, 100), { sig, spread } = signature(v.grey);
  return db.transaction((): Glimpse => {
    const was = db.prepare("SELECT grey, view, at, looked_at, stirs, usual FROM inner_eyes WHERE id = 1").get() as { grey: Buffer; view: string | null; at: number; looked_at: number; stirs: number; usual: number } | undefined;
    const hurry = !!was && now - was.looked_at < Math.max(0, o.lookEvery ?? 5) * 1000;
    const recent = was && now - was.at < 10_000 ? was : undefined, m: { change: number; at?: { x: number; y: number } } = recent ? moved(v.grey, recent.grey) : { change: 0 };
    const remember = (view: string | null, looked = false, stirs = 0, usual = 0) => db.prepare("INSERT INTO inner_eyes (id, grey, view, place, at, looked_at, stirs, usual) VALUES (1, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET grey = excluded.grey, view = excluded.view, place = excluded.place, at = excluded.at, looked_at = excluded.looked_at, stirs = excluded.stirs, usual = excluded.usual").run(Buffer.from(Uint8Array.from(v.grey)), view, place, now, looked ? now : was?.looked_at ?? 0, stirs, usual);
    if (v.blocked || spread < FLAT) { remember(null); return { look: false, why: "blocked", novelty: 0, change: m.change, view: null }; }

    let best: ViewRow | undefined, near = 1;
    for (const r of db.prepare("SELECT id, place, sig, seen, first_at, last_at FROM inner_views WHERE place = ?").all(place) as ViewRow[]) { const d = apart(sig, r.sig); if (d < near) { near = d; best = r; } }
    const known = best && near < SAME ? best : undefined;
    const novelty = known ? 1 - used(known.seen) * kept(known.seen, now - known.last_at) : 1;
    // Looking at one thing for a minute is seeing it once, not sixty times.
    const still = !!known && known.seen > 0 && recent?.view === known.id;
    const fresh = !still && novelty >= WORTH_A_LOOK, stirred = !v.moving && !!recent && m.change >= 0.01;
    // A flag in the wind is worth a look, and then less and less. Someone walking into the same picture is news again.
    const same = !!recent && recent.view === known?.id, stirs = same ? recent.stirs : 0, usual = same ? recent.usual : 0;
    const something = stirred && (stirs === 0 || m.change > 2.5 * usual || now - was!.looked_at >= Math.min(STIR_MAX, STIR * 2 ** stirs));
    let view = known?.id ?? null;
    if (known) { if (!(fresh && hurry) && (!still || now - known.last_at >= MIN)) db.prepare("UPDATE inner_views SET seen = seen + 1, last_at = ? WHERE id = ?").run(now, known.id); }
    else {
      view = randomUUID();
      db.prepare("INSERT INTO inner_views (id, place, sig, seen, first_at, last_at) VALUES (?, ?, ?, ?, ?, ?)").run(view, place, sig, hurry ? 0 : 1, now, now);
      if ((db.prepare("SELECT COUNT(*) AS n FROM inner_views").get() as { n: number }).n > MAX_VIEWS)
        db.prepare("DELETE FROM inner_views WHERE id = (SELECT id FROM inner_views WHERE id != ? AND id NOT IN (SELECT view FROM inner_sights WHERE view IS NOT NULL AND felt != '') ORDER BY seen, last_at LIMIT 1)").run(view);
    }
    const look = (fresh || something) && !hurry;
    remember(view, look, look && something ? Math.min(stirs + 1, 12) : stirs, same ? 0.8 * usual + 0.2 * m.change : m.change);
    return { look, why: fresh ? "new" : something ? "changed" : "familiar", novelty, change: m.change, ...(something && m.at ? { at: m.at } : {}), view };
  }).immediate();
}

const inside = (v: unknown): v is number => typeof v === "number" && v >= 0 && v <= 1;
const thingsOf = (t: unknown): SeenThing[] => (Array.isArray(t) ? t : []).filter((x) => oneLine(x?.what, 80) && inside(x.x) && inside(x.y)).slice(0, 12).map((x) => ({ what: oneLine(x.what, 80), x: x.x, y: x.y }));
const wordsOf = (s: string | undefined) => (s ?? "").toLowerCase().replace(/['’]s\b/g, "").split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && w !== "the").slice(0, 8);
/** Keep what they saw. A few words are enough; the picture is the host's. */
export function keepSightDb(db: Database.Database, s: SightInput, now: number): { ok: boolean; id?: string; error?: string } {
  const what = oneLine(s?.what, 400);
  if (!what) return { ok: false, error: "say what they saw" };
  const id = randomUUID(), view = s.view && db.prepare("SELECT 1 FROM inner_views WHERE id = ?").get(s.view) ? s.view : null;
  db.prepare("INSERT INTO inner_sights (id, view, place, what, felt, picture, things, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, view, oneLine(s.place, 100), what, oneLine(s.felt, 400), oneLine(s.picture, 500) || null, JSON.stringify(thingsOf(s.things)), now);
  return { ok: true, id };
}
const sight = (r: Record<string, unknown>): Sight => ({ id: r["id"] as string, what: r["what"] as string, felt: r["felt"] as string, picture: r["picture"] as string | null, place: r["place"] as string, at: r["at"] as number, things: JSON.parse(r["things"] as string) as SeenThing[] });
/** What they remember seeing, newest first, or only what has one of these words in it. */
export function sightsDb(db: Database.Database, o: { about?: string; limit?: number } = {}): Sight[] {
  const limit = Math.max(1, Math.min(200, Math.floor(o.limit ?? 20))), words = wordsOf(o.about);
  const rows = words.length
    ? db.prepare(`SELECT * FROM inner_sights WHERE ${words.map(() => "instr(lower(what || ' ' || felt || ' ' || place || ' ' || things), ?) > 0").join(" OR ")} ORDER BY at DESC, rowid DESC LIMIT ?`).all(...words, limit)
    : db.prepare("SELECT * FROM inner_sights ORDER BY at DESC, rowid DESC LIMIT ?").all(limit);
  return (rows as Array<Record<string, unknown>>).map(sight);
}
/**
 * "Look at that": the last time they saw what they have in mind, and where in the picture it was. The thing with the
 * most of their words wins, the newest of those first. Null when they have never seen it: then they have to look around.
 */
export function lookForDb(db: Database.Database, about: string): Found | null {
  const words = wordsOf(about);
  let best: Found | null = null, most = 0;
  for (const s of words.length ? sightsDb(db, { about, limit: 200 }) : []) for (const t of s.things) {
    const has = new Set(wordsOf(t.what)), n = words.filter((w) => has.has(w)).length;
    if (n > most) { most = n; best = { ...t, picture: s.picture, place: s.place, at: s.at }; }
  }
  return best;
}
/** A line for the start of a turn: what is before their eyes, and the last time they were here. Empty when the eyes were closed for a while. */
export function inFrontDb(db: Database.Database, now: number): { text: string; picture: string | null } | null {
  const e = db.prepare("SELECT view, at FROM inner_eyes WHERE id = 1").get() as { view: string | null; at: number } | undefined;
  if (!e || now - e.at > 2 * MIN) return null;
  const r = e.view && db.prepare("SELECT * FROM inner_sights WHERE view = ? ORDER BY at DESC, rowid DESC LIMIT 1").get(e.view) as Record<string, unknown> | undefined;
  if (!r) return null;
  const s = sight(r), ago = now - s.at;
  return { text: ago < 2 * MIN ? `In front of you: ${s.what}` : `In front of you, as you remember it from ${durationWords(ago)} ago: ${s.what}${s.felt ? ` You felt: ${s.felt}` : ""}`, picture: s.picture };
}
