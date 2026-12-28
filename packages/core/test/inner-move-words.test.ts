import { describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { readMoveWords, moveSteps } from "../src/inner-move-words.js";
import { checkMove, type Body } from "../src/inner-moves.js";
import { dispatchWakeTool, dropMove, keepMove, movesOf } from "../src/inner-wake.js";

const arm = { poses: ["up", "down", "out"], turns: { lift: [-60, 180] as [number, number] } };
const BODY: Body = { "left arm": arm, "right arm": arm, head: { poses: ["back", "level"] }, "whole body": { poses: ["stand", "spin", "jump", "roll"] } };
const steps = (w: string, b = BODY) => { const r = moveSteps(w, b); if ("error" in r) return r.error; const c = checkMove({ name: "xx", steps: r.steps }, b); return c.ok ? c.steps : c.error; };

describe("a move in plain words", () => {
  it.each<[string, unknown]>([
    ["make up a dance called rain dance: arms up, then spin", { do: "new", name: "rain dance", words: "arms up, then spin" }],
    ["Invent a new move, \"sun jump\": jump", { do: "new", name: "sun jump", words: "jump" }],
    ["make up a move: jump", { do: "new", name: "", words: "jump" }],
    ["call that my sun jump", { do: "name", name: "sun jump" }], ["save that dance as storm", { do: "name", name: "storm" }],
    ["forget my rain dance", { do: "forget", name: "rain dance" }],
    ["go to the pond", null], ["call Wren", null], ["dance", null], ["make up with Tripp", null],
  ])("%s", (t, r) => { expect(readMoveWords(t)).toEqual(r); });
  it("no steps is said, with how to", () => { expect(readMoveWords("make up a dance called storm")).toMatchObject({ do: "unclear", why: expect.stringMatching(/storm: arms up/) }); });
  it("then is the next step, and is at once", () => {
    expect(steps("both arms up and head back, then spin quickly, then put your left arm out for 2 seconds")).toEqual([
      { hold: { "left arm": "up", "right arm": "up", head: "back" }, seconds: 1 }, { hold: { "whole body": "spin" }, seconds: 0.4 }, { hold: { "left arm": "out" }, seconds: 2 }]);
    expect(steps("lift left arm 90 degrees, right arm lift -30")).toEqual([{ hold: { "left arm": { lift: 90 }, "right arm": { lift: -30 } }, seconds: 1 }]);
    expect(steps("jump, then roll, then all of it again")).toHaveLength(4); expect(steps("jump, then roll, then repeat twice")).toHaveLength(6);
  });
  it("what this body can't do is said, with what it can", () => {
    expect(steps("tail up")).toMatch(/nothing in this body does "tail up".*left arm/); expect(steps("head sideways")).toMatch(/head can't go "sideways".*back/);
    expect(steps("left arm lift 400")).toMatch(/can't turn that way/); expect(steps("jump, then repeat nine times")).toMatch(/nothing in this body/); expect(steps("again")).toMatch(/nothing to do again/);
  });
  it("on a body of drawings, each step is the nearest one, and kept as it was meant", () => {
    const b: Body = { pose: { drawn: true, poses: ["standing", "wave", "arms up"] } };
    expect(steps("arms up, then bow deeply", b)).toEqual([{ hold: { pose: "arms up" }, seconds: 1 }, { hold: { pose: "standing" }, seconds: 1, meant: { pose: "bow deeply" } }]);
  });
  it("a body that takes any words gets the step as it was said, and what it has a pose for stays that", () => {
    const b: Body = { ...BODY, "whole body": { poses: ["stand", "spin"], free: true } };
    expect(steps("Crouch low and sway for 2 seconds, then spin, then left arm in circles, then left arm up", b)).toEqual([
      { hold: { "whole body": "Crouch low and sway" }, seconds: 2 }, { hold: { "whole body": "spin" }, seconds: 1 }, { hold: { "whole body": "left arm in circles" }, seconds: 1 }, { hold: { "left arm": "up" }, seconds: 1 }]);
    const own = (how: unknown) => checkMove({ name: "xx", steps: [{ "whole body": how }] }, b);
    expect(own("Kick, THEN duck!")).toMatchObject({ ok: true, steps: [{ hold: { "whole body": "Kick, THEN duck!" } }] });
    for (const bad of ["x".repeat(201), "a\nb", " ", { exec: 1 }]) expect(own(bad).ok).toBe(false);
    expect(checkMove({ name: "xx", steps: [{ head: "in circles" }] }, b).ok).toBe(false);
  });
  it("where every part takes any words, they go to the part that was named, and the rest to the whole body", () => {
    const b = Object.fromEntries(Object.entries(BODY).map(([k, v]) => [k, { ...v, free: true }])) as Body;
    expect(steps("your left arm in Big circles and head back, then sway low, then wave your right arm, then arms like wings, then left arm lift 90", b).valueOf()).toEqual([
      { hold: { "left arm": "in Big circles", head: "back" }, seconds: 1 }, { hold: { "whole body": "sway low" }, seconds: 1 }, { hold: { "right arm": "wave your right arm" }, seconds: 1 },
      { hold: { "left arm": "like wings", "right arm": "like wings" }, seconds: 1 }, { hold: { "left arm": { lift: 90 } }, seconds: 1 }]);
  });
  it("a move can be let go of", () => {
    const a = `moss-${randomUUID().slice(0, 6)}`, cfg = { innerLife: { selfWake: true } } as never;
    keepMove(a, cfg, { name: "Rain Dance", like: "", steps: [{ hold: { head: "back" }, seconds: 1 }] }); expect(dropMove(a, cfg, "storm")).toBe(false);
    expect(JSON.parse(dispatchWakeTool(a, cfg, { action: "move_drop", name: "rain dance" }).text)).toEqual({ known: true }); expect(movesOf(a, cfg)).toEqual([]);
  });
});
