/**
 * Inner life, the triggers an agent makes for itself (schema v32, habits v34).
 *
 * "Wake me at seven", "wake me when Rowan is home", "wake me for this every morning". The agent
 * sets, changes and drops them with `brain_inner wake_me` / `unwake`; inner-wake.ts turns a due
 * one into a turn. They are the agent's own appointments, so they come before everything else
 * and do not wait for the rest period. A turn that fails gives the note back.
 *
 *   - A time, an event, or an event with a last moment ("when Rowan is home, or at nine").
 *   - Habits: every so many minutes, hours, days or weeks, or every time the event happens.
 *   - At most 20 at a time, 200 for agents in `unlimited`, and no more than 6 note wakes an hour for
 *     anyone: what is due beyond that waits its turn.
 */
import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { durationWords } from "./inner-continuity.js";

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
/** Two notes for the same thing this close together are one. */
const SAME_TIME_MS = 10 * 60_000;
export const MAX_WAKE_NOTES = 20;
/** A sanity cap, not a budget: no agent has 200 things to be woken for. */
export const MAX_WAKE_NOTES_UNLIMITED = 200;
/** Notes skip the rest period, so this is what keeps a pile of them, or a very short habit, from filling every hour. */
export const NOTE_WAKES_PER_HOUR = 6;
const MAX_AHEAD = 365 * DAY;
/** The shortest habit, in minutes. A floor for a typo, not a budget. */
const SHORTEST = { unlimited: 5, others: 60 };

export interface NoteRow { id: string; what: string; due_at: number | null; on_event: string | null; created_at: number; ready_at: number | null; closed_at: number | null; every: string | null }
export interface WakeNoteInput {
  what: string;
  /** When: hours from now or a time (one of the two), and / or an event. With both, whichever comes first. */
  inHours?: number; at?: number; on?: string;
  /** A habit: "day", "2 hours", "week", or "time" (each time the event happens). "once" ends one. */
  every?: string;
}
export type NoteResult = { ok: boolean; error?: string; id?: string; what?: string; dueAt?: number | null; on?: string | null; every?: string | null };

const oneLine = (s: unknown, max: number) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };
const noEnd = (s: string) => s.replace(/[.\s]+$/, "");

// ─── every ───────────────────────────────────────────────────────────────────

export type Every = { unit: "minute" | "hour" | "day" | "week" | "time"; n: number };
const SIZE = { minute: MIN, hour: HOUR, day: DAY, week: 7 * DAY } as const;
const ONE_WORD: Record<string, Every["unit"]> = { hourly: "hour", daily: "day", weekly: "week", always: "time" };
/** Null when it makes no sense. A bare number does not: 90 could be minutes or hours. */
export function parseEvery(v: unknown): Every | null {
  const t = String(v ?? "").trim().toLowerCase();
  if (ONE_WORD[t]) return { unit: ONE_WORD[t]!, n: 1 };
  const m = /^(?:every |each )?(?:(\d{1,6}) ?)?(minute|min|hour|hr|h|day|week|time)s?$/.exec(t);
  if (!m) return null;
  const unit = ({ min: "minute", hr: "hour", h: "hour" } as Record<string, Every["unit"]>)[m[2]!] ?? (m[2] as Every["unit"]), n = m[1] === undefined ? 1 : Number(m[1]);
  return n < 1 || (unit === "time" ? n !== 1 : n * SIZE[unit] > MAX_AHEAD) ? null : { unit, n };
}
const everyText = (e: Every) => (e.n === 1 ? e.unit : `${e.n} ${e.unit}s`);
/** The next time after `now`, in step with the first one. Days and weeks keep their hour on the clock. */
function nextDue(due: number, e: Every, now: number): number {
  if (e.unit === "time") return due;
  const step = e.n * SIZE[e.unit];
  if (e.unit === "minute" || e.unit === "hour") return due + (Math.floor((now - due) / step) + 1) * step;
  const d = new Date(due), days = Math.round(step / DAY);
  d.setDate(d.getDate() + Math.max(0, Math.floor((now - due) / step) - 1) * days);
  while (d.getTime() <= now) d.setDate(d.getDate() + days);
  return d.getTime();
}

// ─── the same event in other words ───────────────────────────────────────────

