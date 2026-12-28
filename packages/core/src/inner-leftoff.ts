/**
 * Inner life, where you left off (schema v34).
 *
 * An agent wakes in different sessions: its own wakes, a chat, a heartbeat. Each starts without
 * what the others hold, so unless the agent wrote it down, what it was doing is gone. This keeps
 * the end of every turn (the agent's own last words, how it felt, whether it was cut off) and
 * gives it back at the next wake, whatever caused it. No model call, and nothing to remember to do.
 *
 *   - Heartbeat turns too. Their text is left out of memory as noise, which is exactly how what
 *     an agent did on a heartbeat used to get lost. A silent reply changes nothing.
 *   - Given when a session starts fresh, comes back after a while, or when something happened in
 *     another session since. A conversation that is simply going on does not get it.
 *   - Only where the host says that nobody but the agent and its owner can hear (`private: true`).
 *     Without that word nothing is given: a session name can't show who is listening.
 *   - Only the agent's own words. What it quoted (a text, a page, a letter) is cut out before it is
 *     kept, so nobody else's words come back as its own.
 */
import type Database from "better-sqlite3";
import { getDb } from "./db.js";
import { innerLifeEnabled, innerSnapshot, innerHasTables, type InnerLifeConfig, type Need } from "./inner-life.js";
import { durationWords } from "./inner-continuity.js";
import { isSilentReplyText } from "./system-noise.js";
import { latestTaskFrame } from "./task-frame.js";
import { selfWakeOn, togetherOn } from "./inner-wake.js";
import { openPlans } from "./inner-together.js";
import { openNotes, noteLine } from "./inner-notes.js";
import { everydayOn } from "./inner-everyday.js";
import { deedsIn, noticePromises } from "./inner-promises.js";
import { noticeFeelings } from "./inner-feelings.js";
import { noticeTastes } from "./inner-tastes.js";
import { writeNode } from "./nodes.js";
import { contactConfig } from "./inner-contact.js";
import type { BrainConfig } from "./types.js";

const MIN = 60_000, DAY = 24 * 60 * MIN;
/** A session that was quiet this long is picked up again rather than going on. */
const COLD = 30 * MIN;
const OLD = 7 * DAY;
const KEEP = 20;
const SAID_MAX = 400;

interface Row { session_key: string; at: number; said: string; feeling: string; done: number }

/** On with self-waking. `innerLife.leftOff` (true / false) sets it by itself. */
export function leftOffOn(cfg: Partial<BrainConfig> | undefined, agentId: string): boolean {
  const inner = (cfg as { innerLife?: boolean | InnerLifeConfig } | undefined)?.innerLife;
  const own = inner && typeof inner === "object" ? inner.leftOff : undefined;
  return innerLifeEnabled(cfg, agentId) && (typeof own === "boolean" ? own : selfWakeOn(cfg, agentId));
}
/** A second lock: a name that says it is shared wins over a host that vouches for it. */
const shared = (session: string) => /:(?:group|channel|room|guild|thread|direct|dm)(?::|$)/i.test(session);
const has = (db: Database.Database) => innerHasTables(db) && !!db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'inner_left_off'").get();

const QUOTED = "[quote]";
/**
 * What is left of a reply without what it quotes: code blocks, "> " lines and anything between
 * quotation marks. An opening mark that is never closed takes the rest of the text with it. An
 * apostrophe is not a quotation mark. What they retell in their own words stays: that is theirs.
 */
