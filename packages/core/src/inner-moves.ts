/**
 * Inner life, moves an agent makes up (schema v36).
 *
 * Nobody can list in advance everything a body will want to do. So an agent describes a move in
 * small steps ("both arms up for a second, head back"), gives it a name, and has it from then on:
 * the name alone is enough the next time. The body belongs to the host (a game, a robot, a
 * drawing), which says what parts there are and how far they go; this checks a move against that
 * and keeps it.
 *
 *   - Only body parts, ways to hold them and seconds. Anything else in a move is refused, so a
 *     move can never reach further than the body.
 *   - A body can be a set of drawings instead of joints. A pose nobody has drawn yet is shown as
 *     the nearest one and kept as it was meant, so the move changes over by itself once it is drawn.
 *   - The host tries it before it is kept (see the world in xanima-openclaw).
 *   - Used and last used are counted: what an agent keeps doing is theirs.
 */
import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";

/** One part: the ways to hold it that have a name, and how far it turns, in degrees. */
export interface BodyPart {
  poses?: string[]; turns?: Record<string, [number, number]>;
  /** The poses are drawings, the plainest first: one that isn't among them is shown as the nearest. */
  drawn?: boolean;
  /** Any words will do as well: the host makes something of them, and says so when it can't. They are kept exactly as written. */
  free?: boolean;
  /** Other words for a drawing: "arms up" -> ["cheer", "hooray"]. */
  also?: Record<string, string[]>;
}
/** "left arm" -> what it can do. */
export type Body = Record<string, BodyPart>;
export interface MoveStep { hold: Record<string, string | Record<string, number>>; seconds: number; /** What was asked for where `hold` is only the nearest drawing. */ meant?: Record<string, string> }
export interface Move { name: string; like: string; steps: MoveStep[]; madeAt: number; uses: number; lastAt: number | null }
export interface MoveInput { name?: unknown; /** What it is meant to look like, in the agent's own words. */ like?: unknown; steps?: unknown }
export type MoveCheck = { ok: true; name: string; like: string; steps: MoveStep[] } | { ok: false; error: string };

export const MAX_MOVES = 200;
const MAX_STEPS = 12, MAX_SECONDS = 20, SHORTEST = 0.1, LONGEST = 10, MAX_FREE = 200;

const oneLine = (s: unknown, max: number) => (typeof s === "string" ? s : "").replace(/[\s\u0000-\u001f]+/g, " ").trim().slice(0, max);
export const moveKey = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const refuse = (error: string): MoveCheck => ({ ok: false, error });
/** "arms" is every part whose name ends in "arm". */
const partsFor = (body: Body, word: string): string[] => {
  const w = moveKey(word), names = Object.keys(body);
  const one = names.filter((n) => moveKey(n) === w);
  return one.length || !w.endsWith("s") ? one : names.filter((n) => moveKey(n).split(" ").at(-1) === w.replace(/^both /, "").slice(0, -1));
};
const says = (body: Body) => Object.entries(body).map(([n, p]) => `${n} (${p.drawn ? "drawn: " : ""}${[...(p.poses ?? []), ...Object.entries(p.turns ?? {}).map(([a, [lo, hi]]) => `${a} ${lo} to ${hi}`), ...(p.free ? ["or anything, in your own words"] : [])].join(", ")})`).join("; ");
export const describeBody = says;

const words = (s: string) => moveKey(s).split(" ").filter((w) => w.length > 2);
const alike = (a: string, b: string) => a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a)));
/** The drawing for that word, or the nearest: the one they named for it (`or`), then the one that shares most words, then the plainest. */
function drawing(can: BodyPart, word: string, or?: string): { pose: string; is: boolean } | null {
  const all = can.poses ?? [], named = (w: string) => all.find((p) => [p, ...(can.also?.[p] ?? [])].some((x) => moveKey(x) === moveKey(w)));
  const it = named(word);
  if (it) return { pose: it, is: true };
  const second = or ? named(or) : undefined;
  if (second) return { pose: second, is: false };
  let best = all[0], most = 0;
  for (const p of all) {
    const has = [p, ...(can.also?.[p] ?? [])].flatMap(words), n = words(word).filter((w) => has.some((h) => alike(w, h))).length;
    if (n > most) { best = p; most = n; }
  }
  return best === undefined ? null : { pose: best, is: false };
}
/** A kept move on the body as it is now: what has been drawn since is used, what is gone is shown as the nearest. */
export function fitMove(steps: MoveStep[], body: Body): MoveStep[] {
  return steps.map((s) => {
    const hold = { ...s.hold }, meant: Record<string, string> = {};
    for (const [part, how] of Object.entries(hold)) {
      const can = Object.hasOwn(body, part) ? body[part] : undefined;
      if (!can?.drawn || typeof how !== "string") continue;
      const want = s.meant?.[part] ?? how, d = drawing(can, want, how);
      if (d) { hold[part] = d.pose; if (!d.is) meant[part] = want; }
    }
    return { hold, seconds: s.seconds, ...(Object.keys(meant).length ? { meant } : {}) };
  });
}
/** What a move asks for that isn't drawn, and what stands in for it. */
export const notDrawn = (steps: MoveStep[]): Array<{ meant: string; shown: string }> =>
  [...new Map(steps.flatMap((s) => Object.entries(s.meant ?? {}).map(([part, m]) => [moveKey(m), { meant: m, shown: String(s.hold[part]) }] as const))).values()];

