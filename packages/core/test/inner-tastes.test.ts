import { describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "../src/db.js";
import { addWant, innerEvent, innerSnapshot, innerTick, innerTurnHeader, resolveWant } from "../src/inner-life.js";
import { claimWake } from "../src/inner-wake.js";
import { saveLeftOff } from "../src/inner-leftoff.js";
import { brainBasics, buildEveryday } from "../src/inner-everyday.js";
import { dispatchContinuityTool } from "../src/continuity-tools.js";
import { resetBrain } from "../src/reset.js";
import { boldnessOf, ownIdeaDb, tasted, tastesIn, tastesOf, tastesOn } from "../src/inner-tastes.js";

const H = 3600_000, D = 24 * H, T0 = new Date(2026, 10, 2, 10, 0, 0).getTime();
type Cfg = Parameters<typeof tasted>[1];
const on = (inner: object = {}): Cfg => ({ innerLife: { traits: [], selfWake: true, ...inner } }) as Cfg;
const start = (cfg: Cfg = on()) => { const id = `taste-${randomUUID().slice(0, 8)}`; innerTick(id, cfg, T0); return id; };
const of = (id: string, name: string, now: number) => tastesOf(id, now).find((t) => t.name === name);
const again = (id: string, what: string, days: number, every = 1, feel = 0.8, o: object = {}) => { for (let i = 0; i < days; i++) tasted(id, on(), { what, feel, chosen: true, ...o }, T0 + i * every * D); return T0 + (days - 1) * every * D; };

describe("what an agent comes to like", () => {
  it("comes with self-waking and can be switched by itself", () => {
    expect(tastesOn({ innerLife: true } as Cfg, "a")).toBe(false);
    expect(tastesOn(on(), "a")).toBe(true);
    expect(tastesOn(on({ tastes: false }), "a")).toBe(false);
    expect(tasted(start(), on({ tastes: false }), { what: "carving", feel: 1 }, T0).ok).toBe(false);
  });

  it("goes from something new to a like, an interest and a passion, by going back", () => {
    const id = start();
    tasted(id, on(), { what: "carving", feel: 0.6, chosen: true }, T0);
    expect(of(id, "carving", T0)!.standing).toBe("new");
    tasted(id, on(), { what: "the carving", feel: 0.7, chosen: true }, T0 + D);
    expect(of(id, "carving", T0 + D)!.standing).toBe("like");
    for (let i = 1; i < 5; i++) tasted(id, on(), { what: "carving", feel: 0.8, chosen: true }, T0 + i * 3 * D);
    expect(of(id, "carving", T0 + 12 * D)!.standing).toBe("interest");
    for (let i = 5; i < 14; i++) tasted(id, on(), { what: "carving", feel: 0.8, chosen: true }, T0 + i * 3 * D);
    expect(of(id, "carving", T0 + 39 * D)!.standing).toBe("passion");
  });

  it("what they were told to do can be liked, but doesn't become their passion", () => {
    const id = start(), t = again(id, "filing", 40, 1, 0.8, { chosen: false });
    expect(of(id, "filing", t)!.standing).toBe("like");
  });

  it("doing it ten times in a day is one day", () => {
    const id = start();
    for (let i = 0; i < 10; i++) tasted(id, on(), { what: "carving", feel: 0.8, chosen: true }, T0 + i * 60_000);
    expect(of(id, "carving", T0 + H)).toMatchObject({ days: 1, own: 1, n: 10 });
  });

  it("one awful time is enough, and it can be won back", () => {
    const id = start();
    tasted(id, on(), { what: "oysters", feel: -0.9, chosen: true, sort: "food" }, T0);
    expect(of(id, "oysters", T0)!.standing).toBe("dislike");
    const t = again(id, "noodles", 5);
    tasted(id, on(), { what: "noodles", feel: -1, chosen: true }, t + D);
    expect(of(id, "noodles", t + D)!.feel).toBeLessThan(0);
    for (let i = 2; i < 9; i++) tasted(id, on(), { what: "noodles", feel: 0.8, chosen: true }, t + i * D);
    expect(of(id, "noodles", t + 9 * D)!.feel).toBeGreaterThan(0.3);
  });

  it("fades when left alone: a passing thing in weeks, what they chose often much later", () => {
    const id = start();
    again(id, "kites", 2); again(id, "carving", 14, 3);
    expect(of(id, "kites", T0 + 90 * D)!.standing).toBe("faded");
    expect(of(id, "carving", T0 + 90 * D)!.standing).toBe("passion");
    expect(of(id, "carving", T0 + 900 * D)!.standing).toBe("faded");
  });

  it("odd names and nonsense don't break it", () => {
    const id = start();
    expect(tasted(id, on(), { what: "constructor", feel: 0.5 }, T0).ok).toBe(true);
    expect(tasted(id, on(), { what: "  the ", feel: 0.5 }, T0).ok).toBe(true);
    expect(tasted(id, on(), { what: "...", feel: 0.5 }, T0).ok).toBe(false);
    expect(tasted(id, on(), { what: "tea", feel: NaN }, T0).ok).toBe(false);
    expect(tasted(id, on(), { what: "tea", feel: 0.9, who: ["__proto__", "Fern"] }, T0).ok).toBe(true);
    for (let i = 0; i < 230; i++) tasted(id, on(), { what: `thing ${i} x`, feel: 0.3 }, T0 + i);
    expect(tastesOf(id, T0 + H)).toHaveLength(200);
  });

  it("is gone after a reset", () => {
    const id = start(); again(id, "carving", 3); resetBrain(id);
    expect(tastesOf(id, T0 + 4 * D)).toEqual([]);
  });
});

describe("what they say of themselves", () => {
  it("reads likes and dislikes, not politeness, work or people", () => {
    expect(tastesIn("Honestly, I love carving small foxes. I can't stand oysters, though.")).toEqual([{ what: "carving small foxes", feel: 0.8 }, { what: "oysters", feel: -0.9 }]);
    expect(tastesIn("I don't like karaoke. I really enjoyed the night market with Fern.")).toEqual([{ what: "karaoke", feel: -0.4 }, { what: "night market", feel: 0.6 }]);
    for (const s of ["I love it!", "I like the second option.", "I'd love some tea.", "I love that you did this.", "I like how it reads.", "Do I like tea?", "I love Fern.", "I like your plan", "Fern said I love tea.", 'She wrote "I hate tea".', "I would like to help."]) expect(tastesIn(s), s).toEqual([]);
  });

  it("one remark is faint, the second day counts, and it comes in by itself at the end of a turn", () => {
    const id = start(), say = (t: number) => saveLeftOff(id, on(), { session: "agent:moss:main", text: "I love carving.", done: true }, t);
    say(T0); say(T0 + H);
    expect(of(id, "carving", T0 + H)).toMatchObject({ standing: "new", n: 1, own: 0 });
    say(T0 + D);
    expect(of(id, "carving", T0 + D)!.standing).toBe("like");
  });
});

describe("wants of their own", () => {
  it("a finished want teaches, and a low need then reaches for what they love", () => {
    const id = start(on({ autoWants: false }));
    for (let i = 0; i < 6; i++) {
      const w = addWant(id, on({ autoWants: false }), { what: "Carve something small", about: "carving", need: "fun" }, T0 + i * 2 * D);
      expect(resolveWant(id, on({ autoWants: false }), w.id!, { status: "done", liking: 0.9, note: "smells like rain" }, T0 + i * 2 * D + H).ok).toBe(true);
    }
    const t = T0 + 14 * D;
    expect(of(id, "carving", t)).toMatchObject({ standing: "interest", note: "smells like rain" });
    innerTick(id, on(), t);
    const fun = innerSnapshot(id, on(), t)!.wants.find((w) => w.need === "fun")!;
    expect(["Spend some time on carving", "Do something for fun that you've never done before"]).toContain(fun.what);
  });

  it("finishing without saying how it was teaches nothing", () => {
    const id = start(), w = addWant(id, on(), { what: "Carve", about: "carving" }, T0);
    resolveWant(id, on(), w.id!, { status: "done" }, T0 + H);
    expect(tastesOf(id, T0 + H)).toEqual([]);
  });

  it("nobody with nothing of their own gets an idea made up for them", () => {
    const id = start();
    innerTick(id, on(), T0 + 2 * D);
    expect(innerSnapshot(id, on(), T0 + 2 * D)!.wants.find((w) => w.need === "fun")!.what).toBe("Spend time on a hobby just because it is fun");
  });

  it("asks along who it was good with, and has food again", () => {
    const id = start(); again(id, "noodles", 5, 2, 0.9, { sort: "food", who: ["Wren"] });
    const t = T0 + 12 * D, db = getDb(id);
    expect(ownIdeaDb(db, "social", [], t)!.what).toBe("Ask Wren to have noodles with you");
    const fun = new Set(Array.from({ length: 30 }, () => ownIdeaDb(db, "fun", [], t)!.what));
    expect(fun).toEqual(new Set(["Have noodles again", "Do something for fun that you've never done before"]));
  });

  it("never sends them to what they hate, or straight back to what they just did", () => {
    const id = start(), t = again(id, "oysters", 4, 1, -0.8);
    expect(ownIdeaDb(getDb(id), "fun", [], t + 5 * D)).toBeNull();
    const b = start(), t2 = again(b, "carving", 4);
    expect(ownIdeaDb(getDb(b), "fun", [], t2 + 60_000)).toBeNull();
    expect(ownIdeaDb(getDb(b), "fun", [], t2 + D)).not.toBeNull();
  });

  it("new things that go well make them bolder, bad ones careful, and traits set the start", () => {
    const well = start(), badly = start();
    const at0 = boldnessOf(well, []);
    for (let i = 0; i < 6; i++) { tasted(well, on(), { what: `try ${i}`, feel: 0.8 }, T0 + i * D); tasted(badly, on(), { what: `try ${i}`, feel: -0.8 }, T0 + i * D); }
    expect(boldnessOf(well, [])).toBeGreaterThan(at0);
    expect(boldnessOf(badly, [])).toBeLessThan(at0);
    expect(boldnessOf(start(), [{ key: "restless", strength: 1 }])).toBeGreaterThan(boldnessOf(start(), [{ key: "careful", strength: 1 }]));
  });

  it("the idea is there when boredom wakes them", () => {
    const id = start(on({ autoWants: false })), t = again(id, "carving", 12, 2) + 4 * D;
    innerTick(id, on({ autoWants: false }), t);
    getDb(id).prepare("UPDATE inner_needs SET level = CASE need WHEN 'fun' THEN 0.02 ELSE 0.95 END").run();
    const w = claimWake(id, on(), t + 60_000).wake;
    expect(w?.prompt).toMatch(/You're bored\. What comes to mind: (?:Spend some time on carving|Do something for fun that you've never done before)\./);
  });
});

