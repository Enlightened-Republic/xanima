/**
 * Inner life, a move made up in plain words.
 *
 *   "make up a dance called rain dance: arms up, then spin, then arms out and head back"
 *   "make up a move: left arm up, then jump"     done once, without a name
 *   "call that sun jump"                          and now it is kept
 *   "forget my rain dance"
 *
 * "then" starts the next step, "and" or a comma is at the same time. A step takes a second, or "for 2 seconds",
 * "slowly", "quickly". "then all of it again" does the whole of it once more. What comes out is the same
 * move as in inner-moves.ts, so it is checked against the body the same way and reaches nothing else.
 */
import { moveKey, describeBody, type Body } from "./inner-moves.js";

export type MoveWords = { do: "new"; name: string; words: string } | { do: "name"; name: string } | { do: "forget"; name: string } | { do: "unclear"; why: string };
const KIND = "(?:move|dance|emote|gesture|trick|pose|stretch|bow|walk)";
const NEW = new RegExp(`^(?:make up|invent|create|come up with) (?:(?:a|an|my|some|another) )?(?:own )?(?:new )?${KIND}s?\\b(.*)$`, "i");
const NAME = new RegExp(`^(?:call|name|keep|save|remember) (?:that|this|it)(?: ${KIND})?(?: as)? (?:my |the )?(.+)$`, "i");
const unquote = (s: string) => s.replace(/^[\s"'“”‘’]+|[\s"'“”‘’.!]+$/g, "");

/** Is this about a move of their own? Changes nothing. "name" and "forget" only mean something when there is such a move. */
export function readMoveWords(text: string): MoveWords | null {
  const t = String(text ?? "").replace(/\s+/g, " ").trim(), n = NEW.exec(t);
  if (n) {
    const i = n[1]!.indexOf(":"), name = unquote(n[1]!.slice(0, i < 0 ? undefined : i).replace(/^[\s,]*(?:called|named)?\s+/i, "")), words = i < 0 ? "" : n[1]!.slice(i + 1).trim();
    return words ? { do: "new", name, words } : { do: "unclear", why: `say how it goes, such as "make up a dance called ${name || "rain dance"}: arms up, then spin"` };
  }
  const k = NAME.exec(t), f = /^forget (?:my |the |that )?(.+)$/i.exec(t);
  return k ? { do: "name", name: unquote(k[1]!) } : f ? { do: "forget", name: unquote(f[1]!) } : null;
}

const COUNT: Record<string, number> = { once: 1, twice: 2, two: 2, three: 3, four: 4, five: 5 };
const AGAIN = /^(?:and )?(?:then )?(?:(?:do )?(?:all (?:of )?(?:it|that)|the whole thing|it all|that all)(?: again)?|repeat(?: (?:it|that|all of it|all of that))?|again)(?: (once|twice|(?:two|three|four|five|\d) times))?(?: more)?$/i;
const FILLER = new Set("your my the both put hold keep raise lift move turn with go goes it is are to a an degrees degree at".split(" "));

/** The steps in those words, for `checkMove`. The error says what this body has. */
export function moveSteps(words: string, body: Body): { steps: Array<Record<string, unknown>> } | { error: string } {
  const drawn = Object.entries(body).find(([, p]) => p.drawn)?.[0];
  // Words for no part in particular go to the whole body, where it takes any. One arm is not the place for them.
  const free = Object.entries(body).find(([n, p]) => p.free && moveKey(n) === "whole body")?.[0];
  // "arms" is every arm, so it can be named too.
  const names = [...new Set(Object.keys(body).flatMap((n) => { const k = moveKey(n), last = k.split(" ").at(-1)!; return [k, `${last}s`]; }))].sort((a, b) => b.length - a.length);
  const steps: Array<Record<string, unknown>> = [];
  for (const raw of words.split(/\s*[,;]?\s*\band then\b\s*|\s*[,;]?\s*\bthen\b\s*|\s*;\s*/i).map((s) => s.replace(/^[\s,]+|[\s,.!]+$/g, "")).filter(Boolean)) {
    const again = AGAIN.exec(raw);
    if (again) {
      const c = again[1]?.toLowerCase().split(" ")[0], n = c ? COUNT[c] ?? Number(c) : 1, whole = steps.map((s) => ({ ...s }));
      if (!whole.length || whole.length * (n + 1) > 60) return { error: "there is nothing to do again there, or too much of it" };
      for (let i = 0; i < n; i++) steps.push(...whole.map((s) => ({ ...s })));
      continue;
    }
    let s = raw, secs = 1;
    const f = /\s*\bfor (half a|a|an|one|two|three|four|five|\d+(?:\.\d+)?) ?(?:seconds?|secs?|s|moment)\b/i.exec(s), slow = /\s*\b(?:very )?(slowly|slow|quickly|quick|fast)\b/i.exec(s);
    if (f) { const w = f[1]!.toLowerCase(); secs = w === "half a" ? 0.5 : /^(?:an?|one)$/.test(w) ? 1 : COUNT[w] ?? Number(w); s = s.replace(f[0], ""); }
    else if (slow) { secs = /^slow/i.test(slow[1]!) ? 2 : 0.4; s = s.replace(slow[0], ""); }
    s = s.replace(/^[\s,]+|[\s,]+$/g, "");
    let step: Record<string, unknown> = { for: secs };
    if (drawn) step[drawn] = s;
    else for (const chunk of s.split(/\s*,\s*(?:and\s+)?|\s+and\s+|\s+with\s+/i).filter(Boolean)) {
      const k = ` ${moveKey(chunk)} `, part = names.find((n) => k.includes(` ${n} `)), left = (part ? k.replace(` ${part} `, " ") : k).trim().split(" ").filter((w) => !FILLER.has(w)).join(" ");
      if (part) {
        const deg = /(-?\d+(?:\.\d+)?)\s*(?:°|degrees?)?/i.exec(chunk), axes = Object.entries(body).filter(([n]) => moveKey(n) === part || `${moveKey(n).split(" ").at(-1)}s` === part).flatMap(([, p]) => Object.keys(p.turns ?? {}));
        const axis = deg ? axes.find((a) => ` ${moveKey(chunk)} `.includes(` ${moveKey(a)} `)) ?? (new Set(axes).size === 1 ? axes[0] : undefined) : undefined;
        // "left arm in circles" is no pose. A part that takes any words gets them. Else the whole body gets the step as it was said.
        const those = Object.entries(body).filter(([n]) => moveKey(n) === part || `${moveKey(n).split(" ").at(-1)}s` === part).map(([, p]) => p);
        if (!(deg && axis) && !those.some((p) => (p.poses ?? []).some((x) => moveKey(x) === left))) {
          const after = new RegExp(`^(?:(?:put|hold|keep|your|my|the|both)\\s+)*${part.split(" ").join("[^\\p{L}\\p{N}]+")}\\s+(.+)$`, "iu").exec(chunk)?.[1];
          if (those.every((p) => p.free)) { step[part] = after ?? chunk; continue; }
          if (free) { step = { [free]: s, for: secs }; break; }
        }
        const before = step[part];
        step[part] = deg && axis ? { ...(before && typeof before === "object" ? before : {}), [axis]: Number(deg[1]) } : left || "?";
        continue;
      }
      // No part named: "spin" is whatever part of the body can spin.
      const own = Object.entries(body).find(([, p]) => (p.poses ?? []).some((x) => [moveKey(chunk), left].includes(moveKey(x))));
      if (!own && free) { step = { [free]: s, for: secs }; break; }
      if (!own) return { error: `nothing in this body does "${chunk.slice(0, 40)}". It has: ${describeBody(body)}` };
      step[own[0]] = own[1].poses!.find((x) => [moveKey(chunk), left].includes(moveKey(x)))!;
    }
    steps.push(step);
  }
  return steps.length ? { steps } : { error: "say how it goes, such as \"arms up, then arms down\"" };
}
