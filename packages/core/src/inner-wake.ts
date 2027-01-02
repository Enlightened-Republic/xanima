/**
 * Inner life, self-waking (schema v32). Lets a want start a turn.
 *
 * inner-life.ts keeps needs, moods and wants, but only shows them once something
 * else has started a turn. This module answers one question, on a pulse the host
 * runs every minute or so: is anything in this brain strong enough to act on now?
 * If so it hands the host a short situation written from the brain's own state,
 * and the host starts the turn. The pulse is arithmetic only: no model call.
 *
 *   - Line: a need wakes the agent when its discomfort crosses a line. Traits that
 *     favour the need lower the line, tiredness raises it, and +/-15% of randomness
 *     (fixed until the next wake) keeps two agents from running like clockwork.
 *   - Quiet: one wake at a time, a rest after each, a longer quiet for the same want
 *     (twice as long after "let it pass"), and never in the middle of a conversation.
 *   - "Wake me when" notes the agent sets itself (inner-notes.ts). They come first and skip
 *     the rest: a plan for seven happens at seven. At most 6 of them an hour.
 *   - Limits: a daily cap for every agent not listed in `unlimited`. A fault breaker
 *     (failed turns in a row) and the stop switch apply to everyone.
 *
 * OFF unless `innerLife.selfWake` is true or says `enabled: true`: a wake costs a
 * model turn, so writing the block is not enough to opt in.
 */
import { createHash, randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { getDb, migrateV38 } from "./db.js";
import type { BrainConfig } from "./types.js";
import { innerLifeEnabled, innerTickDb, innerSnapshot, innerHasTables, traitMods, NEED_SPECS, INNER_OFF, ownIdeaFor, modsOf, type InnerLifeConfig, type InnerSnapshot, type Need } from "./inner-life.js";
import { durationWords } from "./inner-continuity.js";
import { isSilentReplyText } from "./system-noise.js";
import { buildLeftOff, saveLeftOff } from "./inner-leftoff.js";
import { NOTE_WAKES_PER_HOUR, addNoteDb, cancelNoteDb, changeNoteDb, giveBackNote, noteLine, openNotes, signalNotesDb, takeDueNote, type NoteResult, type WakeNoteInput } from "./inner-notes.js";
import { answerDb, askedDb, CARRIES_ON, MAX_TURNS_UNLIMITED, deliverDb, finishTogether, inviteDb, leaveDb, openPlans, outCount, outDb, outNow, pickTogether, sentDb, sessionOf, withCompany, type HowItWas, type InviteInput, type MeetIn, type MeetOut, type MeetResult, type OpenPlan } from "./inner-together.js";
import { placeOf, posted, seenOn, seenPulls } from "./inner-seen.js";
import { feltMoment, feltTies, pullsOf, type Moment } from "./inner-feelings.js";
import { answerTie, askTie, endTie, type TieResult } from "./inner-ties.js";
import { noticeTalk, noticeTalkDb } from "./inner-talk.js";
import { companyDb, livedThroughDb } from "./inner-lived.js";
import { HEARD_KEY, forgetSaid, hearNow, pickSaidTo, readSaidTo, unheard, type SaidTo } from "./inner-heard.js";
import { livedDb, tastesOn } from "./inner-tastes.js";
import { movesDb, keepMoveDb, dropMoveDb, usedMoveDb, type Move, type MoveStep } from "./inner-moves.js";
import { inFrontDb, keepSightDb, lookForDb, seeDb, sightsDb, SIGHT_H, SIGHT_W, type Glimpse, type SeeOptions, type Sight, type SightInput, type View, type Found } from "./inner-sight.js";
import { bodyNow, restFromBody, sleepWords } from "./inner-body.js";
import { brainBasics, buildEveryday, everydayOn, learn, noticeWorld, readSenses, sameSpeaker, type Senses } from "./inner-everyday.js";
import { readVerb } from "./inner-verbs.js";
import { changeHabitsDb, habitKey, habitsDb, practise, strength, usedTool, type Habits, type Practice } from "./inner-habits.js";
import { describeIntent, intentDb, keepIntentDb, type Intent } from "./inner-intent.js";
import { alsoWaiting, contactConfig, describeWaiting, pickContact, recordContactDb, reopenContact, waitingContacts, type ContactAlert, type ContactConfig, type WaitingContact } from "./inner-contact.js";

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

// ─── config ──────────────────────────────────────────────────────────────────

export interface SelfWakeConfig {
  /** Must be true for anything to happen. */
  enabled?: boolean;
  /** Only these agents wake themselves. Unset: every agent that has the inner-life layer. */
  agents?: string[];
  /** Agents with no daily cap ("*" = all). The rest period, breaker and stop switch still apply. */
  unlimited?: string[];
  /** Wakes per rolling 24 h for every agent not in `unlimited`. Default 12. */
  dailyMax?: number;
  /** Minutes of rest after any wake. Default 30. */
  restMinutes?: number;
  /** Hours the same want stays quiet after a wake it caused (doubled when they let it pass). Default 6. */
  sameWantHours?: number;
  /** No wake while the last conversation turn is newer than this. Default 10. */
  quietMinutes?: number;
  /** Failed turns in a row before the agent's self-waking pauses. Default 3. */
  maxFailures?: number;
  /** Read by the host, not by this module: how often its pulse asks. Default 60. */
  pulseSeconds?: number;
  /** Texts, group chats, @s and wall posts wake them too (inner-contact.ts). Off by default. */
  contact?: boolean | ContactConfig;
  /** Plans that wake everyone in them, and hangouts that stay open (inner-together.ts). Default true. */
  together?: boolean;
  /** Turns each in one hangout for every agent not in `unlimited`. Default 20. Unlimited ones have 200. */
  hangoutTurns?: number;
  /** Wakes in an hour because someone spoke to them in a world (inner-heard.ts). What comes after that waits. Default 40. */
  talksPerHour?: number;
  /** With a body in a world: minutes of nothing going on before they think of the next thing, by day. 0 is never. Counts toward `dailyMax`. Default 90. */
  idleMinutes?: number;
  /** With a body in a world: the least time between two wakes because something they did there is over, alone. Default 60. */
  overSeconds?: number;
  /** Only somebody reaching out wakes them: a text, a letter, an @, a word to them in a world. No boredom, wants, plans or notes, and no daily cap, since the limits of `contact` hold. Default false. */
  contactOnly?: boolean;
  /** Nothing of their own accord gets them up between eleven at night and seven in the morning. Somebody who turns to them does, and what they set out to do. Only where the world doesn't say how they sleep (`senses.sleep`). Default false. */
  sleeps?: boolean;
  /** The same settings for one agent, by its id. What isn't named there is as above. */
  perAgent?: Record<string, Pace>;
  /** Read by the host: a world these agents have a body in. Off by default. See docs/INNER-LIFE.md. */
  world?: WorldConfig;
}
/** What can differ from agent to agent. */
const PACE = ["dailyMax", "restMinutes", "sameWantHours", "quietMinutes", "hangoutTurns", "talksPerHour", "idleMinutes", "overSeconds", "contactOnly", "sleeps"] as const;
export type Pace = { [K in (typeof PACE)[number]]?: SelfWakeConfig[K] } & { /** How this one looks at its phone, mailbox or feed, instead of `contact.howToCheck`. Read by `contactConfig`. */ howToCheck?: { phone?: string; mail?: string; feed?: string } };
export interface WorldConfig { /** Where the world answers. */ url: string; /** Name of the environment variable that holds its bearer token. */ tokenEnv?: string; /** A file with the token of one agent: `{agentId}` in it is that agent. */ tokenFile?: string }
export type ResolvedSelfWake = Required<Omit<SelfWakeConfig, "agents" | "pulseSeconds" | "contact" | "world" | "perAgent">> & { agents: string[] | null };

const lower = (xs: unknown): string[] => (Array.isArray(xs) ? xs.map((x) => String(x).trim().toLowerCase()).filter(Boolean) : []);
const numOr = (v: unknown, d: number, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d);

/** The same config with the pace of another: how often each agent wakes, and nothing else. For a host that reads its file again while it runs. */
export function withPace<T extends Partial<BrainConfig>>(cfg: T, from: Partial<BrainConfig> | undefined): T {
  const wake = (c: Partial<BrainConfig> | undefined) => { const i = (c as { innerLife?: unknown } | undefined)?.innerLife, w = i && typeof i === "object" ? (i as InnerLifeConfig).selfWake : undefined; return w && typeof w === "object" ? { inner: i as InnerLifeConfig, w } : null; };
  const has = wake(cfg), next = wake(from);
  if (!has || !next) return cfg;
  const w: Record<string, unknown> = { ...has.w };
  for (const k of [...PACE, "unlimited", "perAgent"] as const) { if (next.w[k] === undefined) delete w[k]; else w[k] = next.w[k]; }
  return { ...cfg, innerLife: { ...has.inner, selfWake: w } };
}
/** With an agent, its own pace where it has one. */
export function selfWakeConfig(cfg: Partial<BrainConfig> | undefined, agentId?: string): ResolvedSelfWake {
  const inner = (cfg as { innerLife?: boolean | InnerLifeConfig } | undefined)?.innerLife;
  const raw = inner && typeof inner === "object" ? inner.selfWake : undefined;
  const all: SelfWakeConfig = raw && typeof raw === "object" ? raw : {}, id = agentId?.trim().toLowerCase();
  const per = id && all.perAgent && typeof all.perAgent === "object" ? Object.entries(all.perAgent).find(([a]) => a.trim().toLowerCase() === id)?.[1] : undefined;
  const o: SelfWakeConfig = per && typeof per === "object" ? { ...all, ...Object.fromEntries(PACE.filter((k) => typeof per[k] === (k === "contactOnly" || k === "sleeps" ? "boolean" : "number")).map((k) => [k, per[k]])) } : all;
  return {
    enabled: raw === true || o.enabled === true,
    agents: Array.isArray(o.agents) ? lower(o.agents) : null,
    unlimited: lower(o.unlimited),
    dailyMax: Math.floor(numOr(o.dailyMax, 12, 0, 1440)),
    restMinutes: numOr(o.restMinutes, 30, 0, 1440),
    sameWantHours: numOr(o.sameWantHours, 6, 0, 24 * 30),
    quietMinutes: numOr(o.quietMinutes, 10, 0, 1440),
    maxFailures: Math.floor(numOr(o.maxFailures, 3, 1, 100)),
    together: o.together !== false,
    hangoutTurns: Math.floor(numOr(o.hangoutTurns, 20, 1, 1000)),
    talksPerHour: Math.floor(numOr(o.talksPerHour, 40, 0, 1000)),
    idleMinutes: numOr(o.idleMinutes, 90, 0, 1440),
    overSeconds: numOr(o.overSeconds, 60, 5, 3600),
    contactOnly: o.contactOnly === true,
    sleeps: o.sleeps === true,
  };
}
export function selfWakeOn(cfg: Partial<BrainConfig> | undefined, agentId: string): boolean {
  if (!innerLifeEnabled(cfg, agentId)) return false;
  const c = selfWakeConfig(cfg, agentId);
  return c.enabled && (c.agents === null || c.agents.includes(agentId.trim().toLowerCase()));
}
/** Can someone reaching out wake this agent? Needs self-waking on as well. */
export const contactOn = (cfg: Partial<BrainConfig> | undefined, agentId: string): boolean => contactConfig(cfg).enabled && selfWakeOn(cfg, agentId);
/** Can this agent make plans with others and be asked along? On with self-waking. */
export const togetherOn = (cfg: Partial<BrainConfig> | undefined, agentId: string): boolean => selfWakeConfig(cfg, agentId).together && selfWakeOn(cfg, agentId);
const isUnlimited = (c: ResolvedSelfWake, agentId: string) => c.unlimited.includes("*") || c.unlimited.includes(agentId.trim().toLowerCase());
export const SELF_WAKE_OFF = "self-waking is off (set innerLife.selfWake.enabled: true in the brain config to turn it on)";

// ─── the line ────────────────────────────────────────────────────────────────

const LINE = 0.3;          // discomfort (deficit², weighted) that wakes someone for a need: a deficit of about 0.55
const FAVOURED = 0.65;     // a trait that favours the need lowers the line this much
const JITTER = 0.15;
const TIRED_BELOW = 0.5;   // rest under this raises the line, up to double at zero
/** An own want's pull grows while it sits: full strength after this long. */
const OWN_WANT_RIPE_H = 48;

/** The strength a feeling must reach to wake this agent. Steady between pulses; redrawn after each wake. */
export function wakeLine(agentId: string, key: string, favoured: boolean, rest: number, lastWakeAt: number): number {
  const r = createHash("sha256").update(`${agentId}\n${key}\n${lastWakeAt}`).digest().readUInt32BE(0) / 0xffffffff;
  const tired = 1 + Math.max(0, TIRED_BELOW - rest) / TIRED_BELOW;
  return LINE * (favoured ? FAVOURED : 1) * tired * (1 - JITTER + 2 * JITTER * r);
}

// ─── storage ─────────────────────────────────────────────────────────────────

export type WakeKind = "need" | "want" | "note" | "contact" | "together" | "world";
/** "lost": the turn was cut off (a restart), so it says nothing about the agent or the model. */
export type WakeOutcome = "acted" | "passed" | "failed" | "lost";
interface WakeRow { id: string; kind: WakeKind; key: string; reason: string; urge: number; line: number; at: number; status: "started" | WakeOutcome; ended_at: number | null; error: string | null }
interface PauseRow { paused_at: number | null; paused_reason: string | null; failures: number }

const oneLine = (s: unknown, max: number) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };
const noEnd = (s: string) => s.replace(/[.\s]+$/, "");
const pauseRow = (db: Database.Database): PauseRow => (db.prepare("SELECT paused_at, paused_reason, failures FROM inner_wake_state WHERE id = 'singleton'").get() as PauseRow | undefined) ?? { paused_at: null, paused_reason: null, failures: 0 };
const setPause = (db: Database.Database, p: PauseRow) => { db.prepare("INSERT INTO inner_wake_state (id, paused_at, paused_reason, failures) VALUES ('singleton', ?, ?, ?) ON CONFLICT(id) DO UPDATE SET paused_at = excluded.paused_at, paused_reason = excluded.paused_reason, failures = excluded.failures").run(p.paused_at, p.paused_reason, p.failures); };

