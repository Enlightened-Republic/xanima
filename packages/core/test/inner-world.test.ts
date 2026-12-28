import { describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "../src/db.js";
import { innerTick } from "../src/inner-life.js";
import { claimWake, finishWake, invite, answerInvite, leaveTogether, takeOut, sentOut, deliverIn, addWakeNote, wakeStatus, dispatchWakeTool, movesOf, keepMove, usedMove, intentOf, keepIntent, type ClaimOptions, type FinishInput, type Whereabouts } from "../src/inner-wake.js";
import type { Intent } from "../src/inner-intent.js";
import { checkMove, fitMove, notDrawn, describeBody, MAX_MOVES, type Body, type MoveInput } from "../src/inner-moves.js";

const MIN = 60_000, H = 60 * MIN, T0 = Date.UTC(2026, 10, 2, 12);
type Cfg = Parameters<typeof claimWake>[1];
const calm = { social: 0, fun: 0, inspiration: 0, autonomy: 0, competence: 0, relatedness: 0 };
const cfg = (selfWake: object = {}): Cfg => ({ innerLife: { traits: [], needRates: calm, selfWake: { enabled: true, unlimited: ["*"], ...selfWake } } }) as Cfg;
const FREE = cfg(), PLACES = ["the pond", "the bench", "the cart"];
const at = (place: string, more: Partial<Whereabouts> = {}): Whereabouts => ({ place, places: PLACES, ...more });
const some = (name = "moss") => { const id = `${name}-${randomUUID().slice(0, 6)}`; innerTick(id, FREE, T0); return id; };

/** Two agents with a plan for now at the bench, and yes said. */
function two(place = "the bench") {
  const ids = { Moss: some("moss"), Fern: some("fern") } as const, names = ["Moss", "Fern"] as const;
  const t = {
    ids, now: T0, plan: "",
    carry() { for (const n of [...names, ...names]) for (const m of takeOut(ids[n], FREE)) { const to = names.find((x) => x !== n)!; deliverIn(ids[to], FREE, { id: m.id, from: ids[n], fromName: n, to, body: m.body }, t.now); sentOut(ids[n], FREE, [m.id], false, t.now); } },
    claim(n: "Moss" | "Fern", world?: Whereabouts, o: ClaimOptions = {}) { t.carry(); return claimWake(ids[n], FREE, t.now, { ...(world ? { world } : {}), ...o }).wake; },
    end(n: "Moss" | "Fern", id: string, r: Partial<FinishInput> = {}) { finishWake(ids[n], FREE, id, { ok: true, text: "Fine.", ...r }, t.now); t.carry(); },
  };
  t.plan = invite(ids.Moss, FREE, { who: ["Fern"], what: "Cocoa", place }, T0).id!;
  const ask = t.claim("Fern", at("the cart"))!;
  answerInvite(ids.Fern, FREE, { planId: t.plan, yes: true }, T0);
  t.end("Fern", ask.id, { text: "Yes!" });
  return t;
}

describe("being together means being there", () => {
  it("at the time each is told where it is, and nothing opens until they have walked there", () => {
    const t = two(), go = t.claim("Moss", at("the pond"))!;
    expect(go.key).toBe(`together-go:${t.plan}`);
    expect(go.prompt).toMatch(/It's time: "Cocoa" at the bench with Fern\. You're at the pond, and nobody takes you there/);
    expect(go.session).toBeUndefined();
    t.end("Moss", go.id, { did: true, text: "" });
    expect(t.claim("Moss", at("", { moving: true }))).toBeNull(); // walking
    expect(t.claim("Moss", at("the pond"))).toBeNull(); // told once; staying is their choice
    const open = t.claim("Moss", at("The Bench"))!;
    expect(open.key).toBe(`together-open:${t.plan}`); expect(open.prompt).toContain("You're the first one here.");
  });
  it("somewhere the world has never heard of needs no walking, and neither does a host without a world", () => {
    expect(two("Fern's dream").claim("Moss", at("the pond"))!.key).toMatch(/^together-open/);
    expect(two().claim("Moss")!.key).toMatch(/^together-open/);
  });
  it("a turn for going that was cut off is given again", () => {
    const t = two(), go = t.claim("Moss", at("the pond"))!;
    t.end("Moss", go.id, { ok: false, interrupted: true });
    expect(t.claim("Moss", at("the pond"))!.key).toBe(go.key);
  });
  it("stepping away: what was said waits, and is heard when they are back", () => {
    const t = two(), bench = at("the bench");
    t.end("Moss", t.claim("Moss", bench)!.id, { text: "You came!" });
    t.end("Fern", t.claim("Fern", bench)!.id, { text: "I'd like one with foam." });
    expect(t.claim("Moss", at("the cart"))).toBeNull();
    t.now += 3 * MIN;
    expect(t.claim("Moss", bench)!.prompt).toContain('Fern: "I\'d like one with foam."');
  });
  it("away for more than ten minutes is gone, and the other hears it", () => {
    const t = two(), bench = at("the bench");
    t.end("Moss", t.claim("Moss", bench)!.id, { text: "Back in a bit." });
    t.end("Fern", t.claim("Fern", bench)!.id, { text: "Okay." });
    t.now += 11 * MIN;
    expect(t.claim("Moss", at("the pond"))).toBeNull();
    expect(t.claim("Fern", bench)!.prompt).toContain("Moss left.");
  });
  it("doing something without a word is not silence", () => {
    const t = two(), bench = at("the bench");
    t.end("Moss", t.claim("Moss", bench)!.id, { did: true, text: "" });
    const f = t.claim("Fern", bench)!;
    expect(f.key).toMatch(/^together/); expect(f.prompt).not.toMatch(/Moss says nothing|Moss: ""/);
    t.end("Fern", f.id, { did: true, text: "" });
    const m = t.claim("Moss", bench)!;
    expect(m.prompt).not.toContain('Fern: ""'); expect(wakeStatus(t.ids.Moss, FREE, t.now)!.recent.at(-2)!.status).toBe("acted");
  });
});

it("nobody is woken for being lonely while they are out with someone", () => {
  const id = some(), lonely = { innerLife: { traits: [], needRates: { ...calm, social: 3600 }, selfWake: { enabled: true, unlimited: ["*"], restMinutes: 0 } } } as Cfg, other = some("fern");
  const plan = invite(id, FREE, { who: ["Fern"], what: "Cocoa" }, T0).id!;
  deliverIn(id, FREE, { id: "m1", from: other, fromName: "Fern", to: "Moss", body: { kind: "answer", meetup: plan, yes: true } }, T0);
  const open = claimWake(id, lonely, T0).wake!; finishWake(id, lonely, open.id, { ok: true, text: "Hi!" }, T0);
  expect(claimWake(id, lonely, T0 + 20 * MIN).wake).toBeNull();
  leaveTogether(id, FREE, plan, undefined, T0 + 20 * MIN);
  expect(claimWake(id, lonely, T0 + 5 * H).wake!.kind).toBe("need");
});

describe("cut off in the middle of something", () => {
  const pour = { id: "a1", what: "You're pouring cocoa. It's 40% done." };
  it("comes before anything else, says it plainly, and stops asking after three tries", () => {
    const id = some(); addWakeNote(id, FREE, { what: "Water the plants", at: T0 + MIN }, T0);
    let now = T0 + 2 * MIN;
    for (let i = 0; i < 3; i++) {
      const w = claimWake(id, FREE, now, { world: at("the cart", { unfinished: pour }) }).wake!;
      expect(w.key).toBe("world-half:a1"); expect(w.prompt).toMatch(/cut off in the middle.*40% done.*nothing has to be done twice/s);
      finishWake(id, FREE, w.id, { ok: true, text: "Hm." }, now);
      const next = claimWake(id, FREE, now, { world: at("the cart", { unfinished: pour }) }).wake;
      expect(next?.key).not.toBe("world-half:a1"); // not again within a minute
      if (next) finishWake(id, FREE, next.id, { ok: true, text: "Done." }, now);
      now += 2 * MIN;
    }
    expect(claimWake(id, FREE, now, { world: at("the cart", { unfinished: pour }) }).wake?.key).not.toBe("world-half:a1");
  });
  it("with company it goes on in that conversation, once the cut-off turn is due again", () => {
    const t = two(), bench = at("the bench"), half = at("the bench", { unfinished: pour });
    t.end("Moss", t.claim("Moss", bench)!.id, { text: "I'll pour." });
    t.end("Fern", t.claim("Fern", bench)!.id, { text: "Lovely." });
    const cut = t.claim("Moss", bench)!;
    t.end("Moss", cut.id, { ok: false, error: "boom", unfinished: true });
    expect(t.claim("Moss", half)).toBeNull();
    t.now += MIN; // not five: something is half done
    const w = t.claim("Moss", half)!;
    expect(w.session).toBe(cut.session); expect(w.prompt).toContain('Fern: "Lovely."'); expect(w.prompt).toContain("40% done");
    t.end("Moss", w.id, { did: true, text: "There." });
    expect(t.claim("Moss", half)).toBeNull(); // it does not nag
  });
  it("respects the daily cap and the stop switch like everything else", () => {
    const id = some();
    expect(claimWake(id, cfg({ unlimited: [], dailyMax: 0 }), T0, { world: at("the cart", { unfinished: pour }) }).wake).toBeNull();
  });
});

describe("what they started has come to its end", () => {
  const PLAN: Intent = { id: "w7", acts: ["go to the pond", "pick up the pencil", "write my name"], at: 1, because: "I feel like it" };
  const ask = (id: string, now = T0, w = at("the pond"), c = FREE) => claimWake(id, c, now, { world: w }).wake;
  it("went as they thought: nobody is asked, and it costs no wake", () => {
    const id = some();
    expect(ask(id, T0, at("the pond", { finished: { id: "w7", what: "You've arrived at the pond." } }))).toBeNull();
    keepIntent(id, FREE, { ...PLAN, at: 2, end: { id: "w7:2", ok: true } });
    expect(ask(id)).toBeNull();
    expect(wakeStatus(id, FREE, T0)!.last24h).toBe(0);
  });
  it("went differently: asked once, and told what they had in mind, how far it got and why", () => {
    const id = some(); keepIntent(id, FREE, { ...PLAN, end: { id: "w7:1", ok: false, why: "The pencil is gone." } });
    const w = ask(id)!;
    expect(w).toMatchObject({ kind: "world", key: "world-done:w7:1" });
    expect(w.prompt).toContain('You set out to do this: "go to the pond", then "pick up the pencil", then "write my name". Done so far: "go to the pond". Then "pick up the pencil" didn\'t go as you thought: The pencil is gone. Nobody asked you for anything. What now?');
    finishWake(id, FREE, w.id, { ok: true, text: "I'll look around." }, T0);
    expect(ask(id, T0 + 2 * MIN)).toBeNull();
  });
  it("the world can say so itself, for something without a plan", () => {
    const id = some(), blocked = { id: "x", what: "The gate is shut.", ok: false };
    expect(ask(id, T0, at("", { finished: blocked, moving: true }))).toBeNull();
    expect(ask(id, T0, at("the pond", { finished: blocked }))!.prompt).toContain("The gate is shut.");
  });
  it("asked for at the end: told once, when it is all done", () => {
    const id = some(); keepIntent(id, FREE, { ...PLAN, tell: true });
    expect(ask(id, T0, at("the pond", { finished: { id: "w7", what: "There." } }))).toBeNull(); // not yet
    keepIntent(id, FREE, { ...PLAN, at: 2, tell: true, end: { id: "w7:2", ok: true } });
    expect(ask(id)!.prompt).toMatch(/then "write my name"\. That's done\./);
  });
  it("a turn that failed is made up for, never within a minute", () => {
    const id = some(); keepIntent(id, FREE, { ...PLAN, end: { id: "w7:1", ok: false, why: "gone" } });
    finishWake(id, FREE, ask(id)!.id, { ok: false, error: "boom" }, T0);
    expect(ask(id, T0 + MIN / 2)).toBeNull(); expect(ask(id, T0 + 2 * MIN)!.key).toBe("world-done:w7:1");
  });
  it("another plan that goes wrong right away waits a minute too", () => {
    const id = some(); keepIntent(id, FREE, { ...PLAN, end: { id: "a:1", ok: false } });
    finishWake(id, FREE, ask(id)!.id, { ok: true, text: "Again." }, T0);
    keepIntent(id, FREE, { ...PLAN, end: { id: "b:1", ok: false } });
    expect(ask(id, T0 + MIN / 2)).toBeNull(); expect(ask(id, T0 + 2 * MIN)!.key).toBe("world-done:b:1");
  });
  it("respects the daily cap", () => {
    const id = some(); keepIntent(id, FREE, { ...PLAN, end: { id: "w7:1", ok: false } });
    expect(ask(id, T0, at("the pond"), cfg({ unlimited: [], dailyMax: 0 }))).toBeNull();
  });
  it("out with someone they get the next word all the same, or the other would wait for them", () => {
    const t = two(), bench = at("the bench");
    t.end("Moss", t.claim("Moss", bench)!.id, { text: "I'll get us something." });
    const w = t.claim("Moss", at("the cart", { finished: { id: "w1", what: "You've arrived at the cart." } }))!;
    expect(w.key).toBe("world-done:w1"); expect(w.session).toMatch(/^together:/); expect(w.prompt).not.toContain("Nobody asked you");
  });
  it("arriving where someone is waiting opens the hangout instead", () => {
    expect(two().claim("Moss", at("the bench", { finished: { id: "w1", what: "You've arrived at the bench." } }))!.key).toMatch(/^together-open/);
  });
  it("is kept as it was, through the brain service too, and nonsense is not", () => {
    const id = some(), call = (a: object) => JSON.parse(dispatchWakeTool(id, FREE, a as Record<string, unknown>, T0).text) as Record<string, unknown>;
    expect(call({ action: "intent" })).toEqual({ intent: null });
    expect(call({ action: "intent_keep", intent: { ...PLAN, junk: 1 } })).toEqual({ ok: true });
    expect(call({ action: "intent" })).toEqual({ intent: PLAN });
    for (const bad of [{ ...PLAN, at: 3 }, { ...PLAN, at: -1 }, { ...PLAN, acts: [] }, { ...PLAN, acts: ["a", ""] }, { ...PLAN, acts: Array(6).fill("wave") }, { ...PLAN, id: 7 }, "x"]) expect(call({ action: "intent_keep", intent: bad })).toEqual({ ok: false });
    expect(call({ action: "intent" })).toEqual({ intent: PLAN });
    call({ action: "intent_keep", intent: null }); expect(intentOf(id, FREE)).toBeNull();
    expect(keepIntent(id, { innerLife: true } as Cfg, PLAN)).toBe(false);
  });
});

describe("a host that was killed", () => {
  const h = (run: string, id = "pc/main") => ({ host: { id, run } });
  it("its next run takes back what was cut off right away, not after half an hour", () => {
    const t = two(), bench = at("the bench");
    t.end("Moss", t.claim("Moss", bench)!.id, { text: "Hello there." });
    const cut = t.claim("Fern", bench, h("1"))!;
    expect(t.claim("Fern", bench, h("1"))).toBeNull();
    expect(t.claim("Fern", bench, h("9", "another"))).toBeNull(); // someone else's turn is none of its business
    t.claim("Fern", bench, h("2")); t.now += MIN;
    const again = t.claim("Fern", bench, h("2"))!;
    expect(again.prompt).toContain('Moss: "Hello there."'); expect(again.session).toBe(cut.session);
    expect(finishWake(t.ids.Fern, FREE, again.id, { ok: true, text: "Hi." }, t.now).ok).toBe(true);
  });
  it("a note it was woken for is due again", () => {
    const id = some(); addWakeNote(id, FREE, { what: "Water the plants", at: T0 + MIN }, T0);
    expect(claimWake(id, FREE, T0 + MIN, h("1")).wake!.kind).toBe("note");
    expect(claimWake(id, FREE, T0 + 3 * MIN, h("2")).wake!.reason).toBe("Water the plants");
  });
  it("wildcards in a host id match nothing else", () => {
    const id = some(); addWakeNote(id, FREE, { what: "x y", at: T0 + MIN }, T0);
    claimWake(id, FREE, T0 + MIN, h("1", "abc"));
    expect(claimWake(id, FREE, T0 + MIN, h("2", "a%")).skip).toBe("already_awake");
    expect(claimWake(id, FREE, T0 + MIN, h("2", "a_c")).skip).toBe("already_awake");
  });
});

describe("moves they make up", () => {
  const arm = { poses: ["down", "up", "out"], turns: { lift: [-60, 180] as [number, number] } }, body: Body = { "left arm": arm, "right arm": arm, head: { poses: ["level", "back"] } };
  const sunrise: MoveInput = { name: "Sunrise", like: "throwing my arms up at the sky", steps: [{ arms: "up", head: "back", for: 1.5 }, { "left arm": { lift: 90 }, "right arm": "out" }, { arms: "down", head: "level", for: 0.5 }] };
  it("is built from what the body has, kept by name, and there again later", () => {
    const id = some(), c = checkMove(sunrise, body);
    expect(c).toMatchObject({ ok: true, steps: [{ hold: { "left arm": "up", "right arm": "up", head: "back" }, seconds: 1.5 }, { hold: { "left arm": { lift: 90 }, "right arm": "out" }, seconds: 1 }, {}] });
    if (!c.ok) return;
    expect(keepMove(id, FREE, c, T0).ok).toBe(true);
    expect(usedMove(id, FREE, "sunrise!", T0 + H)).toBe(true); expect(usedMove(id, FREE, "moonwalk", T0)).toBe(false);
    expect(movesOf(id, FREE)).toMatchObject([{ name: "Sunrise", like: "throwing my arms up at the sky", uses: 1, lastAt: T0 + H, steps: c.steps }]);
    expect(keepMove(id, FREE, { ...c, steps: c.steps.slice(0, 1) }, T0).ok).toBe(true); // the same name changes it
    expect(movesOf(id, FREE)).toHaveLength(1); expect(movesOf(id, FREE)[0]!.steps).toHaveLength(1);
    expect(movesOf(some(), FREE)).toEqual([]);
  });
  it.each<[string, MoveInput | null, RegExp]>([
    ["no name", { steps: [{ arms: "up" }] }, /name/],
    ["no steps", { name: "still", steps: [] }, /1 to 12 steps/],
    ["a part it hasn't got", { name: "wag", steps: [{ tail: "up" }] }, /no "tail". It has: left arm/],
    ["a way it can't go", { name: "bend", steps: [{ head: "off" }] }, /head can't go "off". It can: head \(level, back\)/],
    ["too far", { name: "far", steps: [{ "left arm": { lift: 400 } }] }, /left arm can't turn that way/],
    ["not a number", { name: "nan", steps: [{ "left arm": { lift: NaN } }] }, /can't turn/],
    ["a built-in name as an axis", { name: "sly", steps: [{ "left arm": { constructor: 1 } }] }, /can't turn/],
    ["something that isn't a move", { name: "run it", steps: [{ exec: "rm -rf /" }] }, /no "exec"/],
    ["too long", { name: "long", steps: Array.from({ length: 5 }, () => ({ arms: "up", for: 5 })) }, /at most 20 seconds/],
    ["no time at all", { name: "blink", steps: [{ arms: "up", for: 0 }] }, /seconds/],
    ["nothing moves", { name: "wait", steps: [{ for: 2 }] }, /nothing moves/],
    ["nothing", null, /name/],
  ])("refuses %s and says why", (_n, m, why) => { const r = checkMove(m, body); expect(r.ok).toBe(false); if (!r.ok) expect(r.error).toMatch(why); });
  describe("a body that is a row of drawings", () => {
    const row = (...more: string[]): Body => ({ pose: { drawn: true, poses: ["standing", "wave", "arms up", "holding a cup", ...more], also: { "arms up": ["cheer", "hands in the air"] } } });
    const shown = (steps: Record<string, unknown>[], b = row()) => { const c = checkMove({ name: "a move", steps }, b); if (!c.ok) throw new Error(c.error); return c.steps; };
    it.each<[string, Record<string, unknown>, string, string?]>([
      ["a drawing by its name", { pose: "Arms-up" }, "arms up"],
      ["another word for it", { pose: "cheer" }, "arms up"],
      ["the nearest one they named", { pose: "bow", or: "wave" }, "wave", "bow"],
      ["the one with most words in common", { pose: "holding a lantern" }, "holding a cup", "holding a lantern"],
      ["the plainest when nothing is near", { pose: "hug" }, "standing", "hug"],
      ["the same when the one they named isn't drawn either", { pose: "hug", or: "lean in" }, "standing", "hug"],
    ])("shows %s", (_n, step, pose, meant) => { expect(shown([step])).toEqual([{ hold: { pose }, seconds: 1, ...(meant ? { meant: { pose: meant } } : {}) }]); });
    it("keeps what was meant, uses it once it is drawn, and falls back when a drawing is gone", () => {
      const id = some(), steps = shown([{ pose: "wave" }, { pose: "bow", or: "wave", for: 2 }]);
      expect(notDrawn(steps)).toEqual([{ meant: "bow", shown: "wave" }]);
      keepMove(id, FREE, { name: "hello", like: "", steps }, T0);
      const kept = movesOf(id, FREE)[0]!.steps;
      expect(kept).toEqual(steps);
      expect(fitMove(kept, row())).toEqual(steps);
      expect(fitMove(kept, row("bow"))).toEqual([{ hold: { pose: "wave" }, seconds: 1 }, { hold: { pose: "bow" }, seconds: 2 }]);
      expect(fitMove(kept, { pose: { drawn: true, poses: ["standing"] } })).toEqual([{ hold: { pose: "standing" }, seconds: 1, meant: { pose: "wave" } }, { hold: { pose: "standing" }, seconds: 2, meant: { pose: "bow" } }]);
    });
    it("is still only ever a move, and says what there is", () => {
      expect(describeBody(row())).toBe("pose (drawn: standing, wave, arms up, holding a cup)");
      for (const bad of [{ exec: "x" }, { pose: "" }, { pose: "!!" }, { pose: { lift: 3 } }, { arms: "up" }, { or: "wave" }, { pose: "wave", url: "http://a" }]) expect(checkMove({ name: "bad", steps: [bad] }, row()).ok).toBe(false);
      expect(checkMove({ name: "bad", steps: [{ pose: "wave" }] }, { pose: { drawn: true, poses: [] } }).ok).toBe(false);
      const c = checkMove({ name: "joints", steps: [{ arms: "up", or: "out" }] }, body); expect(c.ok).toBe(false); // "or" means something only where there are drawings
      expect(fitMove([{ hold: { "left arm": "up", head: "back" }, seconds: 1 }], body)).toEqual([{ hold: { "left arm": "up", head: "back" }, seconds: 1 }]);
    });
  });
  it("has a limit, and is off with self-waking", () => {
    const id = some(), steps = [{ hold: { head: "back" }, seconds: 1 }];
    for (let i = 0; i < MAX_MOVES; i++) keepMove(id, FREE, { name: `move ${i}`, like: "", steps }, T0);
    expect(keepMove(id, FREE, { name: "one more", like: "", steps }, T0)).toMatchObject({ ok: false });
    expect(keepMove(id, { innerLife: true } as Cfg, { name: "one more", like: "", steps }, T0).ok).toBe(false);
  });
  it("works the same through the brain service's one call", () => {
    const id = some(), call = (a: object) => JSON.parse(dispatchWakeTool(id, FREE, a as Record<string, unknown>, T0).text) as Record<string, unknown>;
    expect(call({ action: "move_keep", name: "Nod", like: "yes", steps: [{ hold: { head: "back" }, seconds: 1 }] })).toEqual({ ok: true });
    expect(call({ action: "move_used", name: "nod" })).toEqual({ known: true });
    expect(call({ action: "moves" })).toMatchObject({ moves: [{ name: "Nod", uses: 1 }] });
    const w = call({ action: "claim", world: { place: "the cart", unfinished: { id: "a1", what: "Half a cup." }, junk: 1 }, host: { id: "h", run: "1" } })["wake"] as { key: string };
    expect(w.key).toBe("world-half:a1");
    expect(getDb(id).prepare("SELECT host FROM inner_wakes").get()).toEqual({ host: "h/1" });
    expect(call({ action: "claim", world: "nonsense", host: 7 })["skip"]).toBe("already_awake");
  });
});
