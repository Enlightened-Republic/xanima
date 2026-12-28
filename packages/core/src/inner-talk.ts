/**
 * Inner life, talking to someone (schema v37).
 *
 * Nobody files a friendship. When this agent and someone talk, the bond knows by itself: that they
 * talked, on which day, and the last thing each of them said. So when that person walks up, the
 * conversation goes on where it was.
 *
 *   - It comes from conversations the host vouches for (`meta.owner`, or `meta.from` with
 *     `meta.known` on what was heard), from hangouts, and from anything a host passes to `noticeTalk`,
 *     such as a town or a text. A name nobody vouches for never touches a bond: anyone can call
 *     themselves Tripp.
 *   - A talk is contact, not a feeling. It keeps a bond from going quiet and eases being alone a
 *     little, and never makes it warmer or colder. How it went is the agent's to say, or in its
 *     memories of that day (bondSleep).
 *   - What the other one said is kept as their words, short, and only of the last few talks. It is for
 *     the agent alone, so it is not in the header that also shows in group chats.
 */
import type Database from "better-sqlite3";
import { getDb } from "./db.js";
import { contactConfig } from "./inner-contact.js";
import { bondOf, continuityConfig, countDay, durationWords } from "./inner-continuity.js";
import { adjustNeedDb, innerHasTables, innerLifeEnabled, isOwnerEpisode } from "./inner-life.js";
import { isSilentReplyText } from "./system-noise.js";
import type { BrainConfig } from "./types.js";

const MIN = 60_000;
/** Quiet for this long, and the next word starts a new talk. */
export const TALK_GAP = 15 * MIN;
const TALKS_KEPT = 3, SAY_MAX = 160, HEARD_KEPT = 300;
/** What a talk does for being alone, once per talk. */
const EASES = { social: 0.08, relatedness: 0.04 } as const;
const HEARD = "inner:heard";

export interface Talk { /** The last thing they said, in their words. */ they?: string; /** The last thing this agent said. */ me?: string; /** When it was last. */ at: number }
export interface TalkInput {
  who: string; they?: string; me?: string;
  /** What was heard has an id: the same one never counts twice, whoever reports it. */
  id?: string;
}
interface TalkRow { id: number; bond_id: string; they: string | null; me: string | null; at: number }

