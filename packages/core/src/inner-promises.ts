/**
 * Inner life, promises that keep themselves.
 *
 * "I'll bring your record back tomorrow" is a promise the moment it is said. A person doesn't file
 * it: it stays with them, and it is off their mind once they have done it. This reads the end of
 * a turn and does both. A promise becomes a commitment (plans.ts), and "I brought Tripp the record"
 * closes it. No model call.
 *
 *   - Only the agent's own words. Quotes are cut out before this sees them (`ownWords`).
 *   - "I'll check that now" is telling what they are doing, not a promise. A sentence counts when
 *     it says when, says "I promise", takes on what was asked ("I'll do it"), or is for someone.
 *     Missing one is better than holding someone to what they never said.
 *   - Only promises that were noticed here are closed or let go by themselves. What the agent wrote
 *     down with `brain_commit` stays until the agent says so.
 *   - One nobody came back to fades after two weeks, as small promises do.
 */
import { getDb } from "./db.js";
import { createCommitment, listCommitments, updateCommitment, SAID_COMMITMENT, type CommitmentView } from "./plans.js";
import { sentencesOf } from "./continuity-util.js";
import { REPORTED, tokenSet } from "./decisions.js";

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const SAID = SAID_COMMITMENT;
const MAX_PER_TURN = 2, MAX_OPEN = 30, FADES = 14 * DAY;

// ─── when ────────────────────────────────────────────────────────────────────

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const WHEN = new RegExp(String.raw`\b(?:(?:by |before |on |until |first thing |later )?(?:this |next )?(?:(${DAYS.join("|")})|(tomorrow)|(tonight|today|this evening|this afternoon)|(weekend|week))(?: (?:morning|afternoon|evening|night))?|in (?:(\d{1,3})|an?|a couple of|a few) (minutes?|hours?|days?|weeks?)|(later))\b`, "i");
const endOfDay = (t: number, days = 0) => { const d = new Date(t); d.setDate(d.getDate() + days); d.setHours(23, 59, 0, 0); return d.getTime(); };
/** The time a sentence names, as the last moment that still keeps the promise. The host's local time. "Later" has none. */
export function whenIn(sentence: string, now: number): { at: number | null; words: string } | null {
  const m = WHEN.exec(sentence);
  if (!m) return null;
  const words = m[0].trim(), today = new Date(now).getDay(), ahead = (day: number) => (day - today + 7) % 7 || 7;
  if (m[1]) return { at: endOfDay(now, ahead(DAYS.indexOf(m[1].toLowerCase()))), words };
  if (m[2]) return { at: endOfDay(now, 1), words };
  if (m[3]) return { at: endOfDay(now), words };
  if (m[4]) return m[4].toLowerCase() === "weekend" ? { at: endOfDay(now, today === 0 ? 0 : 7 - today), words } : /next week/i.test(words) ? { at: endOfDay(now, 7), words } : /this week/i.test(words) ? { at: endOfDay(now, today === 0 ? 0 : 7 - today), words } : null;
  if (m[6]) {
    const n = m[5] ? Number(m[5]) : /few/i.test(words) ? 3 : /couple/i.test(words) ? 2 : 1, u = m[6][0]!.toLowerCase();
    return { at: now + n * (u === "m" ? MIN : u === "h" ? HOUR : u === "d" ? DAY : 7 * DAY), words };
  }
  return { at: null, words };
}

// ─── reading ─────────────────────────────────────────────────────────────────