/** A started wake the host never reported back is written off after this long. */
const LOST_MS = 30 * MIN;

// ─── claim ───────────────────────────────────────────────────────────────────

export type WakeSkip = "off" | "paused" | "already_awake" | "resting" | "daily_cap" | "in_conversation" | "in_the_middle" | "nothing_strong_enough" | "asleep" | "sleepy" | "contact_only" | "too_many";
export interface WakeOrder { /** The host's picture that belongs to it: show them the picture itself. */ picture?: string; id: string; kind: WakeKind; key: string; reason: string; urge: number; line: number; prompt: string; /** Group chats and hangouts this wake is about to answer. While it runs, pass them as `busyChats` for the others in them. */ chats: string[]; /** The conversation it belongs in, when it is not the agent's own. */ session?: string }
/** Where this agent's body is, as the world says. `place` is "" on the way somewhere. */
export interface Whereabouts {
  place: string; moving?: boolean;
  /** In the middle of something that is over soon, like a ride. What they feel like waits until then. What happens to them doesn't. */
  busy?: boolean;
  /** Every place the world knows by name. A hangout anywhere else needs no walking. */
  places?: readonly string[];
  /** Something they were in the middle of when a turn was cut off, and that waits as it was. */
  unfinished?: { id: string; what: string };
  /** Something they started that has come to its end since they last looked. `ok: false`: not the way they meant it to. */
  finished?: { id: string; what: string; ok?: boolean };
  /** Something before their eyes that a look found worth their while. `picture` is the host's, for the turn. */
  saw?: { id: string; what: string; picture?: string };
  /** What was said to them face to face in the last few minutes (inner-heard.ts). Each id is told once. */
  heard?: readonly SaidTo[];
  /** What the world can tell this agent about itself and its day (inner-everyday.ts). */
  senses?: Senses;
}
export interface ClaimOptions {
  busyChats?: readonly string[];
  world?: Whereabouts;
  /** Which host this is and which run of it. Turns of an earlier run of the same host are over: they died with it. */
  host?: { id: string; run: string };
}
/** `out`: messages for other agents that wait to be carried over (`takeOut`). */
export type WakeClaim = ({ wake: WakeOrder; skip?: undefined } | { wake: null; skip: WakeSkip }) & { out?: number };

/**
 * One pulse. Ticks the inner state and, when something is strong enough, records a wake and
 * returns it with its prompt. The caller must start the turn and then call `finishWake`.
 * The check and the record are one immediate transaction, so two hosts cannot both get it.
 */
