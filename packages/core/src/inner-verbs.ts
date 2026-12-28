/**
 * Inner life, small verbs: the things a person does in their head or with a word, said the plain way.
 *
 *   "remind me in two hours to check the bread"      a wake note
 *   "remind me when Wren's awake to ask about lunch"
 *   "invite Wren and Tripp to a film at 7"           an invitation
 *   "say yes to Wren"                                an answer to one that is waiting
 *
 * No id, no date to work out. A host with a world (`world`) tries `sayVerb` before it gives the words to
 * the world: null means it was none of these. Only an invitation that is really waiting makes "say yes to Wren" an
 * answer, so otherwise it is just something they say. Times are on this computer's clock.
 */
import { parseEvery, type WakeNoteInput } from "./inner-notes.js";
import type { InviteInput } from "./inner-together.js";

export type Verb =
  | { do: "remind"; note: WakeNoteInput; when: string }
  | { do: "invite"; ask: InviteInput; when: string }
  | { do: "answer"; yes: boolean; who: string; note?: string }
  | { do: "unclear"; why: string };

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
type When = { at?: number; on?: string; every?: string; text: string };

const NUMBER: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, "half a": 0.5, "half an": 0.5, "a few": 3, "a couple of": 2, "a couple": 2 };
const UNIT: Record<string, number> = { minute: MIN, min: MIN, hour: HOUR, hr: HOUR, h: HOUR, day: DAY, week: 7 * DAY };
/** Hours for a part of the day that was named without a time. */
const PART: Record<string, number> = { morning: 9, afternoon: 14, evening: 19, night: 21, tonight: 20 };
const DAY_WORD = "today|tonight|tomorrow|this (?:morning|afternoon|evening)|tomorrow (?:morning|afternoon|evening|night)", CLOCK = "noon|midnight|\\d{1,2}(?::\\d{2})?\\s*(?:am|pm|a\\.m\\.?|p\\.m\\.?)?";
const IN = new RegExp(`^in (${Object.keys(NUMBER).sort((a, b) => b.length - a.length).join("|")}|\\d+(?:\\.\\d+)?) ?(minute|min|hour|hr|h|day|week)s?$`, "i");
const DAY_FIRST = new RegExp(`^(${DAY_WORD})(?:,? (?:at |around |by )?(${CLOCK}))?$`, "i"), TIME_FIRST = new RegExp(`^(at |around |by )?(${CLOCK})(?: (${DAY_WORD}))?$`, "i");
const EVENT = /^(when|whenever|every time|each time|once|as soon as|next time) (\S.+)$/i;
/** However they say it, the event has one name: what a host reports when someone turns up after a while. */
const HERE_AGAIN = /^(.+?)(?:['’]s| is| gets| wakes| comes)(?: finally)? (?:awake|up|back|around|online)$/i;

const clockText = (t: number, now: number) => {
  const d = new Date(t), days = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / DAY), h = `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  return days === 0 ? `at ${h}` : days === 1 ? `tomorrow at ${h}` : `in ${days} days, at ${h}`;
};
function onClock(day: string, clock: string, now: number): number | null {
  const later = /^tomorrow/.test(day) ? 1 : 0, part = /(morning|afternoon|evening|night|tonight)/.exec(day)?.[1], d = (h: number, m: number, days = later) => { const x = new Date(now); x.setDate(x.getDate() + days); x.setHours(h, m, 0, 0); return x.getTime(); };
  if (!clock) return day === "today" ? null : d(part ? PART[part]! : 9, 0);
  if (clock === "noon") return d(12, 0, day || d(12, 0) > now ? later : 1);
  if (clock === "midnight") return d(24, 0);
  const c = /^(\d{1,2})(?::(\d{2}))?\s*([ap])?/.exec(clock)!, m = Number(c[2] ?? 0);
  let h = Number(c[1]);
  if (h > 23 || m > 59 || (c[3] && (h < 1 || h > 12))) return null;
  if (c[3]) h = (h % 12) + (c[3] === "p" ? 12 : 0);
  // "at 7" with nothing else is the next seven o'clock there is. Another day it is the one people are up for.
  else if (h >= 1 && h <= 12 && c[1]!.length < 3 && !/^0/.test(c[1]!)) {
    if (part) h = part === "morning" ? h % 12 : (h % 12) + 12;
    else if (later) h = h < 7 ? h + 12 : h;
    else return [d(h % 12, m, 0), d((h % 12) + 12, m, 0), ...(day ? [] : [d(h % 12, m, 1)])].find((t) => t > now) ?? null;
  }
  const t = d(h, m);
  return t <= now && !day ? d(h, m, 1) : t;
}
/** The whole of `s` says when, or null. */
function readWhen(s: string, now: number): When | null {
  const t = s.trim().replace(/^[,;\s]+|[,;.!\s]+$/g, "").replace(/\s+/g, " "), low = t.toLowerCase();
  const i = IN.exec(low);
  if (i) { const ms = (NUMBER[i[1]!] ?? Number(i[1])) * UNIT[i[2]!]!; return ms > 0 ? { at: now + ms, text: low } : null; }
  const e = EVENT.exec(t);
  if (e) { const who = HERE_AGAIN.exec(e[2]!), on = who ? `${who[1]} is back` : e[2]!, each = /^(?:whenever|every|each)/i.test(e[1]!); return { on, ...(each ? { every: "time" } : {}), text: `${each ? "every time" : "when"} ${on}` }; }
  const ev = /^every (.+?)(?: (at .+))?$/.exec(low);
  if (ev) {
    const every = parseEvery(ev[1]), first = ev[2] ? readWhen(ev[2], now)?.at : every ? now + every.n * UNIT[every.unit]! : undefined;
    return every && every.unit !== "time" && first ? { at: first, every: ev[1]!, text: `every ${ev[1]}, first ${clockText(first, now)}` } : null;
  }
  const a = DAY_FIRST.exec(low), b = a ? null : TIME_FIRST.exec(low);
  // A bare number is only a time with "at" before it, or with a day or am/pm after it.
  if (!a && !(b && (b[1] || b[3] || /[apn]/.test(b[2]!) || b[2]!.includes(":")))) return null;
  const at = onClock((a ? a[1] : b![3]) ?? "", ((a ? a[2] : b![2]) ?? "").trim(), now);
  return at === null ? null : { at, text: clockText(at, now) };
}
/** Find when in a sentence, at its start or its end, and what is left without it. */
function takeWhen(s: string, now: number): { when: When | null; rest: string } {
  const w = s.trim().split(/\s+/);
  // "when Wren's awake to ask ..." and "when Wren's awake, ask ...": the event ends at the first "to" or comma.
  const front = /^((?:when|whenever|every time|each time|once|as soon as|next time) .+?)(?:,\s*|\s+to\s+)(.+)$/i.exec(s.trim());
  if (front) return { when: readWhen(front[1]!, now), rest: front[2]! };
  for (let n = Math.min(w.length, 8); n > 0; n--) {
    const head = w.slice(0, n).join(" ");
    if (!EVENT.test(head)) { const when = readWhen(head, now); if (when) return { when, rest: w.slice(n).join(" ") }; }
  }
  for (let k = 1; k < w.length; k++) { const when = readWhen(w.slice(k).join(" "), now); if (when) return { when, rest: w.slice(0, k).join(" ") }; }
  return { when: null, rest: s.trim() };
}
const bare = (s: string) => s.replace(/^(?:to|that|about|for)\s+/i, "").replace(/^[\s,;:]+|[\s,;:.!]+$/g, "");

/** What small verb this is, or null when it is something else. Changes nothing. */
export function readVerb(text: string, now = Date.now()): Verb | null {
  const t = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 500);
  const r = /^(remind me|wake me(?: up)?)\b[\s,:]*(.*)$/i.exec(t);
  if (r) {
    const { when, rest } = takeWhen(r[2]!, now), what = bare(rest) || (/^wake/i.test(r[1]!) && when ? "you asked to be woken now" : "");
    if (!when) return { do: "unclear", why: `say when too, such as "remind me in two hours to ..." or "remind me when Wren's awake to ..."` };
    if (!what) return { do: "unclear", why: "say what you want to be reminded of" };
    const { text: said, ...note } = when;
    return { do: "remind", note: { what, ...note }, when: said };
  }
  const i = /^invite (.+?) (?:along to|over to|over for|to|for) (.+)$/i.exec(t);
  if (i) {
    const early = takeWhen(i[1]!, now), late = early.when ? { when: null, rest: i[2]! } : takeWhen(i[2]!, now), when = early.when ?? late.when;
    if (when?.on || when?.every) return { do: "unclear", why: "an invitation needs a time, such as \"at 7\" or \"in an hour\", or none for right now" };
    const who = early.rest.split(/\s*,\s*(?:and\s+)?|\s+and\s+/i).map((x) => x.trim()).filter(Boolean), what = bare(late.rest);
    if (!who.length || !what) return { do: "unclear", why: "say who and what, such as \"invite Wren to a film at 7\"" };
    const at = /^(.+?) (?:at|by|near|on|in) ((?:the|my|our|your) .+)$/i.exec(what), spot = /^(?:the|my|our|your) .+$/i.test(what);
    const place = at ? at[2]! : spot ? what : "";
    return { do: "invite", ask: { who, what: at || !spot ? what : `meet at ${what}`, ...(place ? { place } : {}), ...(when?.at ? { at: when.at } : {}) }, when: when?.text ?? "now" };
  }
  const a = /^(?:say|answer) (yes|no) to (.+?)(?:['’]s? (?:invite|invitation))?(?:\s*[:;,]\s*(.+))?$/i.exec(t);
  return a ? { do: "answer", yes: a[1]!.toLowerCase() === "yes", who: a[2]!.trim(), ...(a[3] ? { note: a[3].replace(/^["“]|["”]$/g, "") } : {}) } : null;
}