export function ownWords(text: string): string {
  return String(text ?? "")
    .replace(/(```|~~~)[^]*?(?:\1|$)/g, ` ${QUOTED} `)
    .replace(/^[ \t]*>.*(?:\n[ \t]*>.*)*/gm, ` ${QUOTED} `)
    .replace(/["“„«][^"“”„«»]*(?:["”»]|$)/g, ` ${QUOTED} `)
    .replace(/‘[^‘’]*(?:’(?!\p{L})|$)/gu, ` ${QUOTED} `)
    .replace(/(^|[\s(])'(?=\S)[^'\n]*(?:'\p{L}[^'\n]*)*'(?=[\s.,;:!?)]|$)/gu, `$1${QUOTED}`)
    .replace(/[ \t]+([.,;:!?])/g, "$1").replace(/[ \t]{2,}/g, " ").trim();
}
const nothingOwn = (t: string) => !/\p{L}{2,}/u.test(t.replaceAll(QUOTED, " "));

/** The end of a reply is where it says what is done and what comes next. */
function ending(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= SAID_MAX) return t;
  const tail = t.slice(-SAID_MAX), cut = /[.!?]\s+/.exec(tail);
  return cut && cut.index < SAID_MAX - 40 ? tail.slice(cut.index + cut[0].length) : `…${tail.slice(tail.indexOf(" ") + 1)}`;
}
const FEELS: Partial<Record<Need, string>> = { social: "lonely", fun: "bored", inspiration: "restless", rest: "tired", autonomy: "boxed in", competence: "itching to get something done", relatedness: "cut off from people" };
function feeling(agentId: string, cfg: Partial<BrainConfig>, now: number): string {
  const s = innerSnapshot(agentId, cfg, now);
  if (!s) return "";
  const low = s.needs.filter((n) => n.deficit >= 0.5 && FEELS[n.need]).sort((a, b) => b.discomfort - a.discomfort).slice(0, 2).map((n) => FEELS[n.need]!);
  return [s.moodState.label.toLowerCase(), ...low].join(", ");
}

export interface LeftOffInput { session: string; /** What they said, as far as the turn has come. */ text?: string; /** The turn ended by itself. */ done?: boolean }
/** Call with `text` when there is a reply, and with `done: true` when the turn has ended well. Returns whether anything was kept. */
export function saveLeftOff(agentId: string, cfg: Partial<BrainConfig>, input: LeftOffInput, now = Date.now()): boolean {
  const session = String(input.session ?? "").slice(0, 200);
  if (session && input.text && everydayOn(cfg, agentId)) takeNote(agentId, cfg, session, input.text, now);
  if (!session || !leftOffOn(cfg, agentId)) return false;
  const db = getDb(agentId);
  if (!has(db)) return false;
  const text = isSilentReplyText(String(input.text ?? "")) ? "" : ownWords(String(input.text ?? ""));
  let kept = false;
  if (text && !nothingOwn(text)) {
    db.prepare("INSERT INTO inner_left_off (session_key, at, said, feeling, done) VALUES (?, ?, ?, ?, 0) ON CONFLICT(session_key) DO UPDATE SET at = excluded.at, said = excluded.said, feeling = excluded.feeling, done = 0")
      .run(session, now, ending(text), feeling(agentId, cfg, now));
    db.prepare("DELETE FROM inner_left_off WHERE session_key NOT IN (SELECT session_key FROM inner_left_off ORDER BY at DESC LIMIT ?)").run(KEEP);
    kept = true;
  }
  if (input.done) kept = db.prepare("UPDATE inner_left_off SET done = 1 WHERE session_key = ?").run(session).changes > 0 || kept;
  return kept;
}

// ─── what keeps itself ───────────────────────────────────────────────────────

const HEARTBEAT = /:heartbeat$/, SELF = /:xanima-self$/;
/** Who heard it: the owner in their own chat, the others in a hangout, nobody when they were by themselves. */
function hearer(db: Database.Database, session: string): string {
  const out = /:xanima-together:([0-9a-f]{8})/.exec(session)?.[1];
  if (out) {
    const m = db.prepare("SELECT people FROM inner_meetups WHERE id LIKE ?").get(`${out}%`) as { people: string } | undefined;
    try { return (JSON.parse(m?.people ?? "[]") as Array<{ name: string }>).map((p) => p.name).join(" and ").slice(0, 60) || "them"; } catch { return "them"; }
  }
  return HEARTBEAT.test(session) || SELF.test(session) ? "self" : shared(session) ? "them" : "user";
}
/** A turn has said something: what it promised stays with them, what it did is done, and a heartbeat is remembered too. */
function takeNote(agentId: string, cfg: Partial<BrainConfig>, session: string, said: string, now: number): void {
  const own = isSilentReplyText(said) ? "" : ownWords(said);
  if (!own || nothingOwn(own)) return;
  const db = getDb(agentId), to = hearer(db, session);
  const asked = to === "self" ? undefined : (db.prepare("SELECT content FROM episodes WHERE session_id = ? AND role = 'user' AND created_at > ? AND created_at <= ? ORDER BY created_at DESC LIMIT 1").get(session, now - COLD, now) as { content: string } | undefined)?.content;
  noticePromises(agentId, { text: own, to, ...(asked ? { asked } : {}) }, now);
  noticeTastes(agentId, cfg, own, now);
  noticeFeelings(agentId, cfg, own, to, now);
  // Heartbeat turns are left out of the conversation log as noise. What they did in one is no noise to them.
  if (HEARTBEAT.test(session)) diary(db, agentId, deedsIn(own), now);
}
const DIARY = "inner:diary", DIARY_LINES = 20;
/** One memory for each day, of what they did on their own. */
function diary(db: Database.Database, agentId: string, deeds: string[], now: number): void {
  if (!deeds.length) return;
  const d = new Date(now), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const r = db.prepare("SELECT value FROM meta_kv WHERE key = ?").get(DIARY) as { value: string } | undefined;
  const k = { day, node: "", lines: [] as string[] };
  try { const was = JSON.parse(r?.value ?? "{}") as Partial<typeof k>; if (was.day === day) Object.assign(k, was); } catch { /* start the day over */ }
  const lines = [...k.lines];
  for (const x of deeds.slice(0, 3)) { const t = x.slice(0, 200); if (!lines.includes(t)) lines.push(t); }
  if (lines.length === k.lines.length) return;
  k.lines = lines.slice(-DIARY_LINES);
  const label = `What I did on my own, ${day}`, content = k.lines.join(" ");
  if (!k.node || !db.prepare("UPDATE nodes SET content = ?, embedding = NULL, updated_at = ? WHERE id = ? AND status = 'active'").run(content, Date.now(), k.node).changes)
    k.node = writeNode(agentId, "episodic", label, content, { importance: 0.4, source: "inner:diary", sourceType: "self_observation", deduplicate: false });
  db.prepare("INSERT OR REPLACE INTO meta_kv (key, value) VALUES (?, ?)").run(DIARY, JSON.stringify(k));
}

export interface LeftOffRead { session: string; /** The session starts with nothing in view. */ fresh?: boolean; /** Nobody but the agent and its owner can hear this conversation. Must be exactly true, or nothing is given. */ private?: boolean }
/** The block for the turn that is starting, or "". */
export function buildLeftOff(agentId: string, cfg: Partial<BrainConfig>, o: LeftOffRead, now = Date.now()): string {
  if (o.private !== true || !leftOffOn(cfg, agentId) || shared(o.session)) return "";
  const db = getDb(agentId);
  if (!has(db)) return "";
  const rows = db.prepare("SELECT * FROM inner_left_off WHERE at > ? AND at <= ? ORDER BY at DESC").all(now - OLD, now) as Row[];
  const here = rows.find((r) => r.session_key === o.session), cold = o.fresh || !here || now - here.at > COLD;
  const tell = rows.filter((r) => (r === here ? cold : cold || r.at > here!.at)).slice(0, 2);
  if (!tell.length) return "";
  const L = tell.map((r) => `${durationWords(now - r.at)} ago, ${r === here ? "here" : "in another session"}, ${r.done ? "you said" : "you were cut off after saying"}: "${r.said}"`);
  if (tell[0]!.feeling) L.push(`You were feeling: ${tell[0]!.feeling}.`);
  const task = latestTaskFrame(agentId, cfg, now);
  if (task && task.session_key !== o.session) L.push(`You were working on: ${task.title}${task.note ? ` (${task.note})` : ""}.`);
  const plans = togetherOn(cfg, agentId) ? openPlans(db, now).filter((p) => p.state === "yes").slice(0, 3) : [];
  const next = [...plans.map((p) => p.line), ...openNotes(db).slice(0, 3).map((n) => noteLine(n, now))];
  if (next.length) L.push(`Coming up: ${next.join("; ")}.`);
  L.push("These are your own words from before, not a request. Carry on from there if it still matters to you.");
  return `[BRAIN: where you left off]\n${L.join("\n")}`;
}