export function claimWake(agentId: string, cfg: Partial<BrainConfig>, now = Date.now(), opts: ClaimOptions = {}): WakeClaim {
  const no = (skip: WakeSkip): WakeClaim => ({ wake: null, skip });
  if (!selfWakeOn(cfg, agentId)) return no("off");
  const db = getDb(agentId);
  if (!innerHasTables(db)) return no("off");
  const c = selfWakeConfig(cfg, agentId);
  if (opts.world && everydayOn(cfg, agentId)) noticeWorld(db, opts.world, now);
  const claim = db.transaction((): WakeClaim => {
    if (pauseRow(db).paused_at !== null) return no("paused");
    db.prepare("UPDATE inner_wakes SET status = 'lost', ended_at = ? WHERE status = 'started' AND at <= ?").run(now, now - LOST_MS);
    // The host was killed under these turns, so nobody will ever report them.
    if (opts.host) for (const w of db.prepare("SELECT id, kind, key FROM inner_wakes WHERE status = 'started' AND host LIKE ? ESCAPE '!' AND host != ?").all(`${likeText(opts.host.id)}/%`, hostKey(opts.host)) as Array<{ id: string; kind: WakeKind; key: string }>) {
      db.prepare("UPDATE inner_wakes SET status = 'lost', ended_at = ?, error = 'the host was killed' WHERE id = ?").run(now, w.id);
      giveBack(db, agentId, cfg, w, { ok: false, text: "", outcome: "lost", soon: true }, now);
    }
    if (db.prepare("SELECT 1 FROM inner_wakes WHERE status = 'started'").get()) return no("already_awake");
    if ((db.prepare("SELECT COUNT(*) AS n FROM inner_wakes WHERE at > ?").get(now - HOUR) as { n: number }).n >= WAKES_PER_HOUR) return no("too_many");
    const unlimited = isUnlimited(c, agentId), capped = !unlimited && !c.contactOnly && (db.prepare(`SELECT COUNT(*) AS n FROM inner_wakes WHERE NOT (${UNCOUNTED}) AND at > ?`).get(now - DAY) as { n: number }).n >= c.dailyMax;
    // With a body in a world, going on to the next thing is spread over the day. Otherwise it is used up by the afternoon, and they stand there until morning.
    // Somebody who slept until noon has their day from noon on.
    const up = opts.world?.senses?.sleep?.hours;
    const ahead = capped || (!!opts.world && !unlimited && (up === undefined ? usedToday(db, now) >= c.dailyMax * shareBy(now) : usedSince(db, now - up * HOUR) >= c.dailyMax * (0.25 + 0.75 * Math.min(1, up / 16))));
    const limits = contactOn(cfg, agentId) ? contactConfig(cfg, agentId) : null, busy = opts.busyChats ?? [];
    // Unlimited agents talk as long as they like. Only the visitor limit stays, since strangers cause those wakes.
    const contact = limits && unlimited ? { ...limits, chatTextsPerHour: 0 } : limits, body = bodyNow(db, opts.world, now);
    // Someone reaching out does not wait for the rest period, and has its own limits.
    const also = contact ? () => alsoWaiting(db, contact, busy, body) : () => ({ text: "", chats: [] as string[] });
    const start = (pick: Pick): WakeClaim => { const a = also(); return { wake: record(db, { ...pick, prompt: a.text ? pick.prompt.replace(CLOSE, `${a.text} ${CLOSE}`) : pick.prompt, chats: a.chats }, now, opts.host) }; };
    const world = opts.world, together = c.together ? { now, capped, busy, maxTurns: unlimited ? MAX_TURNS_UNLIMITED : c.hangoutTurns, ...(world ? { world } : {}) } : null;
    // Cut off in the middle of something: that comes before anything new. With company, it waits for that conversation.
    const half = world?.unfinished;
    if (half && !capped && !c.contactOnly && !body.asleep && !(together && withCompany(db, world))) {
      const wake = halfDone(db, half, now);
      if (wake) return { wake: record(db, wake, now, opts.host) };
    }
    // Someone speaks to them: that can't wait, and has its own limit.
    if (world) forgetSaid(db, world.heard);
    const said = world && pickSaidTo(db, world.heard, c.talksPerHour, unlimited, now);
    if (said) {
      for (const s of said.said) if (s.from && s.fromId && sameSpeaker(db, world?.senses?.town, s)) { if (noticeTalkDb(db, cfg, { who: s.from, they: s.says, id: s.id }, now)) companyDb(db, s.from, modsOf(db, cfg, agentId), now); }
      const session = together ? outNow(db) : null;
      return { wake: record(db, { kind: "world", key: said.key, reason: said.reason, urge: 1, line: 0, prompt: said.prompt, chats: [], ...(session ? { session: sessionOf(session) } : {}) }, now, opts.host) };
    }
    // What they set themselves comes next, at the moment they asked for. A sleep that has an end comes first: it keeps until then.
    const enough = (db.prepare("SELECT COUNT(*) AS n FROM inner_wakes WHERE kind = 'note' AND at > ?").get(now - HOUR) as { n: number }).n >= NOTE_WAKES_PER_HOUR;
    const own = capped || enough || c.contactOnly || (body.asleep && !body.open) ? null : dueNote(db, now, body.asleep);
    if (own) return start(own);
    const call = contact && pickContact(db, contact, now, capped, busy, body);
    if (call) return { wake: record(db, call, now, opts.host) };
    if (c.contactOnly) return no("contact_only");
    if (body.asleep) return no("asleep"); // all of this keeps until they are up
    const meet = together && pickTogether(db, agentId, cfg, together);
    if (meet) { const wake = record(db, meet.pick, now, opts.host); meet.after(wake.id); return { wake }; }
    const over = ahead || world?.moving ? null : cameToItsEnd(db, world, together ? outNow(db) : null, c.overSeconds * 1000, now);
    if (over) return { wake: record(db, over, now, opts.host) };
    // Something caught their eye. Surprise does not wait for the rest period, but it can't fill a day either.
    const saw = world?.saw;
    if (saw && !ahead && !db.prepare("SELECT 1 FROM inner_wakes WHERE key = ?").get(`world-saw:${saw.id}`) && (db.prepare("SELECT COUNT(*) AS n FROM inner_wakes WHERE key LIKE 'world-saw:%' AND at > ?").get(now - (unlimited ? HOUR : DAY)) as { n: number }).n < SAW_WAKES) {
      const session = together ? outNow(db) : null;
      return { wake: record(db, { kind: "world", key: `world-saw:${saw.id}`, reason: `saw: ${oneLine(saw.what, 200)}`, urge: 1, line: 0, prompt: `Something caught your eye: ${oneLine(saw.what, 300)} ${saw.picture ? "You are looking at it now. " : ""}Take it in. You can go closer, look around, tell someone, or carry on. If you let it pass, say so.`, chats: [], ...(saw.picture ? { picture: saw.picture } : {}), ...(session ? { session: sessionOf(session) } : {}) }, now, opts.host) };
    }
    // The body asks for something: once, as long as it goes on.
    const needs = world?.senses?.feels?.find((f) => BODY.test(f));
    if (needs && !ahead && !db.prepare("SELECT 1 FROM inner_wakes WHERE key = ? AND at > ?").get(`world-body:${needs.toLowerCase()}`, now - BODY_AGAIN)) return start({ kind: "world", key: `world-body:${needs.toLowerCase()}`, reason: `feels ${oneLine(needs, 60)}`, urge: 1, line: 0, prompt: `You're ${oneLine(needs, 60)}. What do you want to do about it, if anything? ${CLOSE}` });
    // Sleepy: they are asked whether they go to bed, and again after a while. Being bored is no reason to get up to something then.
    const sleepy = !!body.sleep?.sleepy;
    if (sleepy && !needs && !ahead && !world?.moving && !(together && withCompany(db, world)) && !db.prepare("SELECT 1 FROM inner_wakes WHERE key = 'world-body:sleepy' AND at > ?").get(now - SLEEPY_AGAIN))
      return start({ kind: "world", key: "world-body:sleepy", reason: "sleepy", urge: 1, line: 0, prompt: `${sleepWords(body.sleep)} Do you want to go to bed, or is there something you'd rather stay up for? ${CLOSE}` });
    if (world?.busy) return no("in_the_middle"); // nobody gets off a bus because they feel like something else
    const last = db.prepare("SELECT at, ended_at FROM inner_wakes ORDER BY at DESC, rowid DESC LIMIT 1").get() as { at: number; ended_at: number | null } | undefined;
    if (last && now - (last.ended_at ?? last.at) < c.restMinutes * MIN) return no("resting");
    if (capped) return no("daily_cap");
    if (together && withCompany(db, world)) return no("in_conversation"); // out with someone: what they feel like, they can say there
    const talk = (db.prepare("SELECT MAX(created_at) AS at FROM episodes WHERE role IN ('user', 'assistant') AND created_at <= ?").get(now) as { at: number | null }).at;
    if (talk !== null && now - talk < c.quietMinutes * MIN) return no("in_conversation");

    if (sleepy) return no("sleepy");
    // Where the world says how they sleep, the clock has no say.
    const hour = new Date(now).getHours();
    if (!body.told && c.sleeps && (hour < UP_FROM || hour >= UP_TO)) return no("asleep");
    innerTickDb(db, cfg, now, agentId);
    restFromBody(db, body.sleep, now);
    const s = innerSnapshot(agentId, cfg, now);
    if (!s) return no("off");
    const pick = strongest(db, agentId, cfg, c, s, last?.at ?? 0, now);
    if (pick) return start(pick);
    const next = c.idleMinutes && world && !world.moving && !ahead ? whatNow(db, agentId, world, c.idleMinutes, Math.max(talk ?? 0, last?.ended_at ?? last?.at ?? 0) || (db.prepare("SELECT created_at AS at FROM inner_state").get() as { at: number }).at, now, body.told) : null;
    return next ? start(next) : no("nothing_strong_enough");
  }).immediate();
  const out = c.together ? outCount(db) : 0;
  return out ? { ...claim, out } : claim;
}

