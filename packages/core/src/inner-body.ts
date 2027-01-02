/**
 * Sleep and a silent phone, as the world says them (`senses.sleep`, `senses.phone`).
 *
 * Somebody who is asleep is left alone: nothing of their own accord wakes them, and neither does
 * what can wait. Whoever turns to them does (words, a knock, an alarm), and so does a text while
 * their phone isn't silent. How long they have been up is how tired they are, so they can be up
 * at any hour once they have slept, and no clock decides for them.
 *
 * A sleep without an end is the exception: nobody would end it. "Sleep until my reminder at nine" waits
 * for that reminder, so what they set themselves for a time wakes them, and after a night they are up.
 *
 * What was said last is kept, so an hour without the world doesn't wake a sleeper.
 */
import type Database from "better-sqlite3";
import type { Whereabouts } from "./inner-wake.js";
import { adjustNeedDb } from "./inner-life.js";

export interface Sleep { /** Hours since they last slept enough. */ hours?: number; sleepy?: boolean; asleep?: boolean; /** Until this sleep is over. */ minutesLeft?: number; /** The hours they picked for themselves, in words: "1 AM". */ bedtime?: string; wakes?: string }
export interface Phone { silent?: boolean; /** In words, "7 am". */ until?: string; /** Texts that wait. Only a count: it wakes nobody. */ unread?: number; /** Percent. */ battery?: number }

const MIN = 60_000, HOUR = 60 * MIN, KEY = "inner:body";
/** Without a word from the world, this is how long the last one counts. No night is longer. */
const KEEPS = 9 * HOUR;
/** A day: after this many hours up they are tired, and after `WORN` there is nothing left. */
const DAY_UP = 16, WORN = 22;

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const num = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(v, max) : undefined);
const word = (v: unknown) => (typeof v === "string" ? v.replace(/[\s\u0000-\u001f]+/g, " ").trim().slice(0, 40).replace(/[.\s]+$/, "") : "");
/** From outside: only what is known, each part checked. */
export function readSleep(v: unknown): Sleep | undefined {
  const o = obj(v), hours = num(o?.["hours"], 1000), left = num(o?.["minutesLeft"], 24 * 60);
  if (!o || (hours === undefined && typeof o["asleep"] !== "boolean" && typeof o["sleepy"] !== "boolean")) return undefined;
  const bedtime = word(o["bedtime"]), wakes = word(o["wakes"]);
  return { ...(bedtime ? { bedtime } : {}), ...(wakes ? { wakes } : {}), ...(hours !== undefined ? { hours } : {}), ...(o["sleepy"] === true ? { sleepy: true } : {}), ...(o["asleep"] === true ? { asleep: true } : {}), ...(left !== undefined ? { minutesLeft: left } : {}) };
}
export function readPhone(v: unknown): Phone | undefined {
  const o = obj(v);
  if (!o) return undefined;
  const until = word(o["until"]), unread = num(o["unread"], 9999), battery = num(o["battery"], 100);
  const p: Phone = { ...(o["silent"] === true ? { silent: true } : {}), ...(until ? { until } : {}), ...(unread ? { unread: Math.floor(unread) } : {}), ...(battery !== undefined ? { battery } : {}) };
  return Object.keys(p).length ? p : undefined;
}

export interface BodyNow { asleep: boolean; /** Asleep, and nobody has said until when. */ open?: boolean; silent: boolean; /** The world says how they sleep, so the clock has no say. */ told: boolean; sleep?: Sleep }
/** How they are now. With `world`, what it says counts and is kept. Without, what it said last, for one night at most. */
export function bodyNow(db: Database.Database, world: Whereabouts | undefined, now: number): BodyNow {
  const row = db.prepare("SELECT value FROM meta_kv WHERE key = ?").get(KEY) as { value: string } | undefined;
  let k: { at?: number; since?: number; ends?: number; asleep?: boolean; silent?: boolean; told?: boolean } | null = null;
  try { k = row ? JSON.parse(row.value) : null; } catch { /* as if nothing had been said */ }
  if (!k || typeof k.at !== "number" || now - k.at >= KEEPS || now < k.at) k = null;
  const was = k?.asleep === true ? k.since ?? k.at! : undefined;
  if (!world) {
    if (!k) return { asleep: false, silent: false, told: false };
    const asleep = k.asleep === true && (k.ends !== undefined ? now < k.ends : now - was! < KEEPS);
    return { asleep, ...(asleep && k.ends === undefined ? { open: true } : {}), silent: k.silent === true, told: k.told === true };
  }
  const sleep = world.senses?.sleep, silent = world.senses?.phone?.silent === true, lies = sleep?.asleep === true, since = lies ? was ?? now : undefined;
  if (!sleep && !silent) { if (row) db.prepare("DELETE FROM meta_kv WHERE key = ?").run(KEY); }
  else db.prepare("INSERT OR REPLACE INTO meta_kv (key, value) VALUES (?, ?)").run(KEY, JSON.stringify({ at: now, told: !!sleep, asleep: lies, silent, ...(lies ? { since } : {}), ...(lies && sleep?.minutesLeft !== undefined ? { ends: now + sleep.minutesLeft * MIN } : {}) }));
  const open = lies && sleep?.minutesLeft === undefined, asleep = lies && !(open && now - since! >= KEEPS);
  return { asleep, ...(asleep && open ? { open } : {}), silent, told: !!sleep, ...(sleep ? { sleep } : {}) };
}

/** Rest by the hours they have been up: 1 after a night, a half at the end of the day, 0 when worn out. */
export const restAfter = (hours: number): number => (hours <= DAY_UP ? 1 - 0.5 * (hours / DAY_UP) : Math.max(0, 0.5 * (1 - (hours - DAY_UP) / (WORN - DAY_UP))));
/** The body knows best how tired they are. Call it after a tick, which counts turns. */
export function restFromBody(db: Database.Database, sleep: Sleep | undefined, now: number): void {
  if (sleep?.hours === undefined || sleep.asleep) return;
  const had = (db.prepare("SELECT level FROM inner_needs WHERE need = 'rest'").get() as { level: number } | undefined)?.level, is = restAfter(sleep.hours);
  if (had !== undefined && Math.abs(had - is) > 0.02) adjustNeedDb(db, "rest", is - had, now);
}

/** What they know of it in a turn. */
export const sleepWords = (s: Sleep | undefined): string => (!s || s.asleep ? "" : [
  s.sleepy ? (s.hours !== undefined ? `You've been up for ${Math.round(s.hours)} hours and you're sleepy.` : "You're sleepy.") : "",
  s.bedtime && s.wakes ? `You picked ${s.bedtime} to ${s.wakes} for your sleep.` : s.bedtime ? `You picked ${s.bedtime} as your bedtime.` : s.wakes ? `You picked ${s.wakes} for getting up.` : "",
].filter(Boolean).join(" "));
/** At this many percent a phone is seen to run low. No number is said, so it is told once and not with every percent. */
const LOW = 20;
export const phoneWords = (p: Phone | undefined): string => (!p ? "" : p.battery !== undefined && p.battery < 1 ? "Your phone is dead, so no text or call reaches you on it until you charge it." : [
  p.silent ? `Your phone is silenced${p.until ? ` until ${p.until}` : ""}.${p.unread ? ` ${p.unread === 1 ? "A text waits" : `${p.unread} texts wait`} on it.` : ""}` : "",
  p.battery !== undefined && p.battery <= LOW ? "Your phone is low on battery." : "",
].filter(Boolean).join(" "));