const LEAD = String.raw`(?:(?:ok|okay|sure|yes|yeah|yep|deal|alright|absolutely|of course|no problem|got it|and|but|then|so|anyway|sorry|oh)\b[\s,.!:-]*)*`;
const PROMISE = new RegExp(String.raw`^${LEAD}(?:(I promise(?: you)?,?(?: that)?|you have my word,?(?: that)?)\s+)?(?:(?:I['’]ll|I will)\s+|(?<=promise(?: you)?,? )to\s+)(?:also |definitely |make sure to |be sure to )?(.{2,200})$`, "i");
const MAYBE = /\b(?:if|unless|maybe|perhaps|might|probably|try|not|never|no longer|won['’]t|can['’]t|either|or)\b/i;
/** After "I'll": not something one does for someone. */
const NOT_A_DEED = /^(?:be|let|say|admit|have|need|miss|see|wait|assume|pass|bet|stay|think|leave it|take (?:it|that) (?:as|from)|just|go with|always|know|remember (?:this|that)|call it|give (?:you|it) that|live|sit|stick|settle)\b/i;
const RIGHT_NOW = /\b(?:now|right away|first|quickly|real quick|in a (?:sec|second|moment|minute)|here)\b/i;
const FOR_SOMEONE = /\b(?:you|your|yours)\b|^(?:bring|give|send|show|tell|help|return|lend|write|text|call|teach|fix|make|bake|build|paint|get)\s+(?:for\s+|to\s+)?(?:\p{Lu}\p{L}+|him|her|them|everyone)|\b(?:for|to|with)\s+(?:\p{Lu}\p{L}+|him|her|them|everyone)\b/u;
const THAT = /^(?:do|handle|take care of|get|finish|sort|sort out|look into|get to|get on|see to|fix|make)\s+(?:it|that|this|so)(?:\s+(?:done|sorted|for you|then))*$/i;

export interface SaidPromise { what: string; due: number | null; /** They took on what was just asked, without naming it. */ asked: boolean }
/** The promises in what an agent said. `ownWords` must have been over the text already. */
export function promisesIn(text: string, now: number): SaidPromise[] {
  const out: SaidPromise[] = [];
  for (const s of sentencesOf(text)) {
    if (out.length >= MAX_PER_TURN) break;
    if (s.endsWith("?") || s.includes("[quote]") || REPORTED.test(s.replace(/\btell\b/gi, ""))) continue;
    const m = PROMISE.exec(s);
    if (!m) continue;
    const rest = m[2]!.replace(/[\s.!,;:…]+$/, "").replace(/\s*(?:,|\s-\s|—|;)\s*(?:I promise|promise|okay|ok|you have my word)$/i, "");
    const sworn = !!m[1] || /\bpromise\b/i.test(s), when = whenIn(rest, now);
    if (MAYBE.test(rest) || NOT_A_DEED.test(rest)) continue;
    const bare = (when ? rest.replace(when.words, "") : rest).replace(/\s+/g, " ").replace(/[\s,]+$/, "").trim(), asked = THAT.test(bare);
    if (!sworn && !when && RIGHT_NOW.test(rest)) continue;
    if (!sworn && !when && !asked && !FOR_SOMEONE.test(rest)) continue;
    if (bare.length < 3) continue;
    out.push({ what: bare.slice(0, 200), due: when?.at ?? null, asked });
  }
  return out;
}