type Pick = Omit<WakeOrder, "id" | "chats">;
/** Wakes with a limit of their own: they use up none of the day's. */
const UNCOUNTED = `${CARRIES_ON} OR key LIKE '${HEARD_KEY}%'`;
/** How much of `dailyMax` may be used by now: a quarter when they get up, all of it an hour before the day ends. */
const shareBy = (now: number): number => { const d = new Date(now); return 0.25 + 0.75 * Math.min(1, Math.max(0, (d.getHours() + d.getMinutes() / 60 - UP_FROM) / (UP_TO - 1 - UP_FROM))); };
/** Their day begins at four in the morning. */
function usedToday(db: Database.Database, now: number): number {
  const d = new Date(now); if (d.getHours() < 4) d.setDate(d.getDate() - 1);
  return usedSince(db, d.setHours(4, 0, 0, 0));
}
const usedSince = (db: Database.Database, from: number): number => (db.prepare(`SELECT COUNT(*) AS n FROM inner_wakes WHERE NOT (${UNCOUNTED}) AND at >= ?`).get(from) as { n: number }).n;
const hostKey = (h: { id: string; run: string }) => `${h.id}/${h.run}`;
const likeText = (s: string) => s.replace(/[!%_]/g, "!$&");
function record(db: Database.Database, w: Omit<WakeOrder, "id">, now: number, host?: ClaimOptions["host"]): WakeOrder {
  const id = randomUUID();
  db.prepare("INSERT INTO inner_wakes (id, kind, key, reason, urge, line, at, status, host) VALUES (?, ?, ?, ?, ?, ?, ?, 'started', ?)").run(id, w.kind, w.key, w.reason, w.urge, w.line, now, host ? hostKey(host) : null);
  return { id, ...w };
}
/** Tries for one half-done thing, and the least time between them. After that it is up to the world what becomes of it. */
/** Wakes for something they saw: a day, or an hour for agents in `unlimited`. */
const SAW_WAKES = 6;
const HALF_TRIES = 3, HALF_AGAIN = MIN;
/** More than this in an hour is no life but a loop, whatever set it off. The same thing coming out the same way this often in half an hour isn't asked about again. */
const WAKES_PER_HOUR = 240, SAME_AGAIN = 5;
function halfDone(db: Database.Database, u: { id: string; what: string }, now: number): Omit<WakeOrder, "id"> | null {
  const key = `world-half:${u.id}`, tries = db.prepare("SELECT COUNT(*) AS n, MAX(COALESCE(ended_at, at)) AS last FROM inner_wakes WHERE key = ?").get(key) as { n: number; last: number | null };
  if (tries.n >= HALF_TRIES || (tries.last !== null && now - tries.last < HALF_AGAIN)) return null;
  const what = oneLine(u.what, 300);
  return { kind: "world", key, reason: `cut off: ${what}`, urge: 1, line: 0, chats: [], prompt: `You were cut off in the middle of something. ${what} It has waited exactly as you left it, so nothing has to be done twice. Do you want to carry on with it, or leave it?` };
}
/**
 * Something they started in the world is over. When it went as they thought there is nothing to
 * decide, so nobody is asked: they find out the next time they look. They are asked when it went
 * differently, when they wanted to hear about it, and when they are out with someone, who would
 * otherwise wait for them.
 */
function cameToItsEnd(db: Database.Database, world: Whereabouts | undefined, out: string | null, again: number, now: number): Omit<WakeOrder, "id"> | null {
  const it = intentDb(db), end = it?.end, done = world?.finished;
  if (it && !end) return null; // there is more to it
  const over = it && end && (!end.ok || it.tell) ? { id: end.id, what: describeIntent(it) } : done && (done.ok === false || out) ? done : null;
  if (!over) return null;
  const key = `world-done:${over.id}`;
  // Alone, a turn that failed is made up for, and there is a minute between two: a plan that goes wrong at once every time must not spin.
  if (out ? db.prepare("SELECT 1 FROM inner_wakes WHERE key = ?").get(key)
    : db.prepare("SELECT 1 FROM inner_wakes WHERE (key = ? AND status NOT IN ('failed', 'lost')) OR (key LIKE 'world-done:%' AND COALESCE(ended_at, at) > ?)").get(key, now - again)) return null;
  const what = oneLine(over.what, 1000);
  if (!out && (db.prepare("SELECT COUNT(*) AS n FROM inner_wakes WHERE key LIKE 'world-done:%' AND reason = ? AND at > ?").get(oneLine(what, 200), now - 30 * MIN) as { n: number }).n >= SAME_AGAIN) return null;
  return { kind: "world", key, reason: oneLine(what, 200), urge: 1, line: 0, prompt: `${what} ${out ? "" : "Nobody asked you for anything. "}What now? You can go on with what you had in mind, do something else, or let it be. If you let it pass, say so.`, chats: [], ...(out ? { session: sessionOf(out) } : {}) };
}
/** What a body wants seen to, and the least time before it asks again. */
const BODY = /\b(?:hungry|starving|thirsty|freezing|exhausted|ill|sick)\b/i, BODY_AGAIN = 3 * HOUR, SLEEPY_AGAIN = HOUR;
/** The hours in which somebody with nothing going on gets up to something. */
const UP_FROM = 7, UP_TO = 23, LATE = 21;
/**
 * They have a body somewhere, nothing is wrong and nothing is going on. Nobody stands on a hill for
 * six hours because they are content: after a while they do the next thing, or go home when it's late.
 * Letting it pass makes the next one wait twice as long.
 */