/** Can this body do that? The error says what would work, so the next try can be right. */
export function checkMove(input: MoveInput | null | undefined, body: Body): MoveCheck {
  const name = oneLine(input?.name, 40), like = oneLine(input?.like, 200);
  if (moveKey(name).length < 2) return refuse("a move needs a name");
  if (!Array.isArray(input?.steps) || !input.steps.length || input.steps.length > MAX_STEPS) return refuse(`a move needs 1 to ${MAX_STEPS} steps`);
  const steps: MoveStep[] = [];
  for (const [i, raw] of (input.steps as unknown[]).entries()) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return refuse(`step ${i + 1} has to say which parts go where`);
    const hold: MoveStep["hold"] = Object.create(null) as MoveStep["hold"];
    const meant: Record<string, string> = {}, second = Object.entries(raw as Record<string, unknown>).find(([k, v]) => moveKey(k) === "or" && typeof v === "string")?.[1] as string | undefined;
    let seconds = 1;
    for (const [word, how] of Object.entries(raw as Record<string, unknown>)) {
      if (moveKey(word) === "for") {
        if (typeof how !== "number" || !(how >= SHORTEST && how <= LONGEST)) return refuse(`step ${i + 1}: "for" is ${SHORTEST} to ${LONGEST} seconds`);
        seconds = how;
        continue;
      }
      if (moveKey(word) === "or" && Object.values(body).some((p) => p.drawn)) continue;
      const parts = partsFor(body, word);
      if (!parts.length) return refuse(`this body has no "${oneLine(word, 30)}". It has: ${says(body)}`);
      for (const p of parts) {
        const can = body[p]!;
        if (can.drawn) {
          const want = oneLine(how, 40), d = moveKey(want) ? drawing(can, want, second) : null;
          if (!d) return refuse(`step ${i + 1}: say which ${p}. There are: ${says({ [p]: can })}`);
          hold[p] = d.pose;
          if (!d.is) meant[p] = want;
        } else if (typeof how === "string") {
          const pose = (can.poses ?? []).find((x) => moveKey(x) === moveKey(how));
          if (!pose && can.free && how.trim() && how.length <= MAX_FREE && !/[\u0000-\u001f]/.test(how)) { hold[p] = how; continue; }
          if (!pose) return refuse(`${p} can't go "${oneLine(how, 30)}". It can: ${says({ [p]: can })}`);
          hold[p] = pose;
        } else if (how && typeof how === "object" && !Array.isArray(how) && Object.keys(how).length) {
          const turns: Record<string, number> = {};
          for (const [axis, deg] of Object.entries(how as Record<string, unknown>)) {
            const range = Object.hasOwn(can.turns ?? {}, axis) ? can.turns![axis] : undefined;
            if (!range || typeof deg !== "number" || !(deg >= range[0] && deg <= range[1])) return refuse(`${p} can't turn that way. It can: ${says({ [p]: can })}`);
            turns[axis] = deg;
          }
          hold[p] = turns;
        } else return refuse(`step ${i + 1}: say how ${p} is held`);
      }
    }
    steps.push({ hold: { ...hold }, seconds, ...(Object.keys(meant).length ? { meant } : {}) });
  }
  if (steps.every((s) => !Object.keys(s.hold).length)) return refuse("nothing moves in that move");
  if (steps.reduce((n, s) => n + s.seconds, 0) > MAX_SECONDS) return refuse(`a move is at most ${MAX_SECONDS} seconds`);
  return { ok: true, name, like, steps };
}

interface Row { key: string; name: string; like_words: string; steps: string; made_at: number; uses: number; last_at: number | null }
const move = (r: Row): Move => ({ name: r.name, like: r.like_words, steps: JSON.parse(r.steps) as MoveStep[], madeAt: r.made_at, uses: r.uses, lastAt: r.last_at });
/** Most used first. */
export const movesDb = (db: Database.Database): Move[] => (db.prepare("SELECT * FROM inner_moves ORDER BY uses DESC, COALESCE(last_at, made_at) DESC").all() as Row[]).map(move);
/** Keep a move that was checked and tried. The same name again changes that move. */
export function keepMoveDb(db: Database.Database, m: { name: string; like: string; steps: MoveStep[] }, now: number): { ok: boolean; error?: string } {
  const key = moveKey(m.name);
  if (key.length < 2 || !m.steps.length) return { ok: false, error: "a move needs a name and steps" };
  return db.transaction(() => {
    const known = db.prepare("SELECT 1 FROM inner_moves WHERE key = ?").get(key);
    if (!known && (db.prepare("SELECT COUNT(*) AS n FROM inner_moves").get() as { n: number }).n >= MAX_MOVES) return { ok: false, error: `${MAX_MOVES} moves are kept already; change one you have` };
    db.prepare("INSERT INTO inner_moves (id, key, name, like_words, steps, made_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET name = excluded.name, like_words = excluded.like_words, steps = excluded.steps").run(randomUUID(), key, m.name, m.like, JSON.stringify(m.steps), now);
    return { ok: true };
  }).immediate();
}
/** They don't want it any more. False when there was none by that name. */
export const dropMoveDb = (db: Database.Database, name: string): boolean => db.prepare("DELETE FROM inner_moves WHERE key = ?").run(moveKey(name)).changes > 0;
export const usedMoveDb = (db: Database.Database, name: string, now: number): boolean => db.prepare("UPDATE inner_moves SET uses = uses + 1, last_at = ? WHERE key = ?").run(now, moveKey(name)).changes > 0;