const PAST: Record<string, string> = { did: "do", brought: "bring", gave: "give", sent: "send", made: "make", built: "build", wrote: "write", told: "tell", got: "get", took: "take", found: "find", went: "go", met: "meet", bought: "buy", sold: "sell", taught: "teach", lent: "lend", put: "put", read: "read", cut: "cut", drew: "draw", sang: "sing", planted: "plant", baked: "bake", left: "leave", showed: "show", paid: "pay", kept: "keep", spoke: "speak", swept: "sweep", hung: "hang", returned: "return", ate: "eat", drove: "drive", caught: "catch", fed: "feed", set: "set", done: "do", written: "write", given: "give", taken: "take", drawn: "draw", shown: "show" };
const root = (w: string) => { const b = PAST[w] ?? w; return b.length <= 3 ? b : b.replace(/(?:ies|ied)$/, "y").replace(/([b-df-hj-np-tv-z])\1(?:ed|ing)$/, "$1").replace(/(?:ing|ed|es|s|e)$/, ""); };
const SMALL = new Set("i you your yours it its my me mine him her his them their back up over by the to for of at in on and just finally all then now today tomorrow tonight later this that some get do make".split(" "));
const about = (s: string) => new Set([...tokenSet(s)].filter((w) => !SMALL.has(w)).map(root).filter((w) => !SMALL.has(w)));
const DEED = /^(?:(?:ok|okay|there|and|so|then|well|also|oh|yes|hey|today|this morning|earlier|finally)\b[\s,.!:-]*)*(?:(?:I|we)(?:['’]ve| have)?\s+(?:(?:just|finally|also|already|even|then)\s+)*([\p{L}]+)|(shipped|finished|sent|delivered|fixed|done|painted|returned)\b)/iu;
const NOT_DONE = /\b(?:not|never|n['’]t|almost|nearly|half(?:way)?|started|began|tried|wanted|forgot|need(?:ed)? to|have to|should|will|['’]ll|going to|still)\b|n['’]t\b/i;
/** What they say they did, one sentence each. */
export function deedsIn(text: string): string[] {
  return sentencesOf(text).filter((s) => {
    if (s.endsWith("?") || s.includes("[quote]") || NOT_DONE.test(s)) return false;
    const m = DEED.exec(s), v = m?.[1]?.toLowerCase();
    return !!m && (!!m[2] || (!!v && (v in PAST || (/ed$/.test(v) && !/^(?:need|feed|seed|bleed|speed|loved|liked|hoped|missed|wondered|noticed|supposed|used)$/.test(v)))));
  });
}

// ─── keeping ─────────────────────────────────────────────────────────────────

const quoted = (s: string) => `"${s.replace(/[\s\u0000-\u001f]+/g, " ").replace(/["“”„]/g, "'").trim().slice(0, 120)}"`;
/** Promises noticed in what they said, that are still open. */
export function saidPromises(agentId: string, now = Date.now()): CommitmentView[] {
  const said = new Set((getDb(agentId).prepare("SELECT n.id FROM nodes n JOIN commitments c ON c.node_id = n.id WHERE c.status = 'open' AND n.source = ?").all(SAID) as Array<{ id: string }>).map((r) => r.id));
  return said.size ? listCommitments(agentId, { status: "open", now }).filter((c) => said.has(c.node_id)) : [];
}
const share = (a: Set<string>, b: Set<string>) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n; };

export interface PromiseInput { /** The agent's own words of this turn. */ text: string; /** Who heard it. */ to: string; /** What was asked of them just before. Only used, quoted, when they said no more than "I'll do it". */ asked?: string }
/** A turn has ended: keep what was promised in it, and close what they say they have done. */
export function noticePromises(agentId: string, input: PromiseInput, now = Date.now()): { made: string[]; kept: string[]; faded: string[] } {
  const out = { made: [] as string[], kept: [] as string[], faded: [] as string[] };
  let open = saidPromises(agentId, now);
  for (const p of open) if (now - Math.max(p.updated_at, p.due_at ?? 0) > FADES) { updateCommitment(agentId, p.node_id, { action: "drop", reason: "it faded", now }); out.faded.push(p.title); }
  if (out.faded.length) open = saidPromises(agentId, now);
  for (const deed of deedsIn(input.text)) {
    const d = about(deed);
    const fits = open.map((p) => { const w = about(p.title), n = share(w, d); return { p, n, part: w.size ? n / w.size : 0 }; }).filter((x) => x.n >= 2 && x.part >= 0.6).sort((a, b) => b.part - a.part || b.n - a.n);
    // Two that fit equally well: it can't be told which one they mean, so neither is closed.
    if (!fits[0] || (fits[1] && fits[1].part === fits[0].part && fits[1].n === fits[0].n)) continue;
    const { p } = fits[0];
    updateCommitment(agentId, p.node_id, { action: "done", now });
    out.kept.push(p.title);
    open = open.filter((x) => x !== p);
  }
  const all = listCommitments(agentId, { status: "open", now });
  for (const p of promisesIn(input.text, now)) {
    if (open.length + out.made.length >= MAX_OPEN) break;
    if (p.asked && !input.asked?.trim()) continue; // "I'll do it", and nothing says what
    const title = p.asked ? `${p.what} (asked: ${quoted(input.asked!)})` : p.what, w = about(title);
    const same = all.find((c) => { const o = about(c.title), n = share(w, o); return n > 0 && n / Math.max(w.size, o.size) >= 0.8; });
    if (same) { // said again: it is fresh, and a time that was named counts
      if (saidAs(agentId, same.node_id)) updateCommitment(agentId, same.node_id, { action: "update", ...(p.due ? { due: p.due } : {}), now });
      continue;
    }
    const r = createCommitment(agentId, { title, to: input.to, ...(p.due ? { due: p.due } : {}), now });
    if (!r.ok) continue;
    getDb(agentId).prepare("UPDATE nodes SET source = ? WHERE id = ?").run(SAID, r.commitment!.node_id);
    all.push(r.commitment!);
    out.made.push(title);
  }
  return out;
}
const saidAs = (agentId: string, id: string) => (getDb(agentId).prepare("SELECT source FROM nodes WHERE id = ?").get(id) as { source: string } | undefined)?.source === SAID;