describe("knowing it", () => {
  it("comes to mind when it is named, only for them, and is in the basics and status", () => {
    const id = start(), t = again(id, "carving", 14, 3, 0.8, { how: "smells like rain" });
    const read = (priv: boolean) => buildEveryday(id, on(), { session: `s${priv}`, private: priv, text: "want to do some carving later?" }, t + D);
    expect(read(true)).toContain('You love carving ("smells like rain").');
    expect(read(false)).not.toContain("carving");
    expect(brainBasics(id, on(), t + D)).toContain("You're into carving.");
    expect(dispatchContinuityTool("brain_inner", id, { action: "status" }, on(), { now: t + D })!.text).toContain("You love carving");
    expect(innerTurnHeader(id, on(), t + D)).not.toContain("rain");
  });

  it("the tool keeps what something was like", () => {
    const id = start(), call = (a: object) => dispatchContinuityTool("brain_inner", id, { action: "like", ...a }, on(), { now: T0 })!;
    expect(call({ what: "noodles", valence: 0.9, sort: "food", who: "Wren", chosen: true }).text).toBe("That stays with you: noodles.");
    expect(of(id, "noodles", T0)).toMatchObject({ sort: "food", who: { Wren: 1 }, own: 1 });
    expect(call({ what: "noodles" }).isError).toBe(true);
  });
});

