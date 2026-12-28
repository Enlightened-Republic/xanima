/**
 * Inner life, what doing something does to the one who does it.
 *
 * Flying a kite is fun while it lasts, also when nobody writes that down. Before this, what an agent
 * did in a world changed nothing in it: it painted, went out, sat with a friend, and stayed bored and
 * sad until it filed the afternoon with `brain_inner`. Now each act that worked is felt at once.
 *
 *   - An act closes a part of what is missing, so the first one after a dull day does the most, and
 *     nobody gets happier without end.
 *   - A place never seen, or something never tried, inspires. What has become a habit does so no more,
 *     and is a little less fun each time, until it has been left alone for a while.
 *   - It is small on purpose. How it really was is theirs to say, and that is what tastes grow from
 *     (inner-tastes.ts). An act that didn't work, or that changed nothing, gives nothing.
 *   - Hearing somebody say something to your face is company. Each thing said closes a part of being
 *     alone, so an hour of tea does more than a hello.
 */
import type Database from "better-sqlite3";
import { addMoodlet, adjustNeedDb, type Need, type TraitMods } from "./inner-life.js";

type Shares = Partial<Record<Need, number>>;
interface Kind { does: RegExp; needs: Shares; mood?: { key: string; label: string; hours: number } }
const word = (s: string) => new RegExp(`(?:^|[^\\p{L}])(?:${s})(?![\\p{L}])`, "iu");
/** The first that fits. Everything else is still something they chose to do. */
const KINDS: Kind[] = [
  { does: word("paint|draw|sketch|carve|write|compose|build|make up|knit|sew|bake|cook|craft|sculpt|plant|repair|fix|design|decorate|knead"), needs: { competence: 0.3, inspiration: 0.35, fun: 0.25 }, mood: { key: "proud", label: "Proud", hours: 8 } },
  { does: word("play|fly|dance|sing|skip|swim|slide|swing|splash|climb|race|juggle|spin|jump|kite|guitar|piano|drum|game|cards|chess|joke|tickle|pet|cuddle|feed"), needs: { fun: 0.4, inspiration: 0.12 }, mood: { key: "playful", label: "Playful", hours: 5 } },
  { does: word("give|share|help|hug|treat|invite"), needs: { relatedness: 0.15, competence: 0.1, fun: 0.05 }, mood: { key: "connected", label: "Connected", hours: 5 } },
  { does: word("sit|lie|rest|nap|relax|watch|listen|look|read|tea|coffee|cocoa|bath|eat|drink"), needs: { rest: 0.1, fun: 0.12, inspiration: 0.08 } },
];
const GOES = /^\s*(?:go|walk|run|head|stroll|wander|climb|ride|cycle|fly|swim|hike|travel)\s+(?:over |up |down |back |out |off )?(?:to|into|toward|towards)\s/i;
/** Of what is missing in inspiration: for a place they have never been to, for one they know, and for anything else they never did. */
const NEW_PLACE = 0.35, OUT = 0.15, NEW_THING = 0.15;
/** Whatever it was: they chose it, and it worked. */
const ANY: Shares = { autonomy: 0.1, competence: 0.06 };
/** One thing said to them, face to face. */
const SAID: Shares = { social: 0.2, relatedness: 0.12, fun: 0.08, inspiration: 0.08 };
/** Nobody gets bored asleep. A night gives back about what those hours took. */
const NIGHT: Shares = { fun: 0.5, inspiration: 0.5, autonomy: 0.3, competence: 0.3, social: 0.35, relatedness: 0.25 };

function closes(db: Database.Database, shares: Shares, now: number): void {
  for (const [need, share] of Object.entries(shares) as Array<[Need, number]>) {
    const r = db.prepare("SELECT level FROM inner_needs WHERE need = ?").get(need) as { level: number } | undefined;
    if (r && share > 0) adjustNeedDb(db, need, share * (1 - r.level), now);
  }
}
/** @internal They did this just now. `usual`: how much of a habit it was before, 0 to 1. `times`: how often they had done it. */
export function livedThroughDb(db: Database.Database, i: { what: string; times: number; usual: number }, mods: TraitMods, now: number): void {
  const goes = GOES.test(i.what) && !/\b(?:home|my|own)\b/i.test(i.what), kind = goes ? undefined : KINDS.find((k) => k.does.test(i.what)), fresh = 1 - 0.5 * Math.min(1, Math.max(0, i.usual)), needs: Shares = { ...ANY, ...(goes ? { inspiration: OUT * fresh } : {}) };
  for (const [n, share] of Object.entries(kind?.needs ?? {}) as Array<[Need, number]>) needs[n] = Math.max(needs[n] ?? 0, share * fresh);
  if (!i.times) needs.inspiration = (needs.inspiration ?? 0) + (goes ? NEW_PLACE : NEW_THING);
  closes(db, needs, now);
  const mood = goes && !i.times ? { key: "inspired", label: "Inspired", hours: 8 } : kind?.mood;
  if (mood) addMoodlet(db, { ...mood, reason: i.what, valence: 1, intensity: 0.35 * fresh, source: "lived" }, mods, now);
}
/** @internal */
export function companyDb(db: Database.Database, who: string, mods: TraitMods, now: number): void {
  closes(db, SAID, now);
  addMoodlet(db, { key: "connected", label: "Connected", reason: `time with ${who}`, valence: 1, intensity: 0.12, hours: 6, source: "lived" }, mods, now);
}
/** @internal */
export const sleptDb = (db: Database.Database, now: number): void => closes(db, NIGHT, now);
