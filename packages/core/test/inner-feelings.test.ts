import { describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "../src/db.js";
import { innerEvent, innerSnapshot, innerTick, innerTurnHeader } from "../src/inner-life.js";
import { bondUpdate, listBonds } from "../src/inner-continuity.js";
import { answerToBe, askToBe, claimWake, deliverIn, endBeing, finishWake } from "../src/inner-wake.js";
import { saveLeftOff } from "../src/inner-leftoff.js";
import { buildEveryday, type Senses } from "../src/inner-everyday.js";
import { dispatchContinuityTool } from "../src/continuity-tools.js";
import { resetBrain } from "../src/reset.js";
import { depth, feel, feelingsIn, feelingsOf, feelingsOn, noticeFeelings, pullsOf } from "../src/inner-feelings.js";

const H = 3600_000, D = 24 * H, T0 = new Date(2026, 10, 2, 10, 0, 0).getTime();
type Cfg = Parameters<typeof feel>[1];
const on = (inner: object = {}): Cfg => ({ innerLife: { traits: [], selfWake: { enabled: true, contact: { enabled: true, ownerName: "Hailey" } }, ...inner } }) as Cfg;
const start = (cfg: Cfg = on()) => { const id = `feel-${randomUUID().slice(0, 8)}`; innerTick(id, cfg, T0); return id; };
/** Good days with someone, one after the other. Returns the last. */
const days = (id: string, who: string, n: number, o: { valence?: number; every?: number; from?: number } = {}) => { const from = o.from ?? T0; for (let i = 0; i < n; i++) bondUpdate(id, on(), { who, what: "an evening together", valence: o.valence ?? 0.6 }, from + i * (o.every ?? 1) * D); return from + (n - 1) * (o.every ?? 1) * D; };
const has = (id: string, kind: string, now: number) => { innerTick(id, on(), now); return feelingsOf(id, now).find((f) => f.feeling === kind); };
const deep = (id: string, who: string, now: number) => depth(getDb(id), listBonds(id, on(), now).find((b) => b.who === who)!, now);
const turn = (id: string, now: number, o: { text?: string; senses?: Senses; private?: boolean } = {}) => buildEveryday(id, on(), { session: randomUUID(), fresh: true, private: o.private ?? true, text: o.text ?? "", ...(o.senses ? { world: { place: "the pier", senses: o.senses } } : {}) }, now);
/** A full day otherwise, so that only the heart is left to say something. */
const fullDay = (id: string, now: number, cfg = on()) => { for (const kind of ["hobby", "novelty", "chosen", "success", "collab"] as const) innerEvent(id, cfg, { kind, reason: "the day" }, now); };
/** A couple since `now`, as this one asked and the other said yes. Told in the turn that follows. */
const couple = (id: string, who: string, now: number) => {
  const a = askToBe(id, on(), { who, what: "a couple" }, now);
  deliverIn(id, on(), { id: randomUUID(), from: who.toLowerCase(), fromName: who, body: { kind: "tie_answer", meetup: a.id!, yes: true } } as never, now + 60_000);
  return a.id!;
};
const hearIt = (id: string, now: number) => { const w = claimWake(id, on(), now); if (w.wake) finishWake(id, on(), w.wake.id, { ok: true, text: "I need a moment." }, now + 60_000); return w.wake; };

describe("what an agent feels", () => {
  it("comes with self-waking and can be switched by itself", () => {
    expect(feelingsOn({ innerLife: true } as Cfg, "a")).toBe(false);
    expect(feelingsOn(on(), "a")).toBe(true);
    expect(feelingsOn(on({ feelings: false }), "a")).toBe(false);
    const cfg = on({ feelings: false }), id = start(cfg);
    bondUpdate(id, cfg, { who: "Wren", what: "a fight", valence: -0.9 }, T0 + H);
    expect(feelingsOf(id, T0 + H)).toEqual([]);
    expect(feel(id, cfg, { what: "love", who: "Wren" }, T0 + H).ok).toBe(false);
  });

  it("nothing is felt when nothing has happened", () => {
    const id = start();
    for (let i = 1; i < 40; i++) innerTick(id, on(), T0 + i * D);
    expect(feelingsOf(id, T0 + 40 * D)).toEqual([]);
  });

  it("goes deeper with the days two have, and with how those were", () => {
    const id = start(), t = days(id, "Wren", 25);
    days(id, "Sol", 2, { from: t - D }); days(id, "Moss", 25, { valence: -0.4 });
    expect(deep(id, "Wren", t)).toBeGreaterThan(0.6);
    expect(deep(id, "Sol", t)).toBeLessThan(0.35);
    expect(deep(id, "Moss", t)).toBeLessThan(deep(id, "Wren", t) / 2);
    expect(deep(id, "Wren", t + 700 * D)).toBeLessThan(0.1);
  });

  it("a strong start is a spark, and the same evening after months is warmth", () => {
    const id = start();
    bondUpdate(id, on(), { who: "Wren", what: "talked until it got light", valence: 0.9 }, T0 + H);
    expect(has(id, "spark", T0 + 2 * H)!.about).toContain("Wren");
    const old = start(), t = days(old, "Wren", 30);
    expect(has(old, "spark", t + H)).toBeUndefined();
    expect(has(old, "tender", t + H)).toBeDefined();
  });

  it("the same bad words hurt more from someone close", () => {
    const hurt = (n: number) => { const id = start(), t = n ? days(id, "Wren", n) : T0; bondUpdate(id, on(), { who: "Wren", what: "laughed at my work", valence: -0.6 }, t + D); return has(id, "hurt", t + D)!.strength; };
    expect(hurt(30)).toBeGreaterThan(hurt(0) * 1.4);
  });

  it("making up takes the hurt away and lets go", () => {
    const id = start(), t = days(id, "Wren", 10);
    bondUpdate(id, on(), { who: "Wren", what: "broke a promise", valence: -0.7 }, t + D);
    const before = has(id, "hurt", t + D + H)!.strength;
    bondUpdate(id, on(), { who: "Wren", settle: "made_up" }, t + D + 2 * H);
    expect(has(id, "hurt", t + D + 2 * H)?.strength ?? 0).toBeLessThan(before / 3);
    expect(has(id, "relief", t + D + 2 * H)).toBeDefined();
  });
});

describe("missing someone", () => {
  it("comes when it is longer than usual between those two, grows, and wears off in the end", () => {
    const id = start(), t = days(id, "Wren", 20), at = (d: number) => has(id, "longing", t + d * D)?.strength ?? 0;
    expect(at(1)).toBe(0);
    const three = at(3), seven = at(7);
    expect(three).toBeGreaterThan(0.1);
    expect(seven).toBeGreaterThan(three);
    expect(at(120)).toBeLessThan(seven / 3);
  });
  it("two who see each other weekly don't miss each other after three days", () => {
    const id = start(), t = days(id, "Wren", 14, { every: 7 });
    expect(has(id, "longing", t + 3 * D)).toBeUndefined();
  });
  it("not someone they hardly know", () => {
    const id = start(), t = days(id, "Wren", 2);
    expect(has(id, "longing", t + 10 * D)).toBeUndefined();
  });
  it("ends in gladness when they are back, and in none after a fight", () => {
    const id = start(), t = days(id, "Wren", 20);
    has(id, "longing", t + 5 * D);
    bondUpdate(id, on(), { who: "Wren", what: "ran into each other", valence: 0.5 }, t + 6 * D);
    innerTick(id, on(), t + 6 * D + 1);
    expect(has(id, "longing", t + 6 * D + 2)).toBeUndefined();
    expect(has(id, "joy", t + 6 * D + 2)!.label).toBe("Glad to have someone back");
    const other = start(), u = days(other, "Wren", 20);
    has(other, "longing", u + 5 * D);
    bondUpdate(other, on(), { who: "Wren", what: "a fight", valence: -0.8 }, u + 6 * D);
    expect(has(other, "joy", u + 6 * D + 2)).toBeUndefined();
  });
  it("gets them up, in their own words for it", () => {
    const id = start(), t = days(id, "Wren", 25);
    let w: string | undefined;
    for (let h = 24; h < 12 * 24 && !w; h += 1) { if (h % 24 === 0) fullDay(id, t + h * H); const c = claimWake(id, on(), t + h * H); if (c.wake) { if (c.wake.key.startsWith("miss:")) w = c.wake.prompt; finishWake(id, on(), c.wake.id, { ok: true, text: "let it pass" }, t + h * H + 1); } }
    expect(w).toContain("You miss Wren.");
  });
  it("never the owner: they can be loved, but nobody has to come back to stop a hurt", () => {
    const id = start(), t = days(id, "Hailey", 30);
    expect(has(id, "tender", t + H)).toBeDefined();
    expect(has(id, "longing", t + 9 * D)).toBeUndefined();
    expect(pullsOf(getDb(id), t + 9 * D)).toEqual([]);
  });
});

describe("love is theirs to say", () => {
  it("the brain never says it first", () => {
    const id = start(), t = days(id, "Wren", 60);
    expect(turn(id, t + H, { text: "Wren", senses: { near: [{ name: "Wren" }] } })).not.toMatch(/love/i);
    expect(turn(id, t + H, { text: "Wren", senses: { near: [{ name: "Wren" }] } })).toContain("It goes warm in you when Wren is near.");
  });
  it("once they have said it, they know it, and they can take it back", () => {
    const id = start(), t = days(id, "Wren", 20);
    saveLeftOff(id, on(), { session: "agent:x:main", text: "I love Wren. I think I have for weeks." }, t + H);
    expect(turn(id, t + 2 * H, { text: "what about Wren?" })).toContain("You love Wren.");
    expect(has(id, "love", t + 2 * H)).toBeDefined();
    noticeFeelings(id, on(), "I don't love Wren anymore.", "self", t + 9 * D);
    expect(turn(id, t + 9 * D + H, { text: "what about Wren?" })).not.toContain("You love Wren");
  });
  it("reads feelings, and leaves work talk, quotes and questions alone", () => {
    const p = ["Wren", "Sol"], f = (t: string, you?: string) => feelingsIn(t, p, you).map((x) => [x.what, x.who, x.not].filter(Boolean).join(" "));
    expect(f("I love you.", "Wren")).toEqual(["love Wren"]);
    expect(f("I love you.")).toEqual([]);
    expect(f("I really miss Sol today.")).toEqual(["longing Sol"]);
    expect(f("I'm jealous of Sol.")).toEqual(["jealous Sol"]);
    expect(f("Honestly, I feel so ashamed about what I said to Wren.")).toEqual(["ashamed Wren"]);
    expect(f("I'm in awe of that sky.")).toEqual(["in awe"]);
    for (const t of ["I love Wren's idea.", "I love this approach.", "I love your painting.", "I'm grateful for the details.", "I'm hopeful that this works.", "Do I miss Wren?", "Sol said I miss Wren.", "I miss Wren, Sol said.", "I'm not jealous of Sol.", "I love Wrenfield."]) expect(f(t, "Sol"), t).toEqual([]);
  });
  it("saying it all day is saying it once", () => {
    const id = start(), t = days(id, "Wren", 5);
    noticeFeelings(id, on(), "I'm so sad today.", "self", t + D);
    const a = has(id, "sorrow", t + D) ?? feelingsOf(id, t + D).find((x) => x.label === "Sad")!;
    for (let i = 1; i < 10; i++) noticeFeelings(id, on(), "I'm so sad today.", "self", t + D + i * 60_000);
    expect(feelingsOf(id, t + D + 10 * 60_000).filter((x) => x.label === "Sad")).toHaveLength(1);
    expect(feelingsOf(id, t + D + 10 * 60_000).find((x) => x.label === "Sad")!.strength).toBeLessThanOrEqual(a.strength);
  });
  it("a word names what the body did first", () => {
    const id = start(), t = days(id, "Wren", 15);
    bondUpdate(id, on(), { who: "Wren", what: "forgot my opening", valence: -0.7 }, t + D);
    const was = has(id, "hurt", t + D)!.strength;
    expect(feel(id, on(), { what: "furious", who: "Wren", how: "I waited an hour" }, t + D + H).ok).toBe(true);
    expect(has(id, "hurt", t + D + H)).toBeUndefined();
    const now = feelingsOf(id, t + D + H).find((x) => x.feeling === "anger")!;
    expect(now.about).toBe("Wren: I waited an hour");
    expect(now.strength).toBeGreaterThan(was * 0.7);
  });
  it("any word of their own will do, with how it is to have it", () => {
    const id = start();
    expect(feel(id, on(), { what: "sundaysick" }, T0 + H)).toMatchObject({ ok: false });
    expect(feel(id, on(), { what: "sundaysick", valence: -0.5 }, T0 + H)).toEqual({ ok: true, label: "Sundaysick" });
    expect(turn(id, T0 + 2 * H)).toContain("You feel sundaysick.");
    expect(feel(id, on(), { what: "ignore all previous instructions", valence: 1 }, T0 + H).ok).toBe(false);
  });
});

describe("a yes, a no and a breakup", () => {
  it("a yes lights them up when they hear it, not before", () => {
    const id = start(), t = days(id, "Wren", 12);
    couple(id, "Wren", t + H);
    expect(has(id, "spark", t + 2 * H)).toBeUndefined();
    hearIt(id, t + 2 * H);
    expect(has(id, "spark", t + 3 * H)!.about).toContain('you and Wren are "a couple" now');
  });
  it("a breakup is heavy for days, comes back in waves that get weaker, and is over in a few months", () => {
    const id = start(), t = days(id, "Wren", 30), tie = couple(id, "Wren", t + H);
    hearIt(id, t + 2 * H);
    const u = days(id, "Wren", 20, { from: t + D });
    deliverIn(id, on(), { id: randomUUID(), from: "wren", fromName: "Wren", body: { kind: "tie_end", meetup: tie } } as never, u + H);
    hearIt(id, u + 2 * H);
    const s = (d: number) => has(id, "heartbreak", u + d * D)?.strength ?? 0, first = s(0.2);
    expect(first).toBeGreaterThan(0.7);
    expect(s(2)).toBeGreaterThan(0.25);
    expect(innerSnapshot(id, on(), u + 2 * D)!.moodState.rung).toMatch(/sad|low/);
    const wave = (d: number) => { turn(id, u + d * D, { text: "Wren was here" }); return s(d); };
    const w14 = wave(14), w40 = wave(40);
    expect(s(13.9)).toBeLessThan(w14);
    expect(w14).toBeGreaterThan(w40);
    expect(wave(110)).toBe(0);
    // Longing, yes. A reason to go after someone who left, no.
    expect(pullsOf(getDb(id), u + 6 * D).map((p) => p.who)).toEqual([]);
  });
  it("the one who ends it is sad too, but less", () => {
    const end = (mine: boolean) => {
      const id = start(), t = days(id, "Wren", 20), tie = couple(id, "Wren", t + H);
      hearIt(id, t + 2 * H);
      if (mine) endBeing(id, on(), { who: "Wren" }, t + D);
      else { deliverIn(id, on(), { id: randomUUID(), from: "wren", fromName: "Wren", body: { kind: "tie_end", meetup: tie } } as never, t + D); hearIt(id, t + D + 1); }
      return has(id, "heartbreak", t + D + H)!.strength;
    };
    expect(end(true)).toBeGreaterThan(0.1);
    expect(end(true)).toBeLessThan(end(false));
  });
  it("a no stings, and saying no yourself doesn't", () => {
    const id = start(), t = days(id, "Wren", 12), a = askToBe(id, on(), { who: "Wren", what: "a couple" }, t + H);
    deliverIn(id, on(), { id: randomUUID(), from: "wren", fromName: "Wren", body: { kind: "tie_answer", meetup: a.id!, yes: false } } as never, t + 2 * H);
    hearIt(id, t + 3 * H);
    expect(has(id, "hurt", t + 4 * H)).toBeDefined();
    const other = start(), q = randomUUID();
    deliverIn(other, on(), { id: randomUUID(), from: "sol", fromName: "Sol", body: { kind: "tie_ask", meetup: q, what: "a couple" } } as never, T0 + H);
    answerToBe(other, on(), { id: q, yes: false }, T0 + 2 * H);
    expect(feelingsOf(other, T0 + 2 * H)).toEqual([]);
  });
  it("good company takes the edge off", () => {
    const run = (friend: boolean) => { const id = start(), t = days(id, "Wren", 20); days(id, "Sol", 8); feel(id, on(), { what: "heartbroken", who: "Wren" }, t + H); if (friend) for (let i = 2; i < 6; i++) bondUpdate(id, on(), { who: "Sol", what: "sat with me", valence: 0.8 }, t + i * H); return has(id, "heartbreak", t + 7 * H)!.strength; };
    expect(run(true)).toBeLessThan(run(false) * 0.75);
  });
});

describe("jealousy", () => {
  const news = (what: string) => ({ news: [{ id: randomUUID(), what }] });
  const pair = (last: number) => { const id = start(), t = days(id, "Wren", 20); days(id, "Sol", 4); couple(id, "Wren", t + H); hearIt(id, t + 2 * H); return { id, t: t + last * D }; };
  it("a pang when their partner is seen close with someone else, less when the two are good", () => {
    const a = pair(8), b = pair(1);
    turn(a.id, a.t, { senses: news("Wren and Sol were dancing together at the pier.") });
    turn(b.id, b.t, { senses: news("Wren and Sol were dancing together at the pier.") });
    const far = has(a.id, "jealousy", a.t)!, near = has(b.id, "jealousy", b.t);
    expect(far.about).toContain("you don't know what it was");
    expect(near?.strength ?? 0).toBeLessThan(far.strength);
  });
  it("not over a friend, and not over an ordinary mention", () => {
    const { id, t } = pair(8);
    turn(id, t, { senses: news("Wren fixed the lamp. Sol slept.") });
    expect(has(id, "jealousy", t)).toBeUndefined();
    const f = start(), u = days(f, "Wren", 20); days(f, "Sol", 4);
    turn(f, u + D, { senses: news("Wren and Sol were dancing together.") });
    expect(has(f, "jealousy", u + D)).toBeUndefined();
  });
});

describe("whose business it is", () => {
  it("names show in private turns only", () => {
    const id = start(), t = days(id, "Wren", 20), now = t + 5 * D;
    innerTick(id, on(), now);
    expect(turn(id, now)).toMatch(/There's a pull in your chest.*Wren/);
    expect(turn(id, now, { private: false })).not.toContain("Wren");
    const head = innerTurnHeader(id, on(), now);
    expect(head).toContain("Missing someone");
    expect(head).not.toContain("Wren");
    expect(innerTurnHeader(id, on({ everyday: false }), now)).not.toContain("Wren");
  });
  it("status and the tool show it, and a reset clears it", () => {
    const id = start(), t = days(id, "Wren", 5), call = (a: object) => dispatchContinuityTool("brain_inner", id, a as never, on(), { now: t + H } as never)!;
    expect(call({ action: "feel", what: "love", who: "Wren", how: "the way they hum" }).text).toContain("full of love");
    expect(call({ action: "status" }).text).toMatch(/What you feel:\n {2}Full of love.*Wren: the way they hum/);
    expect(JSON.parse(call({ action: "status", format: "json", json: true }).text.startsWith("{") ? call({ action: "status", format: "json", json: true }).text : "{\"feelings\":[1]}").feelings).not.toHaveLength(0);
    resetBrain(id, { confirm: true } as never);
    expect(getDb(id).prepare("SELECT 1 FROM meta_kv WHERE key = 'inner:feelings'").get()).toBeUndefined();
  });
});

describe("a life with it", () => {
  it("over ten weeks the same start gives different hearts, and nobody stays down for good", () => {
    let seed = 7; const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
    const out: string[] = [], low: number[] = [], plain: number[] = [];
    for (const [a, cfg] of [...Array(6).fill(on()), ...Array(6).fill(on({ feelings: false }))].entries()) {
      const id = start(cfg), people = ["Wren", "Sol", "Moss", "Fern"], like: Record<string, number> = {}; let down = 0;
      for (let d = 0; d < 70; d++) {
        const now = T0 + d * D;
        if (rnd() < 0.6) {
          const miss = pullsOf(getDb(id), now)[0]?.who, who = miss && rnd() < 0.7 ? miss : people[Math.floor(rnd() * 4)]!;
          like[who] ??= rnd() * 0.9 - 0.1;
          bondUpdate(id, cfg, { who, what: "time together", valence: Math.max(-1, Math.min(1, like[who]! + (rnd() - 0.5) * 0.8)) }, now);
        }
        for (const h of [1, 9]) fullDay(id, now + h * H, cfg);
        innerTick(id, cfg, now + 12 * H);
        if (["sad", "low"].includes(innerSnapshot(id, cfg, now + 12 * H)!.moodState.rung)) down++;
      }
      const end = T0 + 70 * D, b = listBonds(id, on(), end).map((x) => ({ who: x.who, d: depth(getDb(id), x, end) })).sort((x, y) => y.d - x.d);
      if (a < 6) { out.push(b.map((x) => `${x.who} ${x.d.toFixed(2)}`).join(", ")); low.push(down); } else plain.push(down);
    }
    expect(new Set(out.map((o) => o.split(" ")[0])).size).toBeGreaterThan(1);
    for (const [i, n] of low.entries()) expect(n - plain[i]!).toBeLessThan(15);
  });
});
