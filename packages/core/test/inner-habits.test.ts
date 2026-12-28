import { describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { asUsual, comesToMind, describeHabits, habitKey, noHabits, practise, readHabits, toolsInHand, usedTool, type Habits } from "../src/inner-habits.js";
import { dispatchWakeTool, habitsOf, practiseAct } from "../src/inner-wake.js";

const MIN = 60_000, H = 60 * MIN, D = 24 * H, T0 = Date.UTC(2026, 10, 2, 8);
const COCOA = ["go to the bench", "sit on the bench", "pour cocoa for yourself", "drink your cocoa"];
const day = (h: Habits, acts: string[], at: number) => acts.forEach((what, i) => practise(h, { id: randomUUID(), what, ok: true }, at + i * MIN));
const days = (acts: string[], n: number, h = noHabits()) => { for (let i = 0; i < n; i++) day(h, acts, T0 + i * D); return h; };

describe("practice becomes habit", () => {
  it("once is not a habit; on the third occasion it goes by itself", () => {
    for (const [n, known] of [[1, 1], [2, 1], [3, 4]] as const) expect(asUsual(days(COCOA, n), "go to the bench as usual", T0 + (n - 1) * D + H)).toHaveLength(known);
    expect(asUsual(days(COCOA, 3), "go to the bench as usual", T0 + 2 * D + H)).toEqual(COCOA);
  });
  it("the same thing over and over in one hour is not three occasions", () => {
    const h = noHabits(); for (let i = 0; i < 4; i++) day(h, COCOA.slice(0, 2), T0 + i * 5 * MIN);
    expect(asUsual(h, "go to the bench as usual", T0 + H)).toEqual(["go to the bench"]);
  });
  it("any word of it will do, and other sentences are left alone", () => {
    const h = days(COCOA, 4), now = T0 + 3 * D + H;
    for (const s of ["cocoa as usual", "my morning cocoa, as always", "Cocoa like always"]) expect(asUsual(h, s, now)).toEqual(expect.arrayContaining(COCOA.slice(2)));
    expect(asUsual(h, "go to the bench", now)).toBeNull(); expect(asUsual(h, "paint a fence as usual", now)).toEqual(["paint a fence"]); expect(asUsual(h, "as usual", now)).toBeNull();
  });
  it("small differences in wording are the same act", () => { expect(habitKey("Go to the bench.")).toBe(habitKey("go to bench again")); expect(habitKey("go to the pond")).not.toBe(habitKey("go to the bench")); });
  it("acts far apart in time don't belong together", () => {
    const h = noHabits(); for (let i = 0; i < 5; i++) { practise(h, { id: randomUUID(), what: "go to the pond", ok: true }, T0 + i * D); practise(h, { id: randomUUID(), what: "feed the ducks", ok: true }, T0 + i * D + 3 * H); }
    expect(asUsual(h, "go to the pond as usual", T0 + 4 * D + 4 * H)).toEqual(["go to the pond"]);
  });
  it("what is public or can't be undone is decided each time, however often it was done", () => {
    const h = days(["go to the board", "read the board", "post my drawing"], 6);
    expect(asUsual(h, "go to the board as usual", T0 + 5 * D + H)).toEqual(["go to the board", "read the board"]);
  });
  it("a row never goes round in circles, and holds five at most", () => {
    const h = days(["go to the pond", "feed the ducks", "go to the pond"], 6);
    expect(asUsual(h, "go to the pond as usual", T0 + 5 * D + H)!.length).toBeLessThanOrEqual(2);
    expect(asUsual(days(["wash cup", "dry cup", "fill kettle", "boil water", "steep tea", "drink tea", "wipe table"], 5), "wash cup as usual", T0 + 4 * D + H)).toHaveLength(5);
  });
});

describe("what doesn't last", () => {
  it("fades when it isn't done, slower the more often it was", () => {
    const few = days(COCOA, 3), many = days(COCOA, 40);
    expect(asUsual(few, "go to the bench as usual", T0 + 40 * D)).toHaveLength(1);
    expect(asUsual(many, "go to the bench as usual", T0 + 60 * D)).toHaveLength(4);
    expect(asUsual(many, "go to the bench as usual", T0 + 500 * D)).toHaveLength(1);
  });
  it("what stops working lets go, and what comes instead takes over", () => {
    const h = days(COCOA, 4), now = T0 + 4 * D;
    for (let i = 0; i < 2; i++) { const at = now + i * D; practise(h, { id: `g${i}`, what: COCOA[0]!, ok: true }, at); practise(h, { id: `s${i}`, what: COCOA[1]!, ok: false }, at + MIN); }
    expect(asUsual(h, "go to the bench as usual", now + D + H)).toEqual([COCOA[0]]);
  });
  it("an act that began and went differently after all counts against it, once", () => {
    const h = days(COCOA.slice(0, 2), 3), before = h.acts[habitKey(COCOA[0]!)]!.s;
    practise(h, { id: "x", what: COCOA[0]!, ok: true }, T0 + 3 * D); practise(h, { id: "x", ok: false }, T0 + 3 * D + MIN); practise(h, { id: "x", ok: false }, T0 + 3 * D + MIN);
    expect(h.acts[habitKey(COCOA[0]!)]!.s).toBeLessThan(before); expect(h.acts[habitKey(COCOA[0]!)]!.s).toBeGreaterThan(before * 0.5);
  });
  it("the same act sent twice counts once, and going on or stopping is no act", () => {
    const h = noHabits(); for (const what of ["wave", "wave", "carry on", "stop", "nothing"]) practise(h, { id: what === "wave" ? "w" : what, what, ok: true }, T0);
    expect(Object.keys(h.acts)).toEqual(["wave"]); expect(h.acts["wave"]!.n).toBe(1);
  });
});

describe("what comes to mind", () => {
  const draw = days(["pick up the pencil", "write my name"], 3), now = T0 + 2 * D + H;
  it("a pencil brings back what they did with one, even in words without a pencil in them", () => {
    expect(comesToMind(draw, { sees: ["There's a pencil on the table."], can: [] }, now).acts).toContain("write my name");
    expect(comesToMind(draw, { sees: ["There's a pencil on the table."], can: ["pick up the pencil"] }, now)).toEqual({ rows: [["pick up the pencil", "write my name"]], acts: [] });
  });
  it("something never seen before brings nothing", () => {
    for (const h of [draw, noHabits()]) expect(describeHabits(comesToMind(h, { sees: ["A brass telescope points at the sky."], can: ["look through the telescope"] }, now))).toEqual([]);
  });
  it("a row that is part of a longer one isn't said twice, and it says how to use it", () => {
    const m = comesToMind(days(COCOA, 4), { sees: [], can: COCOA }, T0 + 3 * D + H);
    expect(m.rows).toEqual([COCOA]); expect(describeHabits(m)[0]).toContain('"DO: go to the bench as usual"');
  });
});

describe("tools", () => {
  it("the ones they keep reaching for, and not for ever", () => {
    const h = noHabits(); for (let i = 0; i < 4; i++) usedTool(h, "brain_inner", T0 + i * D); usedTool(h, "brain_stats", T0);
    expect(toolsInHand(h, T0 + 3 * D)).toEqual(["brain_inner"]); expect(toolsInHand(h, T0 + 200 * D)).toEqual([]);
  });
});

describe("kept in the brain", () => {
  const cfg = { innerLife: { selfWake: { enabled: true } } } as never;
  it("each has their own, across calls, and nothing when it is off", () => {
    const a = `moss-${randomUUID().slice(0, 6)}`, b = `fern-${randomUUID().slice(0, 6)}`, call = (args: object, now: number) => JSON.parse(dispatchWakeTool(a, cfg, args as never, now).text) as Record<string, unknown>;
    for (let i = 0; i < 3; i++) COCOA.forEach((what, j) => call({ action: "practise", practice: { id: `${i}:${j}`, what, ok: true } }, T0 + i * D + j * MIN));
    call({ action: "tool_used", name: "brain_inner" }, T0);
    const h = readHabits(call({ action: "habits" }, T0)["habits"]);
    expect(asUsual(h, "go to the bench as usual", T0 + 2 * D + H)).toEqual(COCOA); expect(h.tools["brain_inner"]!.n).toBe(1);
    expect(habitsOf(b, cfg)!.acts).toEqual({}); expect(habitsOf(a, {})).toBeNull(); expect(practiseAct(a, {}, { id: "x", what: "wave", ok: true })).toBe(false);
  });
  it("junk from outside is nothing, and it stays small", () => {
    for (const v of [null, 7, "x", [], { acts: { a: 1, b: { s: "x" } }, next: [], last: { key: 1 }, ids: [1] }]) expect(readHabits(v)).toMatchObject({ ids: [] });
    expect(Object.keys(readHabits({ acts: { a: 1 } }).acts)).toEqual([]);
    const h = noHabits(), letters = (i: number) => String.fromCharCode(97 + (i % 26), 97 + ((i / 26) | 0) % 26);
    for (let i = 0; i < 400; i++) practise(h, { id: `${i}`, what: `find ${letters(i)}stone`, ok: true }, T0 + i * MIN);
    expect(Object.keys(h.acts).length).toBe(200); expect(JSON.stringify(h).length).toBeLessThan(80_000);
    expect(Object.keys(h.next).every((k) => h.acts[k])).toBe(true);
  });
});