const key = (s: string) => s.toLowerCase().replace(/['’]s\b/g, " is").replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const SMALL = new Set("a an the is are was were be been am has have had do does did when whenever once if that this it its to at in on of for and my me i you your just now again finally get gets got getting come comes came coming arrive arrives arrived arriving".split(" "));
/** Not there, not yet, or not for sure. One of these on one side only makes it another event. */
const AWAY = new Set("not no never isnt arent wasnt hasnt havent didnt doesnt wont cant leave leaves left leaving gone goes go going without away out off absent missing outside far almost nearly soon until before will would could should might may maybe wants want plans planning thinks tomorrow later".split(" "));
/** Said or not, it is the same event. */
const EXTRA = new Set("back again today tonight already safe safely finally early late here".split(" "));
const words = (s: string) => key(s).split(" ").filter((w) => w && !SMALL.has(w));
const stem = (w: string) => w.replace(/(?:ing|ed|es|s)$/, (end) => (w.length - end.length >= 3 ? "" : end));
/**
 * "Rowan gets home" and "Rowan is home" are the same event. An agent words it one way and whoever
 * reports it another, so the words that carry meaning are compared, in order. Anything more or
 * less is another event ("Rowan's cat is home"), except a few words like "again" or "tonight" and
 * a closing "from ..." that only one side has. Missing one is better than waking for the wrong thing.
 */
export function sameEvent(a: string, b: string): boolean {
  if (!key(a) || !key(b)) return false;
  if (key(a) === key(b)) return true;
  const away = (s: string) => key(s).split(" ").filter((w) => AWAY.has(w)).join(" ");
  if (away(a) !== away(b)) return false;
  const forms = (s: string) => { const w = words(s); return [w, w.filter((x) => !EXTRA.has(x))].map((x) => x.map(stem)); };
  const eq = (x: string, y: string) => forms(x).some((p, i) => p.length >= 2 && p.join(" ") === forms(y)[i]!.join(" "));
  const from = / from .+$/i, short = (s: string) => s.replace(from, "");
  return eq(a, b) || (from.test(a) !== from.test(b) && eq(short(a), short(b)));
}

// ─── set, change, drop ───────────────────────────────────────────────────────

const OPEN = "SELECT * FROM inner_wake_notes WHERE closed_at IS NULL";
export const openNotes = (db: Database.Database): NoteRow[] => db.prepare(`${OPEN} ORDER BY COALESCE(due_at, created_at)`).all() as NoteRow[];

function when(input: Omit<WakeNoteInput, "what">, unlimited: boolean, now: number): { error: string } | { due: number | null; on: string | null; every: string | null } {
  const on = input.on !== undefined && key(input.on) ? oneLine(input.on, 100) : null;
  if (input.inHours !== undefined && input.at !== undefined) return { error: "say hours from now or a time, not both" };
  const due = input.inHours !== undefined ? now + input.inHours * HOUR : input.at ?? null;
  if (due === null && !on) return { error: "say when: hours from now, a time, or an event (on)" };
  if (due !== null && !(due > now && due <= now + MAX_AHEAD)) return { error: "that time has to be in the future, within a year" };
  if (input.every === undefined || isOnce(input.every)) return { due, on, every: null };
  const e = parseEvery(input.every);
  if (!e && /^\s*\d+(?:\.\d+)?\s*$/.test(String(input.every))) return { error: `every needs a unit: "${String(input.every).trim()} minutes" or "${String(input.every).trim()} hours"` };
  if (!e) return { error: "every has to be something like day, week, 2 hours, 90 minutes, or time (each time the event happens)" };
  if (e.unit === "time" ? !on || due !== null : !!on) return { error: "every: time goes with an event, and the others go with a time" };
  const least = unlimited ? SHORTEST.unlimited : SHORTEST.others;
  if (e.unit !== "time" && e.n * SIZE[e.unit] < least * MIN) return { error: `the shortest habit is ${least === 60 ? "an hour" : `${least} minutes`}` };
  return { due, on, every: everyText(e) };
}
const isOnce = (v: unknown) => typeof v === "string" && /^(?:once|none|no|never)$/i.test(v.trim());

export function addNoteDb(db: Database.Database, input: WakeNoteInput, unlimited: boolean, now: number): NoteResult {
  const what = oneLine(input.what, 200);
  if (!what) return { ok: false, error: "what is required: what you want to be woken for" };
  const w = when(input, unlimited, now);
  if ("error" in w) return { ok: false, error: w.error };
  return db.transaction((): NoteResult => {
    // Asked for again, as happens when an old conversation comes back to mind: still one note.
    const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    const same = openNotes(db).find((n) => plain(n.what) === plain(what) && n.every === w.every && (n.on_event === w.on || (!!n.on_event && !!w.on && sameEvent(n.on_event, w.on)))
      && (n.due_at === w.due || (n.due_at !== null && w.due !== null && Math.abs(n.due_at - w.due) <= SAME_TIME_MS)));
    if (same) return { ok: true, id: same.id, what: same.what, dueAt: same.due_at, on: same.on_event, every: same.every };
    const max = unlimited ? MAX_WAKE_NOTES_UNLIMITED : MAX_WAKE_NOTES;
    if (openNotes(db).length >= max) return { ok: false, error: `${max} notes are already waiting; drop one first (unwake)` };
    const id = randomUUID();
    db.prepare("INSERT INTO inner_wake_notes (id, what, due_at, on_event, created_at, every) VALUES (?, ?, ?, ?, ?, ?)").run(id, what, w.due, w.on, now, w.every);
    return { ok: true, id, what, dueAt: w.due, on: w.on, every: w.every };
  }).immediate();
}

function find(db: Database.Database, idOrPrefix: string): NoteRow | { error: string } {
  const p = String(idOrPrefix ?? "").replace(/[%_\s]/g, "");
  if (p.length < 6) return { error: "note_id (or a 6+ char prefix) is required" };
  const rows = db.prepare(`${OPEN} AND id LIKE ?`).all(`${p}%`) as NoteRow[];
  return rows.length === 1 ? rows[0]! : { error: rows.length ? "that prefix matches more than one note" : `no waiting note ${p}` };
}
/** Change what, when or how often. What is left out stays; giving a new time or event replaces the old "when". */
export function changeNoteDb(db: Database.Database, idOrPrefix: string, input: Partial<WakeNoteInput>, unlimited: boolean, now: number): NoteResult {
  return db.transaction((): NoteResult => {
    const n = find(db, idOrPrefix);
    if ("error" in n) return { ok: false, error: n.error };
    const what = input.what === undefined ? n.what : oneLine(input.what, 200);
    if (!what) return { ok: false, error: "what cannot be empty" };
    const moved = input.inHours !== undefined || input.at !== undefined || input.on !== undefined;
    const w = when({ ...(moved ? { inHours: input.inHours, at: input.at, on: input.on } : { ...(n.due_at !== null ? { at: Math.max(n.due_at, now + 1) } : {}), ...(n.on_event ? { on: n.on_event } : {}) }), every: input.every ?? n.every ?? undefined }, unlimited, now);
    if ("error" in w) return { ok: false, error: w.error };
    db.prepare("UPDATE inner_wake_notes SET what = ?, due_at = ?, on_event = ?, every = ?, ready_at = ? WHERE id = ?").run(what, w.due, w.on, w.every, moved ? null : n.ready_at, n.id);
    return { ok: true, id: n.id, what, dueAt: w.due, on: w.on, every: w.every };
  }).immediate();
}
export function cancelNoteDb(db: Database.Database, idOrPrefix: string, now: number): NoteResult {
  const n = find(db, idOrPrefix);
  if ("error" in n) return { ok: false, error: n.error };
  db.prepare("UPDATE inner_wake_notes SET closed_at = ? WHERE id = ?").run(now, n.id);
  return { ok: true, id: n.id, what: n.what };
}
/** Something happened. Returns how many notes were waiting for it. */
export function signalNotesDb(db: Database.Database, event: string, now: number): number {
  const hit = (db.prepare(`${OPEN} AND ready_at IS NULL AND on_event IS NOT NULL`).all() as NoteRow[]).filter((n) => sameEvent(n.on_event!, event));
  for (const n of hit) db.prepare("UPDATE inner_wake_notes SET ready_at = ? WHERE id = ?").run(now, n.id);
  return hit.length;
}

// ─── due ─────────────────────────────────────────────────────────────────────

export interface DueNote { id: string; what: string; why: string }
/** The first one that is due, taken: a habit moves on to its next time, anything else is closed. `timed`: only when the time they set has come. */
export function takeDueNote(db: Database.Database, now: number, timed = false): DueNote | null {
  const n = db.prepare(`${OPEN} AND (${timed ? "due_at <= ? AND" : "ready_at <= ? OR"} due_at <= ?) ORDER BY COALESCE(ready_at, due_at) LIMIT 1`).get(now, now) as NoteRow | undefined;
  if (!n) return null;
  const e = n.every ? parseEvery(n.every) : null, happened = n.ready_at !== null && (n.due_at === null || n.ready_at < n.due_at);
  const why = !n.on_event ? (e ? `This is something you do every ${n.every}.` : "You asked to be woken around now.")
    : happened ? `You asked to be woken when this happened: ${noEnd(n.on_event)}. It has.`
    : `You were waiting for this: ${noEnd(n.on_event)}. There is no word of it yet, and this is the time you set.`;
  if (e) db.prepare("UPDATE inner_wake_notes SET due_at = ?, ready_at = NULL WHERE id = ?").run(n.due_at !== null && n.due_at <= now ? nextDue(n.due_at, e, now) : n.due_at, n.id);
  else db.prepare("UPDATE inner_wake_notes SET closed_at = ? WHERE id = ?").run(now, n.id);
  return { id: n.id, what: n.what, why };
}
/** The turn for it did not work out: due again at `readyAt`. */
export function giveBackNote(db: Database.Database, id: string, readyAt: number): void {
  db.prepare("UPDATE inner_wake_notes SET closed_at = NULL, ready_at = ? WHERE id = ?").run(readyAt, id);
}
/** "in 3 hours: Movies with Fern", "when "Rowan is home", every time: Say hi". */
export function noteLine(n: Pick<NoteRow, "what" | "due_at" | "on_event" | "every">, now: number): string {
  const at = n.due_at === null ? "" : n.due_at <= now ? "now" : `in ${durationWords(n.due_at - now)}`;
  return `${[n.on_event ? `when "${n.on_event}"${at ? ` or ${at}` : ""}` : at, ...(n.every ? [`every ${n.every}`] : [])].join(", ")}: ${n.what}`;
}