const clean = (s: unknown) => {
  const t = typeof s === "string" && !isSilentReplyText(s) ? s.replace(/```[^]*?(?:```|$)/g, " ").replace(/^[ \t>*_`]*DO:.*$/gim, " ").replace(/\[\[[^\]]*\]\]/g, " ").replace(/[\s\u0000-\u001f]+/g, " ").trim() : "";
  return t.length > SAY_MAX ? `${t.slice(0, SAY_MAX - 1).replace(/\s+\S*$/, "")}…` : t;
};
/** Is this the first time this id is heard? */
function news(db: Database.Database, id: string): boolean {
  let ids: string[] = [];
  try { const v = JSON.parse((db.prepare("SELECT value FROM meta_kv WHERE key = ?").get(HEARD) as { value: string } | undefined)?.value ?? "[]") as unknown; if (Array.isArray(v)) ids = v.map(String); } catch { /* start over */ }
  if (ids.includes(id)) return false;
  db.prepare("INSERT OR REPLACE INTO meta_kv (key, value) VALUES (?, ?)").run(HEARD, JSON.stringify([...ids, id].slice(-HEARD_KEPT)));
  return true;
}
/** @internal On an open db. `eases`: false where the time together is counted in another way. */
export function noticeTalkDb(db: Database.Database, cfg: Partial<BrainConfig>, i: TalkInput, now: number, o: { eases?: boolean } = {}): boolean {
  const they = clean(i.they), me = clean(i.me), id = typeof i.id === "string" ? i.id.slice(0, 200) : "";
  if ((!they && !me) || !continuityConfig(cfg).bonds) return false;
  const b = bondOf(db, cfg, i.who, now);
  if ("error" in b || (id && !news(db, id))) return false;
  countDay(db, b.id, now);
  const alone = !db.prepare("SELECT 1 FROM inner_bond_talks WHERE at > ? AND at <= ?").get(now - TALK_GAP, now);
  const last = db.prepare("SELECT * FROM inner_bond_talks WHERE bond_id = ? ORDER BY at DESC, id DESC LIMIT 1").get(b.id) as TalkRow | undefined;
  if (last && now - last.at <= TALK_GAP) db.prepare("UPDATE inner_bond_talks SET they = COALESCE(?, they), me = COALESCE(?, me), at = MAX(at, ?) WHERE id = ?").run(they || null, me || null, now, last.id);
  else db.prepare("INSERT INTO inner_bond_talks (bond_id, they, me, at) VALUES (?, ?, ?, ?)").run(b.id, they || null, me || null, now);
  db.prepare("DELETE FROM inner_bond_talks WHERE bond_id = ? AND id NOT IN (SELECT id FROM inner_bond_talks WHERE bond_id = ? ORDER BY at DESC, id DESC LIMIT ?)").run(b.id, b.id, TALKS_KEPT);
  db.prepare("UPDATE inner_bonds SET last_event_at = MAX(COALESCE(last_event_at, 0), ?), updated_at = ? WHERE id = ?").run(now, now, b.id);
  if (alone && o.eases !== false) for (const [need, by] of Object.entries(EASES)) adjustNeedDb(db, need as keyof typeof EASES, by, now);
  return true;
}
/**
 * This agent and someone said something to each other. `who` must be a name the host can vouch for.
 * Returns whether it counted: not when it was heard before, or when bonds are off.
 */
export function noticeTalk(agentId: string, cfg: Partial<BrainConfig>, i: TalkInput, now = Date.now()): boolean {
  if (!innerLifeEnabled(cfg, agentId)) return false;
  const db = getDb(agentId);
  return innerHasTables(db) && db.transaction(() => noticeTalkDb(db, cfg, i, now)).immediate();
}

/** Who said this, when the host vouches for it. The owner only under the name the config gives. */
function speaker(e: { session_id: string; meta: string | null }, cfg: Partial<BrainConfig>, owner: string): { who: string; owner: boolean } | null {
  if (isOwnerEpisode(e, cfg)) return owner ? { who: owner, owner: true } : null;
  try {
    const m = JSON.parse(e.meta ?? "{}") as { from?: unknown; known?: unknown };
    return m.known === true && typeof m.from === "string" && m.from.trim() ? { who: m.from, owner: false } : null;
  } catch { return null; }
}
/** The conversation turns since the last look. An answer goes to whoever spoke last in that conversation. */
export function talksInTurns(db: Database.Database, cfg: Partial<BrainConfig>, from: number, now: number): void {
  if (!continuityConfig(cfg).bonds) return;
  const eps = db.prepare("SELECT session_id, role, content, meta, created_at FROM episodes WHERE created_at > ? AND created_at <= ? AND role IN ('user', 'assistant') ORDER BY created_at, rowid").all(from, now) as Array<{ session_id: string; role: string; content: string; meta: string | null; created_at: number }>;
  if (!eps.length) return;
  const name = contactConfig(cfg).ownerName, owner = name === contactConfig({}).ownerName ? "" : name;
  const lastIn = new Map<string, ReturnType<typeof speaker>>();
  for (const e of eps) {
    if (/:(?:cron|heartbeat)(?::|$)|^cron:|:xanima-/.test(e.session_id)) continue; // nobody is talking there, and hangouts count themselves
    if (e.role === "user") lastIn.set(e.session_id, speaker(e, cfg, owner));
    else if (!lastIn.has(e.session_id)) {
      const before = db.prepare("SELECT session_id, meta FROM episodes WHERE session_id = ? AND role = 'user' AND created_at <= ? AND created_at > ? ORDER BY created_at DESC, rowid DESC LIMIT 1").get(e.session_id, from, from - 60 * MIN) as { session_id: string; meta: string | null } | undefined;
      lastIn.set(e.session_id, before ? speaker(before, cfg, owner) : null);
    }
    const s = lastIn.get(e.session_id);
    if (s) noticeTalkDb(db, cfg, { who: s.who, ...(e.role === "user" ? { they: e.content } : { me: e.content }) }, e.created_at, { eases: !s.owner }); // a chat with the owner is felt in its own way (owner_chat)
  }
}

/** The last few talks with someone, newest first. */
export const talksWith = (db: Database.Database, bondId: string, now: number): Talk[] =>
  (db.prepare("SELECT * FROM inner_bond_talks WHERE bond_id = ? AND at <= ? ORDER BY at DESC, id DESC").all(bondId, now) as TalkRow[]).map((t) => ({ ...(t.they ? { they: t.they } : {}), ...(t.me ? { me: t.me } : {}), at: t.at }));

const quote = (s: string) => `"${s.replace(/["“”„«»]/g, "'")}"`;
/** "You last talked about 2 days ago. Moss said: "…". You said: "…"." Has their words in it: only for the agent itself. */
export const talkWords = (who: string, t: Talk, now: number): string => `You and ${who} last talked ${durationWords(now - t.at)} ago.${t.they ? ` ${who} said: ${quote(t.they)}.` : ""}${t.me ? ` You said: ${quote(t.me)}.` : ""}`;