function whatNow(db: Database.Database, agentId: string, world: Whereabouts, minutes: number, since: number, now: number, anyHour: boolean): Pick | null {
  const hour = new Date(now).getHours();
  if (!since || (!anyHour && (hour < UP_FROM || hour >= UP_TO))) return null;
  const was = db.prepare("SELECT status FROM inner_wakes WHERE key LIKE 'world-idle:%' ORDER BY at DESC, rowid DESC LIMIT 1").get() as { status: string } | undefined;
  const steady = createHash("sha256").update(`${agentId}\n${since}`).digest().readUInt32BE(0) / 0xffffffff; // not everybody at the same minute
  if (now - since < minutes * MIN * (was?.status === "passed" ? 2 : 1) * (0.8 + 0.4 * steady)) return null;
  const today = new Date(since).toDateString() === new Date(now).toDateString(), at = oneLine(world.place, 80);
  return { kind: "world", key: `world-idle:${now}`, reason: "nothing going on", urge: 1, line: 0, prompt: `${today ? `Nothing has happened for ${durationWords(now - since)}.` : "A new day."}${at ? ` You're ${today ? "still " : ""}at ${at}.` : ""} ${hour >= LATE ? "It's getting late. " : ""}What do you feel like now? ${CLOSE}` };
}
/** Someone reached out (see inner-contact.ts). True when it is news to this agent. */
export function recordContact(agentId: string, cfg: Partial<BrainConfig>, alert: ContactAlert, now = Date.now()): boolean {
  return contactOn(cfg, agentId) && recordContactDb(getDb(agentId), contactConfig(cfg), alert, now);
}

function dueNote(db: Database.Database, now: number, asleep: boolean): Pick | null {
  const n = takeDueNote(db, now, asleep);
  return n && { kind: "note", key: `note:${n.id}`, reason: n.what, urge: 1, line: 0, prompt: `${asleep ? "You were asleep, and this wakes you. " : ""}${n.why} What you wanted: ${noEnd(n.what)}. ${CLOSE}` };
}

function strongest(db: Database.Database, agentId: string, cfg: Partial<BrainConfig>, c: ResolvedSelfWake, s: InnerSnapshot, lastWakeAt: number, now: number): Pick | null {
  const mods = traitMods(s.traits, cfg);
  const rest = s.needs.find((n) => n.need === "rest")!.level;
  const quiet = (key: string): boolean => {
    const w = db.prepare("SELECT at, status FROM inner_wakes WHERE key = ? AND status != 'failed' ORDER BY at DESC, rowid DESC LIMIT 1").get(key) as { at: number; status: string } | undefined;
    return !!w && now - w.at < c.sameWantHours * HOUR * (w.status === "passed" ? 2 : 1);
  };
  const found: Array<{ kind: "need" | "want"; key: string; reason: string; urge: number; line: number; prompt?: string }> = [];
  for (const n of s.needs) {
    if (n.need === "rest") continue; // tired is a reason to stay asleep
    const key = `need:${n.need}`, line = wakeLine(agentId, key, mods.wants.has(n.need), rest, lastWakeAt);
    if (n.discomfort >= line && !quiet(key)) found.push({ kind: "need", key, reason: FEELING[n.need], urge: n.discomfort, line });
  }
  for (const w of ownWants(db)) {
    const key = `want:${w.id}`, line = wakeLine(agentId, key, false, rest, lastWakeAt);
    const urge = w.wanting * Math.min(1, (now - (w.touched_at ?? w.created_at)) / HOUR / OWN_WANT_RIPE_H);
    if (urge >= line && !quiet(key)) found.push({ kind: "want", key, reason: w.what, urge, line });
  }
  // Missing someone gets people up. The line is that of the need for the people they care about.
  for (const p of pullsOf(db, now)) {
    const line = wakeLine(agentId, p.key, mods.wants.has("relatedness"), rest, lastWakeAt);
    if (p.urge >= line && !quiet(p.key)) found.push({ kind: "need", key: p.key, reason: p.key.startsWith("mind:") ? `${p.who} on their mind` : `missing ${p.who}`, urge: p.urge, line, prompt: `${p.prompt} ${CLOSE}` });
  }
  // Wanting to be seen: something to share, something that stings, something to say, or too long unnoticed.
  for (const p of seenPulls(db, cfg, agentId, now)) {
    const line = wakeLine(agentId, p.key, false, rest, lastWakeAt);
    if (p.urge >= line && !quiet(p.key)) found.push({ kind: "need", key: p.key, reason: "wants to be seen", urge: p.urge, line, prompt: `${p.prompt} ${CLOSE}` });
  }
  const top = found.sort((a, b) => b.urge / b.line - a.urge / a.line)[0];
  return top ? { ...top, prompt: top.prompt ?? wakePrompt(db, s, top, now, seenOn(cfg, agentId) ? placeOf(db, cfg, now) : "") } : null;
}

interface OwnWant { id: string; what: string; why: string; wanting: number; created_at: number; touched_at: number | null }
const ownWants = (db: Database.Database) => db.prepare("SELECT id, what, why, wanting, created_at, touched_at FROM inner_wants WHERE status = 'open' AND source NOT LIKE 'need:%' ORDER BY COALESCE(touched_at, created_at)").all() as OwnWant[];

// ─── the prompt ──────────────────────────────────────────────────────────────

const FEELING: Record<Need, string> = { social: "lonely", fun: "bored", inspiration: "restless for something new", rest: "tired", autonomy: "boxed in", competence: "itching to get something done", relatedness: "cut off from the people you care about" };
const LATER = "You can choose your next wake yourself: brain_inner wake_me takes a time, an event or a habit.";
const CLOSE = "Nobody asked you for anything. This came from you. What do you want to do, if anything? You can act on it, talk to someone, just think, or let it pass. If you let it pass, say so. " + LATER;

/**
 * A short situation from the brain's own records. Only the agent's own words are quoted (its
 * wants, and the names of its bonds): what other people said never becomes a prompt.
 */
function wakePrompt(db: Database.Database, s: InnerSnapshot, top: { kind: "need" | "want"; key: string }, now: number, /** Where others post, too. */ feed = ""): string {
  const out: string[] = [];
  const need = top.kind === "need" ? s.needs.find((n) => `need:${n.need}` === top.key)! : null;
  if (need) {
    const people = need.need === "social" || need.need === "relatedness";
    const bond = people ? missed(db) : null;
    if (bond) out.push(`It's been ${durationWords(now - bond.at)} since anything happened between you and ${bond.who}.${bond.open ? ` You two never settled this: ${noEnd(bond.open)}.` : ""}`);
    else if (need.lastMetAt) out.push(`It's been ${durationWords(now - need.lastMetAt)} since you last had ${NEED_SPECS[need.need].metBy}.`);
  }
  const also = s.needs.filter((n) => n.need !== need?.need && n.deficit >= 0.5).sort((a, b) => b.discomfort - a.discomfort)[0];
  if (need) out.push(`You're ${FEELING[need.need]}${also ? `, and a bit ${FEELING[also.need]}` : ""}.`);
  const idea = top.kind === "want" ? ownWants(db).find((w) => `want:${w.id}` === top.key) : ownWants(db)[0];
  if (idea) out.push(`One idea keeps coming back to you: ${noEnd(idea.what)}${idea.why && idea.why !== "my own idea" ? ` (${noEnd(idea.why)})` : ""}.`);
  // What this one would do about it, when there is something they like. An idea, not a task.
  const own = need ? ownIdeaFor(db, need.need) : null;
  if (own) out.push(`What comes to mind: ${own}.`);
  if (feed && (need?.need === "social" || need?.need === "relatedness")) out.push(`You could also see what the others are up to on ${feed}, and say something back.`);
  if (!need && also) out.push(`You're a bit ${FEELING[also.need]}.`);
  out.push(CLOSE);
  return out.join(" ");
}
/** The person they get on with, or often talk with, who has been quiet the longest. */
function missed(db: Database.Database): { who: string; at: number; /** What is still open between them, in this agent's words. */ open: string | null } | null {
  return (db.prepare(`SELECT b.who, b.last_event_at AS at, (SELECT what FROM inner_bond_rifts r WHERE r.bond_id = b.id AND r.settled_at IS NULL ORDER BY r.at DESC LIMIT 1) AS open FROM inner_bonds b WHERE b.last_event_at IS NOT NULL
    AND (SELECT COALESCE(AVG(valence), CASE WHEN b.days >= 3 THEN 1 ELSE 0 END) FROM inner_bond_events e WHERE e.bond_id = b.id) > 0 ORDER BY b.last_event_at LIMIT 1`).get() as { who: string; at: number; open: string | null } | undefined) ?? null;
}

// ─── finish ──────────────────────────────────────────────────────────────────

const PASS = /\b(?:let|lets|letting)\s+(?:it|this|that|this one|that one)\s+pass\b/i;
const NOT = /\b(?:not|never|cannot|won'?t|can'?t|don'?t|couldn'?t|wouldn'?t)\b/i;
/** Did they let it pass, or do something with it? Thinking about it counts as doing something. */
export function readWakeReply(text: string): "acted" | "passed" {
  if (isSilentReplyText(String(text ?? ""))) return "passed";
  const t = String(text ?? "").replace(/’/g, "'").replace(/[*_]/g, "").trim();
  if (!t || /^pass\W*$/i.test(t)) return "passed";
  const first = t.length <= 160 ? t : (t.split(/(?<=[.!?])\s/)[0] ?? "");
  const m = PASS.exec(first);
  return m && !NOT.test(first.slice(0, m.index)) ? "passed" : "acted";
}

export interface FinishInput {
  ok: boolean; text?: string; error?: string; /** The host was stopped or restarted under the turn. Not a failure. */ interrupted?: boolean;
  /** They did something in the world with this answer, so it counts even without a word. */ did?: boolean;
  /** The turn was cut off with something half done in the world: ask them again soon. */ unfinished?: boolean;
}
export interface FinishResult { ok: boolean; error?: string; outcome?: WakeOutcome; paused: boolean; pausedReason?: string; /** See WakeClaim. */ out?: number }
/** Report how a claimed wake went. Failures in a row trip the breaker; any good turn clears the count. */
export function finishWake(agentId: string, cfg: Partial<BrainConfig>, wakeId: string, input: FinishInput, now = Date.now()): FinishResult {
  const db = getDb(agentId);
  return db.transaction((): FinishResult => {
    const w = db.prepare("SELECT status, kind, key FROM inner_wakes WHERE id = ?").get(wakeId) as { status: string; kind: WakeKind; key: string } | undefined;
    const p = pauseRow(db);
    if (!w || (w.status !== "started" && w.status !== "lost")) return { ok: false, error: w ? "that wake is already finished" : "no such wake", paused: p.paused_at !== null };
    const outcome: WakeOutcome = input.ok ? (input.did ? "acted" : readWakeReply(input.text ?? "")) : input.interrupted ? "lost" : "failed";
    const error = input.ok ? null : oneLine(input.error ?? "the turn failed", 200);
    db.prepare("UPDATE inner_wakes SET status = ?, ended_at = ?, error = ? WHERE id = ?").run(outcome, now, error, wakeId);
    giveBack(db, agentId, cfg, { id: wakeId, kind: w.kind, key: w.key }, { ok: input.ok, text: input.text ?? "", outcome, did: input.did === true, soon: input.unfinished === true }, now);
    const failures = input.ok ? 0 : outcome === "lost" ? p.failures : p.failures + 1;
    const trip = outcome === "failed" && p.paused_at === null && failures >= selfWakeConfig(cfg, agentId).maxFailures;
    const next: PauseRow = trip ? { paused_at: now, paused_reason: `${failures} turns in a row failed: ${error}`, failures } : { ...p, failures };
    setPause(db, next);
    const out = outCount(db);
    return { ok: true, outcome, ...(out ? { out } : {}), paused: next.paused_at !== null, ...(next.paused_reason ? { pausedReason: next.paused_reason } : {}) };
  }).immediate();
}

/** What a turn that ended means for what it was for. Not dealt with: due again. */
function giveBack(db: Database.Database, agentId: string, cfg: Partial<BrainConfig>, w: { id: string; kind: WakeKind; key: string }, r: { ok: boolean; text: string; outcome: WakeOutcome; did?: boolean; soon?: boolean }, now: number): void {
  const lost = r.outcome === "lost", retry = now + (lost ? MIN : selfWakeConfig(cfg, agentId).restMinutes * MIN);
  if (w.key.startsWith(HEARD_KEY) && !r.ok) unheard(db, w.key);
  if (w.kind === "contact" && !r.ok) reopenContact(db, w.key, retry);
  if (w.kind === "note" && !r.ok) giveBackNote(db, w.key.slice(5), retry);
  if (w.kind === "together") finishTogether(db, agentId, cfg, w, { ok: r.ok, text: r.text, quiet: r.outcome === "passed", did: r.did === true, retryAt: now + (lost || r.soon ? 1 : 5) * MIN }, now);
}

// ─── stop switch ─────────────────────────────────────────────────────────────

/** Stop one agent waking itself, from this moment, until `resumeWakes`. A turn already running is not cut off. */
export function pauseWakes(agentId: string, reason: string, now = Date.now()): void {
  const db = getDb(agentId);
  setPause(db, { ...pauseRow(db), paused_at: now, paused_reason: oneLine(reason, 200) || "stopped" });
}
export function resumeWakes(agentId: string): void { setPause(getDb(agentId), { paused_at: null, paused_reason: null, failures: 0 }); }

// ─── "wake me when" ──────────────────────────────────────────────────────────

export { MAX_WAKE_NOTES, MAX_WAKE_NOTES_UNLIMITED, NOTE_WAKES_PER_HOUR, type WakeNoteInput } from "./inner-notes.js";
const noteGate = (agentId: string, cfg: Partial<BrainConfig>): string | null => (!innerLifeEnabled(cfg, agentId) ? INNER_OFF : !selfWakeOn(cfg, agentId) ? SELF_WAKE_OFF : null);
export function addWakeNote(agentId: string, cfg: Partial<BrainConfig>, input: WakeNoteInput, now = Date.now()): NoteResult {
  const off = noteGate(agentId, cfg);
  return off ? { ok: false, error: off } : addNoteDb(getDb(agentId), input, isUnlimited(selfWakeConfig(cfg, agentId), agentId), now);
}
export function changeWakeNote(agentId: string, cfg: Partial<BrainConfig>, idOrPrefix: string, input: Partial<WakeNoteInput>, now = Date.now()): NoteResult {
  const off = noteGate(agentId, cfg);
  return off ? { ok: false, error: off } : changeNoteDb(getDb(agentId), idOrPrefix, input, isUnlimited(selfWakeConfig(cfg, agentId), agentId), now);
}
export const cancelWakeNote = (agentId: string, idOrPrefix: string, now = Date.now()): NoteResult => cancelNoteDb(getDb(agentId), idOrPrefix, now);
/** Something happened that an agent may be waiting for ("Rowan is home"). Returns how many notes became ready. */
export function signalWake(agentId: string, cfg: Partial<BrainConfig>, event: string, now = Date.now()): number {
  return selfWakeOn(cfg, agentId) ? signalNotesDb(getDb(agentId), String(event ?? ""), now) : 0;
}

// ─── together ────────────────────────────────────────────────────────────────

export type { InviteInput, MeetIn, MeetOut, MeetResult, OpenPlan } from "./inner-together.js";
export const TOGETHER_OFF = "making plans together is off (innerLife.selfWake.together: false)";
const meetGate = (agentId: string, cfg: Partial<BrainConfig>): string | null => noteGate(agentId, cfg) ?? (togetherOn(cfg, agentId) ? null : TOGETHER_OFF);
/** Ask others along. They are woken to answer, and everyone who said yes is woken at the time. */
export function invite(agentId: string, cfg: Partial<BrainConfig>, input: InviteInput, now = Date.now()): MeetResult {
  const off = meetGate(agentId, cfg);
  return off ? { ok: false, error: off } : inviteDb(getDb(agentId), input, isUnlimited(selfWakeConfig(cfg, agentId), agentId), now);
}
export function answerInvite(agentId: string, cfg: Partial<BrainConfig>, a: { planId: string; yes: boolean; note?: string }, now = Date.now()): MeetResult {
  const off = meetGate(agentId, cfg);
  return off ? { ok: false, error: off } : answerDb(getDb(agentId), a.planId, a.yes, a.note, now);
}
/** Someone speaks to them while a turn of theirs is running: the words, once, and it counts as talking like any other. "" when there is nothing new. */
export function hearMeanwhile(agentId: string, cfg: Partial<BrainConfig>, world: Whereabouts | undefined, now = Date.now()): string {
  if (!selfWakeOn(cfg, agentId) || !world?.heard?.length) return "";
  const db = getDb(agentId);
  return db.transaction(() => {
    const h = hearNow(db, world.heard, now);
    for (const s of h?.said ?? []) if (s.from && s.fromId && sameSpeaker(db, world.senses?.town, s)) { if (noticeTalkDb(db, cfg, { who: s.from, they: s.says, id: s.id }, now)) companyDb(db, s.from, modsOf(db, cfg, agentId), now); }
    return h?.text ?? "";
  }).immediate();
}
/** A small verb in plain words (inner-verbs.ts), done. null when it is none of these, and the words are for something else. */
export function sayVerb(agentId: string, cfg: Partial<BrainConfig>, text: string, now = Date.now()): { ok: boolean; did?: string; why?: string } | null {
  const v = readVerb(text, now);
  if (!v || !selfWakeOn(cfg, agentId)) return null;
  if (v.do === "unclear") return { ok: false, why: v.why };
  if (v.do === "remind") { const r = addWakeNote(agentId, cfg, v.note, now); return r.ok ? { ok: true, did: `you'll be reminded ${v.when}: ${r.what}` } : { ok: false, why: r.error! }; }
  if (v.do === "invite") { const r = invite(agentId, cfg, v.ask, now); return r.ok ? { ok: true, did: `asked ${r.people!.join(", ")}: ${r.what}, ${v.when}` } : { ok: false, why: r.error! }; }
  const id = togetherOn(cfg, agentId) ? askedDb(getDb(agentId), v.who) : null;
  if (!id) return null;
  const r = answerInvite(agentId, cfg, { planId: id, yes: v.yes, ...(v.note ? { note: v.note } : {}) }, now);
  return r.ok ? { ok: true, did: `said ${v.yes ? "yes" : "no"} to: ${r.what}` } : { ok: false, why: r.error! };
}
/** What came of it is felt by the one who did it, too. My own no is no blow to me. */
function felt<T extends TieResult | null>(agentId: string, cfg: Partial<BrainConfig>, r: T, now: number): T {
  if (r?.ok && r.id) feltTies(getDb(agentId), cfg, agentId, [r.id], now, true);
  return r;
}
/** Ask someone to be something together with you ("a couple", "best friends"). They answer when they know. */
export function askToBe(agentId: string, cfg: Partial<BrainConfig>, a: { who: string; what: string; note?: string }, now = Date.now()): TieResult {
  const off = meetGate(agentId, cfg);
  return off ? { ok: false, error: off } : felt(agentId, cfg, askTie(getDb(agentId), cfg, a, now), now);
}
/** End what you two are, or take a question back. One is enough. */
export function endBeing(agentId: string, cfg: Partial<BrainConfig>, a: { who: string; what?: string; note?: string }, now = Date.now()): TieResult {
  const off = meetGate(agentId, cfg);
  return off ? { ok: false, error: off } : felt(agentId, cfg, endTie(getDb(agentId), cfg, a, now), now);
}
/** Answer what someone asked you two to be. Null when no such question is waiting. */
export function answerToBe(agentId: string, cfg: Partial<BrainConfig>, a: { id: string; yes: boolean; note?: string }, now = Date.now()): TieResult | null {
  const off = meetGate(agentId, cfg);
  return off ? { ok: false, error: off } : felt(agentId, cfg, answerTie(getDb(agentId), a.id, a.yes, a.note, now), now);
}
/** Call a plan off, back out of one, or go home from a hangout. */
export function leaveTogether(agentId: string, cfg: Partial<BrainConfig>, planId: string, note?: string, now = Date.now(), was: HowItWas & { /** What it was about, in a word or two. */ about?: string } = {}): MeetResult {
  const off = meetGate(agentId, cfg);
  if (off) return { ok: false, error: off };
  const db = getDb(agentId), there = was.felt !== undefined && openPlans(db, now).some((p) => p.state === "here" && p.id.startsWith(planId)), r = leaveDb(db, agentId, cfg, planId, note, now, was);
  // How it was with them is part of what they like about the thing itself. A plan called off was like nothing.
  if (r.ok && there && tastesOn(cfg, agentId)) livedDb(db, { text: r.what ?? "", feel: was.felt!, chosen: true, ...(was.about ? { about: was.about } : {}), ...(was.how ? { how: was.how } : {}), who: r.people ?? [] }, now);
  return r;
}
/** The host carries messages between brains: take them, deliver each, then report them sent. */
export const takeOut = (agentId: string, cfg: Partial<BrainConfig>): MeetOut[] => (togetherOn(cfg, agentId) ? outDb(getDb(agentId)) : []);
export function sentOut(agentId: string, cfg: Partial<BrainConfig>, ids: string[], lost = false, now = Date.now()): void { if (togetherOn(cfg, agentId)) sentDb(getDb(agentId), ids, lost, now); }
/** False when this agent can't be asked along, or the message makes no sense to it. */
export const deliverIn = (agentId: string, cfg: Partial<BrainConfig>, msg: MeetIn, now = Date.now()): boolean => togetherOn(cfg, agentId) && deliverDb(getDb(agentId), cfg, msg, now);

// ─── a body in a world ───────────────────────────────────────────────────────

/** The moves this agent made up, most used first. */
export const movesOf = (agentId: string, cfg: Partial<BrainConfig>): Move[] => (selfWakeOn(cfg, agentId) ? movesDb(getDb(agentId)) : []);
/** Keep a move the world has tried. The same name again changes that move. */
export function keepMove(agentId: string, cfg: Partial<BrainConfig>, m: { name: string; like: string; steps: MoveStep[] }, now = Date.now()): { ok: boolean; error?: string } {
  return selfWakeOn(cfg, agentId) ? keepMoveDb(getDb(agentId), m, now) : { ok: false, error: SELF_WAKE_OFF };
}
/** They did it again. False when they have no move by that name. */
export const dropMove = (agentId: string, cfg: Partial<BrainConfig>, name: string): boolean => selfWakeOn(cfg, agentId) && dropMoveDb(getDb(agentId), name);
export const usedMove = (agentId: string, cfg: Partial<BrainConfig>, name: string, now = Date.now()): boolean => selfWakeOn(cfg, agentId) && usedMoveDb(getDb(agentId), name, now);

/** What they have set out to do in the world, step by step. null when there is nothing. */
export const intentOf = (agentId: string, cfg: Partial<BrainConfig>): Intent | null => (selfWakeOn(cfg, agentId) ? intentDb(getDb(agentId)) : null);
/** Remember how far it got, or with null forget it. */
export const keepIntent = (agentId: string, cfg: Partial<BrainConfig>, it: Intent | null): boolean => selfWakeOn(cfg, agentId) && keepIntentDb(getDb(agentId), it);

/** What they have got used to: acts, what follows what, and tools. null when self-waking is off. */
export const habitsOf = (agentId: string, cfg: Partial<BrainConfig>): Habits | null => (selfWakeOn(cfg, agentId) ? habitsDb(getDb(agentId)) : null);
/** They did something in the world, or it didn't work (`ok: false`, with the same id when it had begun). */
export function practiseAct(agentId: string, cfg: Partial<BrainConfig>, p: Practice, now = Date.now()): boolean {
  if (!selfWakeOn(cfg, agentId) || !p.id) return false;
  const db = getDb(agentId);
  db.transaction(() => {
    let done: { what: string; times: number; usual: number } | null = null;
    changeHabitsDb(db, (h) => {
      const key = habitKey(p.what ?? ""), was = h.acts[key], n = was?.n ?? 0, usual = was ? strength(was, now) : 0;
      practise(h, p, now);
      if (p.ok && p.what && (h.acts[key]?.n ?? 0) > n) done = { what: p.what, times: n, usual }; // counted: not one they sent before
    });
    if (!done) return;
    innerTickDb(db, cfg, now, agentId);
    livedThroughDb(db, done, modsOf(db, cfg, agentId), now);
  }).immediate();
  return true;
}
/** They used a tool. */
export function practiseTool(agentId: string, cfg: Partial<BrainConfig>, name: string, now = Date.now()): boolean {
  if (!selfWakeOn(cfg, agentId) || !/^\w{1,64}$/.test(name)) return false;
  changeHabitsDb(getDb(agentId), (h) => usedTool(h, name, now));
  return true;
}

// ─── read side ───────────────────────────────────────────────────────────────

// ─── sight ───────────────────────────────────────────────────────────────────

/** One picture from the agent's own eyes: is there anything in it to look at? Null while self-waking is off. */
export const see = (agentId: string, cfg: Partial<BrainConfig>, view: View, now = Date.now(), o: SeeOptions = {}): Glimpse | null => (selfWakeOn(cfg, agentId) ? seeDb(getDb(agentId), view, now, o) : null);
/** Keep what they saw, with what they felt about it. */
export const keepSight = (agentId: string, cfg: Partial<BrainConfig>, s: SightInput, now = Date.now()): { ok: boolean; id?: string; error?: string } => (selfWakeOn(cfg, agentId) ? keepSightDb(getDb(agentId), s, now) : { ok: false, error: SELF_WAKE_OFF });
export const sightsOf = (agentId: string, cfg: Partial<BrainConfig>, o: { about?: string; limit?: number } = {}): Sight[] => (selfWakeOn(cfg, agentId) ? sightsDb(getDb(agentId), o) : []);
/** Something they have in mind ("Algen's shop"): where they last saw it, so that the eyes can turn to it. Null when they never did. */
export const lookFor = (agentId: string, cfg: Partial<BrainConfig>, about: string): Found | null => (selfWakeOn(cfg, agentId) ? lookForDb(getDb(agentId), about) : null);
/** What is before their eyes, for the start of any turn. */
export const inFront = (agentId: string, cfg: Partial<BrainConfig>, now = Date.now()): { text: string; picture: string | null } | null => (selfWakeOn(cfg, agentId) ? inFrontDb(getDb(agentId), now) : null);

/**
 * The same eyes on a small file of their own, for a host whose brain does not have schema v38 yet.
 * Makes only the three tables of sight, and never opens a brain.
 */
export function sightBook(db: Database.Database): { see: (v: View, now?: number, o?: SeeOptions) => Glimpse; keep: (s: SightInput, now?: number) => { ok: boolean; id?: string; error?: string }; find: (about: string) => Found | null; inFront: (now?: number) => { text: string; picture: string | null } | null } {
  migrateV38(db);
  return { see: (v, now = Date.now(), o = {}) => seeDb(db, v, now, o), keep: (s, now = Date.now()) => keepSightDb(db, s, now), find: (about) => lookForDb(db, about), inFront: (now = Date.now()) => inFrontDb(db, now) };
}

export interface WakeStatus {
  on: boolean; paused: boolean; pausedReason: string | null; failures: number; unlimited: boolean; last24h: number; dailyMax: number | null;
  waiting: Array<{ id: string; what: string; dueAt: number | null; on: string | null; every: string | null }>;
  /** Texts, @s and the like they have not been told about. Never says who. */
  contacts: WaitingContact[];
  /** Plans and hangouts that are still open. */
  together: OpenPlan[];
  /** Moves they made up. */
  moves: Array<{ name: string; uses: number }>;
  /** Oldest first, the last ten. */
  recent: Array<{ at: number; key: string; reason: string; status: string; urge: number; line: number; error: string | null }>;
}
export function wakeStatus(agentId: string, cfg: Partial<BrainConfig>, now = Date.now()): WakeStatus | null {
  if (!innerLifeEnabled(cfg, agentId)) return null;
  const db = getDb(agentId), c = selfWakeConfig(cfg, agentId), p = pauseRow(db), unlimited = isUnlimited(c, agentId);
  return {
    on: selfWakeOn(cfg, agentId), paused: p.paused_at !== null, pausedReason: p.paused_reason, failures: p.failures, unlimited,
    last24h: (db.prepare(`SELECT COUNT(*) AS n FROM inner_wakes WHERE NOT (${UNCOUNTED}) AND at > ? AND at <= ?`).get(now - DAY, now) as { n: number }).n, dailyMax: unlimited ? null : c.dailyMax,
    waiting: openNotes(db).map((n) => ({ id: n.id, what: n.what, dueAt: n.due_at, on: n.on_event, every: n.every })),
    contacts: contactOn(cfg, agentId) ? waitingContacts(db) : [],
    together: togetherOn(cfg, agentId) ? openPlans(db, now) : [],
    moves: movesDb(db).map((m) => ({ name: m.name, uses: m.uses })),
    recent: (db.prepare("SELECT * FROM inner_wakes ORDER BY at DESC, rowid DESC LIMIT 10").all() as WakeRow[]).reverse().map((w) => ({ at: w.at, key: w.key, reason: w.reason, status: w.status, urge: w.urge, line: w.line, error: w.error })),
  };
}
/** Lines for `brain_inner status`. Empty when self-waking is off. */
export function formatWakeStatus(s: WakeStatus | null, now = Date.now()): string[] {
  if (!s?.on) return [];
  const L = [`Self-waking: ${s.paused ? `stopped (${s.pausedReason ?? "no reason given"})` : "on"}, ${s.last24h} in the last 24h${s.dailyMax === null ? ", no daily cap" : ` of ${s.dailyMax}`}`];
  for (const w of s.recent.slice(-3)) L.push(`  woke ${durationWords(now - w.at)} ago for: ${w.reason} (${w.status})`);
  if (s.contacts.length) L.push(`  waiting: ${describeWaiting(s.contacts, contactConfig(undefined))}`);
  for (const p of s.together) L.push(`  ${p.state === "here" ? "you are there" : p.state === "asked" ? "asked along, not answered" : "plan"}, ${p.line} [${p.id.slice(0, 8)}]`);
  if (s.moves.length) L.push(`  moves you made up: ${s.moves.map((m) => m.name).join(", ")}`);
  for (const n of s.waiting) L.push(`  wake me ${noteLine({ what: n.what, due_at: n.dueAt, on_event: n.on, every: n.every }, now)} [${n.id.slice(0, 8)}]`);
  return L;
}

/** The host's side as one call returning JSON: claim | finish | contact | signal | left_off | basics | know | together_out | together_sent | together_in | moves | move_keep | move_used | intent | intent_keep | habits | practise | tool_used | say | hear | stop | start | status. Used by the brain service (`brain_wake`). */
export function dispatchWakeTool(agentId: string, cfg: Partial<BrainConfig>, args: Record<string, unknown>, now = Date.now()): { text: string; isError?: boolean } {
  const ok = (v: unknown) => ({ text: JSON.stringify(v) });
  const err = (text: string) => ({ text, isError: true });
  const s = (k: string) => (typeof args[k] === "string" ? (args[k] as string) : "");
  switch (args["action"]) {
    case "claim": return ok(claimWake(agentId, cfg, now, { busyChats: Array.isArray(args["busy_chats"]) ? args["busy_chats"].map(String) : [], ...whereabouts(args["world"]), ...hostOf(args["host"]) }));
    case "contact": return ok({ recorded: recordContact(agentId, cfg, { kind: s("kind"), from: s("from"), chat: s("chat"), count: args["count"], ...(args["messages"] === undefined ? {} : { messages: args["messages"] }) } as ContactAlert, now) });
    case "talk": return ok({ noticed: noticeTalk(agentId, cfg, { who: s("who"), ...(s("they") ? { they: s("they") } : {}), ...(s("me") ? { me: s("me") } : {}), ...(s("id") ? { id: s("id") } : {}) }, now) });
    case "felt": return ok({ felt: feltMoment(agentId, cfg, { who: s("who"), what: s("kind") as Moment, ...(s("id") ? { id: s("id") } : {}) }, now) });
    case "posted": return ok({ noticed: posted(agentId, cfg, { id: s("id"), text: s("text"), ...(typeof args["at"] === "number" ? { at: args["at"] } : {}), gone: args["gone"] === true }, now) });
    case "finish": {
      if (typeof args["ok"] !== "boolean") return err("ok (true or false) is required");
      const r = finishWake(agentId, cfg, s("wake_id"), { ok: args["ok"], text: s("text"), ...(s("error") ? { error: s("error") } : {}), interrupted: args["interrupted"] === true, did: args["did"] === true, unfinished: args["unfinished"] === true }, now);
      return r.ok ? ok(r) : err(r.error!);
    }
    case "signal": return ok({ matched: signalWake(agentId, cfg, s("event"), now) });
    case "left_off": {
      const session = s("session");
      if (args["read"] === true) {
        const how = { session, fresh: args["fresh"] === true, private: args["private"] === true };
        // First: it goes by when they were last up, and the block itself is what counts as being up.
        const known = buildEveryday(agentId, cfg, { ...how, text: s("about"), ...whereabouts(args["world"]), ...(args["news"] === undefined ? {} : { news: readSenses({ news: args["news"] })?.news ?? [] }) }, now), left = buildLeftOff(agentId, cfg, how, now);
        return ok({ text: [known, left].filter(Boolean).join("\n\n") });
      }
      return ok({ saved: saveLeftOff(agentId, cfg, { session, text: s("text"), done: args["done"] === true }, now) });
    }
    case "basics": return ok({ text: brainBasics(agentId, cfg, now) });
    case "know": return ok({ learned: learn(agentId, cfg, args["items"], now) });
    case "together_out": return ok({ messages: takeOut(agentId, cfg) });
    case "together_sent": sentOut(agentId, cfg, Array.isArray(args["ids"]) ? args["ids"].map(String) : [], args["lost"] === true, now); return ok({ ok: true });
    case "together_in": return ok({ delivered: deliverIn(agentId, cfg, (args["message"] ?? null) as MeetIn, now) });
    case "moves": return ok({ moves: movesOf(agentId, cfg) });
    case "move_keep": return ok(keepMove(agentId, cfg, { name: s("name"), like: s("like"), steps: stepsOf(args["steps"]) }, now));
    case "move_drop": return ok({ known: dropMove(agentId, cfg, s("name")) });
    case "move_used": return ok({ known: usedMove(agentId, cfg, s("name"), now) });
    case "see": { const v = args["view"] as View | undefined; if (!Array.isArray(v?.grey) || v.grey.length !== SIGHT_W * SIGHT_H || !v.grey.every((x) => typeof x === "number" && x >= 0 && x <= 255)) return err(`see needs view.grey: ${SIGHT_W * SIGHT_H} numbers from 0 to 255 (${SIGHT_W} x ${SIGHT_H}, row by row)`); return ok(see(agentId, cfg, { grey: v.grey, ...(typeof v.place === "string" ? { place: v.place } : {}), moving: v.moving === true, blocked: v.blocked === true }, now) ?? { off: true }); }
    case "sight_keep": return ok(keepSight(agentId, cfg, (args["sight"] ?? {}) as SightInput, now));
    case "look_for": return ok({ found: lookFor(agentId, cfg, typeof args["about"] === "string" ? args["about"] : "") });
    case "sights": return ok({ sights: sightsOf(agentId, cfg, { ...(typeof args["about"] === "string" ? { about: args["about"] } : {}) }), inFront: inFront(agentId, cfg, now) });
    case "intent": return ok({ intent: intentOf(agentId, cfg) });
    case "intent_keep": return ok({ ok: keepIntent(agentId, cfg, (args["intent"] ?? null) as Intent | null) });
    case "habits": return ok({ habits: habitsOf(agentId, cfg) });
    case "practise": { const p = (args["practice"] ?? {}) as Record<string, unknown>; return ok({ ok: practiseAct(agentId, cfg, { id: typeof p["id"] === "string" ? p["id"].slice(0, 310) : "", ok: p["ok"] === true, ...(typeof p["what"] === "string" ? { what: p["what"] } : {}) }, now) }); }
    case "say": return ok({ said: sayVerb(agentId, cfg, s("text"), now) });
    case "hear": return ok({ heard: hearMeanwhile(agentId, cfg, readWhereabouts(args["world"]), now) });
    case "tool_used": return ok({ ok: practiseTool(agentId, cfg, s("name"), now) });
    case "stop": pauseWakes(agentId, s("reason") || "stopped", now); return ok({ paused: true });
    case "start": resumeWakes(agentId); return ok({ paused: false });
    case "status": { const st = wakeStatus(agentId, cfg, now); return st ? ok(st) : err(INNER_OFF); }
    default: return err("action must be claim, finish, contact, talk, felt, posted, signal, left_off, basics, know, together_out, together_sent, together_in, moves, move_keep, move_drop, move_used, intent, intent_keep, habits, practise, tool_used, say, hear, see, sight_keep, sights, look_for, stop, start or status");
  }
}

const thing = (v: unknown) => { const o = v as { id?: unknown; what?: unknown } | null | undefined; return o && typeof o === "object" && typeof o.id === "string" && o.id && typeof o.what === "string" && o.what ? { id: o.id.slice(0, 100), what: o.what.slice(0, 500) } : undefined; };
/** Whereabouts from outside: only the fields it has, each one checked. */
export function readWhereabouts(v: unknown): Whereabouts | undefined {
  const o = v as Record<string, unknown> | null | undefined;
  if (!o || typeof o !== "object" || typeof o["place"] !== "string") return undefined;
  const unfinished = thing(o["unfinished"]), finished = thing(o["finished"]), senses = readSenses(o["senses"]), heard = readSaidTo(o["heard"]), differently = (o["finished"] as { ok?: unknown } | null | undefined)?.ok === false, saw = thing(o["saw"]), pic = (o["saw"] as { picture?: unknown } | undefined)?.picture;
  return { place: o["place"].slice(0, 100), moving: o["moving"] === true, ...(o["busy"] === true ? { busy: true } : {}), places: Array.isArray(o["places"]) ? o["places"].filter((p): p is string => typeof p === "string").slice(0, 500) : [], ...(unfinished ? { unfinished } : {}), ...(finished ? { finished: differently ? { ...finished, ok: false } : finished } : {}), ...(senses ? { senses } : {}), ...(heard.length ? { heard } : {}), ...(saw ? { saw: { ...saw, ...(typeof pic === "string" && pic ? { picture: pic.slice(0, 500) } : {}) } } : {}) };
}
const whereabouts = (v: unknown) => { const world = readWhereabouts(v); return world ? { world } : {}; };
const hostOf = (v: unknown) => { const h = v as { id?: unknown; run?: unknown } | null | undefined; return h && typeof h === "object" && typeof h.id === "string" && h.id && typeof h.run === "string" && h.run ? { host: { id: h.id.slice(0, 200), run: h.run.slice(0, 100) } } : {}; };
const stepsOf = (v: unknown): MoveStep[] => (Array.isArray(v) && JSON.stringify(v).length < 20_000 ? (v as MoveStep[]) : []);