describe("getting used to things", () => {
  const days = (cfg: Cfg, n: number, size = 1) => { const id = start(cfg); for (let i = 0; i < n * 3; i++) innerEvent(id, cfg, { kind: "success", reason: "shipped it", intensity: size }, T0 + i * 8 * H); return { id, t: T0 + (n * 3 - 1) * 8 * H }; };
  const proud = (id: string, cfg: Cfg, t: number) => innerSnapshot(id, cfg, t)!.moodlets.find((m) => m.key === "proud")?.intensity ?? 0;
  it("the first time lands in full, the everyday settles, and a rare big one still stands out", () => {
    const off = on({ tastes: false }), a = days(on(), 14), b = days(off, 14);
    const one = start(); innerEvent(one, on(), { kind: "success", reason: "x" }, T0);
    expect(proud(one, on(), T0)).toBeCloseTo(0.6);
    expect(proud(a.id, on(), a.t)).toBeLessThan(proud(b.id, off, b.t) / 2);
    const before = proud(a.id, on(), a.t + H);
    innerEvent(a.id, on(), { kind: "success", reason: "the whole bridge stands", intensity: 3 }, a.t + H);
    expect(proud(a.id, on(), a.t + H) - before).toBeGreaterThan(0.8);
  });
  it("comes back fresh after a while away", () => {
    const a = days(on(), 14), t = a.t + 40 * D;
    innerEvent(a.id, on(), { kind: "success", reason: "again" }, t);
    expect(proud(a.id, on(), t)).toBeGreaterThan(0.55);
  });
});

describe("two who start the same", () => {
  /** Same traits, same town, same luck on average. Only what happened on which day differs. */
  const TOWN = ["carving", "kites", "fishing", "chess", "baking", "drumming", "star watching", "gardening"];
  const live = (seed: number, weeks: number) => {
    let x = seed; const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647;
    const id = start(); let t = T0;
    for (let d = 0; d < weeks * 7; d++) {
      t = T0 + d * D;
      const own = ownIdeaDb(getDb(id), "fun", [], t), what = TOWN.find((n) => own?.what.endsWith(n)) ?? TOWN[Math.floor(rnd() * TOWN.length)]!;
      if (rnd() < 0.7) tasted(id, on(), { what, feel: Math.max(-1, Math.min(1, 0.45 + (rnd() - 0.5) * 1.2)), chosen: true }, t);
    }
    return tastesOf(id, t).filter((s) => s.standing === "passion" || s.standing === "interest").map((s) => s.name);
  };
  it("end up with different things that are theirs", () => {
    const all = [11, 222, 3333, 44444, 555555, 6666666].map((s) => live(s, 10));
    if (process.env["SHOW"]) console.log(JSON.stringify(all));
    for (const mine of all) { expect(mine.length).toBeGreaterThan(0); expect(mine.length).toBeLessThan(TOWN.length); }
    expect(new Set(all.map((m) => m[0])).size).toBeGreaterThanOrEqual(3);
  });
});
