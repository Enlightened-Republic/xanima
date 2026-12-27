/**
 * Inner life, what an agent has set out to do in a world.
 *
 * "Pick up the pencil, then write my name" is decided once. The host does the steps one after
 * another, and this remembers how far it got: across turns, and across a restart of the host.
 * The agent is not asked again while it goes as it thought. It hears about it when something goes
 * differently, or at the end when it asked for that.
 *
 * One at a time, since there is one body. Kept as one row in meta_kv, which a brain reset clears.
 */
import type Database from "better-sqlite3";

export interface Intent {
  /** The id of the first act. Every step's own id comes from it (`intentStep`), so a step that is sent again is the same act. */
  id: string;
  /** The steps, in the agent's words. */
  acts: string[];
  /** Which step it is at, from 0. */
  at: number;
  because?: string;
  /** They want to hear when it is all done. */
  tell?: boolean;
  /** The world has not taken this step yet. */
  todo?: boolean;
  /** Cut off halfway through this step: it waits until they say so. */
  half?: boolean;
  /** This step takes until then (a move). */
  until?: number;
  /** It is over. `id` is the act it ended with. */
  end?: { id: string; ok: boolean; why?: string };
}
export const MAX_INTENT_STEPS = 5;
/** One step. Long enough for what they say or write in it. */
export const MAX_ACT = 1200;
const KEY = "inner:intent";

/** The id of the step it is at. */
export const intentStep = (it: Pick<Intent, "id" | "at">): string => (it.at ? `${it.id}:${it.at}` : it.id);
const quoted = (acts: readonly string[]) => acts.map((a) => `"${a}"`).join(", then ");
/** What they set out to do and how far it got, as sentences for them. */
export function describeIntent(it: Intent): string {
  const L = [`You set out to do this: ${quoted(it.acts)}.`], now = it.acts[it.at]!;
  if (it.end?.ok) return `${L[0]} That's done.`;
  if (it.at && it.acts.length > 1) L.push(`Done so far: ${quoted(it.acts.slice(0, it.at))}.`);
  if (it.end) L.push(`${it.acts.length > 1 ? `Then "${now}"` : "It"} didn't go as you thought: ${(it.end.why ?? "it didn't work").replace(/[.\s]+$/, "")}.`);
  else if (it.half) L.push(`You were cut off at "${now}".`);
  else if (it.acts.length > 1) L.push(`You're at "${now}" now, and the rest follows by itself.`);
  return L.join(" ");
}

const text = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/[\s\u0000-\u001f]+/g, " ").trim().slice(0, max) : "");
/** From outside or from disk: only the fields it has, each one checked. */
export function readIntent(v: unknown): Intent | null {
  const o = v as Record<string, unknown> | null | undefined;
  if (!o || typeof o !== "object" || !Array.isArray(o["acts"])) return null;
  const id = text(o["id"], 300), acts = o["acts"].map((a) => text(a, MAX_ACT)), at = o["at"];
  if (!id || !acts.length || acts.length > MAX_INTENT_STEPS || acts.some((a) => !a) || !Number.isInteger(at) || (at as number) < 0 || (at as number) >= acts.length) return null;
  const e = o["end"] as Record<string, unknown> | null | undefined, because = text(o["because"], 200), why = text(e?.["why"], 300);
  return {
    id, acts, at: at as number, ...(because ? { because } : {}),
    ...(o["tell"] === true ? { tell: true } : {}), ...(o["todo"] === true ? { todo: true } : {}), ...(o["half"] === true ? { half: true } : {}),
    ...(typeof o["until"] === "number" && Number.isFinite(o["until"]) ? { until: o["until"] } : {}),
    ...(e && typeof e === "object" && text(e["id"], 310) ? { end: { id: text(e["id"], 310), ok: e["ok"] === true, ...(why ? { why } : {}) } } : {}),
  };
}
export function intentDb(db: Database.Database): Intent | null {
  const r = db.prepare("SELECT value FROM meta_kv WHERE key = ?").get(KEY) as { value: string } | undefined;
  if (!r) return null;
  try { return readIntent(JSON.parse(r.value)); } catch { return null; }
}
/** Keep it, or with null forget it. False when it makes no sense. */
export function keepIntentDb(db: Database.Database, v: unknown): boolean {
  if (v === null) { db.prepare("DELETE FROM meta_kv WHERE key = ?").run(KEY); return true; }
  const it = readIntent(v);
  if (it) db.prepare("INSERT OR REPLACE INTO meta_kv (key, value) VALUES (?, ?)").run(KEY, JSON.stringify(it));
  return !!it;
}
