import { describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { createCommitment, listCommitments, runCommitmentCheck } from "../src/plans.js";
import { deedsIn, noticePromises, promisesIn, saidPromises, whenIn } from "../src/inner-promises.js";
import { getDb } from "../src/db.js";

const H = 3600_000, D = 24 * H;
const T0 = new Date(2026, 10, 2, 12, 0, 0).getTime(); // a Monday
const what = (s: string) => promisesIn(s, T0).map((p) => p.what);
const id = () => { const a = `prom-${randomUUID().slice(0, 8)}`; getDb(a); return a; };

describe("reading a promise", () => {
  it("knows one when it is said", () => {
    expect(what("I'll bring your record back tomorrow.")).toEqual(["bring your record back"]);
    expect(what("Sure, I'll fix Fern's gate this weekend.")).toEqual(["fix Fern's gate"]);
    expect(what("I promise I'll come to the show.")).toEqual(["come to the show"]);
    expect(what("I promise to water the plants.")).toEqual(["water the plants"]);
    expect(what("Lovely evening. I will send Tripp the drawing.")).toEqual(["send Tripp the drawing"]);
    expect(what("Okay, I’ll paint the sign for you.")).toEqual(["paint the sign for you"]);
    expect(promisesIn("Deal, I'll do it tonight.", T0)).toMatchObject([{ what: "do it", asked: true }]);
  });
  it("leaves alone what isn't one", () => {
    for (const s of ["I'll check the file now.", "First I'll read the config.", "I'll be here.", "I'll let you know.", "Maybe I'll paint tomorrow.", "I'll try to come tomorrow.", "If it rains I'll stay in tomorrow.", "I'll bring it if you want.", "Should I bring it tomorrow?", "I'll never tell you.",
      "I'll admit you were right.", "I'll have the soup.", "Tripp said I'll bring the record tomorrow.", "I'll say it to you straight.", "You'll love it tomorrow.", "I'll run the tests."]) expect(what(s), s).toEqual([]);
  });
  it("reads the time that was named", () => {
    const at = (s: string) => whenIn(s, T0)?.at;
    expect(at("tomorrow")).toBe(new Date(2026, 10, 3, 23, 59).getTime());
    expect(at("tonight")).toBe(new Date(2026, 10, 2, 23, 59).getTime());
    expect(at("by friday")).toBe(new Date(2026, 10, 6, 23, 59).getTime());
    expect(at("on monday")).toBe(new Date(2026, 10, 9, 23, 59).getTime());
    expect(at("this weekend")).toBe(new Date(2026, 10, 8, 23, 59).getTime());
    expect(at("in 2 hours")).toBe(T0 + 2 * H);
    expect(at("later")).toBe(null);
    expect(whenIn("paint the gate", T0)).toBe(null);
  });
  it("knows what is done from what is only started", () => {
    expect(deedsIn("I brought Tripp the record. It was raining.")).toEqual(["I brought Tripp the record."]);
    expect(deedsIn("Finally finished the gate!")).toHaveLength(1);
    for (const s of ["I almost finished the gate.", "I haven't painted it.", "I started the gate.", "Did I bring it?", "I need to paint it.", "I liked the gate."]) expect(deedsIn(s), s).toEqual([]);
  });
});

describe("a promise keeps itself", () => {
  it("is kept when said and off their mind when done, by nobody filing it", () => {
    const a = id();
    expect(noticePromises(a, { text: "I'll bring your record back tomorrow.", to: "Tripp" }, T0).made).toEqual(["bring your record back"]);
    expect(saidPromises(a, T0)).toMatchObject([{ title: "bring your record back", counterparty: "tripp", overdue: false }]);
    expect(saidPromises(a, T0 + 2 * D)[0]!.overdue).toBe(true);
    expect(noticePromises(a, { text: "I painted the gate.", to: "self" }, T0 + D).kept).toEqual([]);
    expect(noticePromises(a, { text: "I brought Tripp's record back.", to: "self" }, T0 + D).kept).toEqual(["bring your record back"]);
    expect(listCommitments(a, { status: "done" })).toHaveLength(1);
  });
  it("said twice is one, and the new time counts", () => {
    const a = id();
    noticePromises(a, { text: "I'll paint the gate for you.", to: "Fern" }, T0);
    noticePromises(a, { text: "I'll paint the gate for you tomorrow.", to: "Fern" }, T0 + H);
    expect(saidPromises(a, T0 + H)).toHaveLength(1);
    expect(saidPromises(a, T0 + H)[0]!.due_at).toBe(new Date(2026, 10, 3, 23, 59).getTime());
  });
  it("'I'll do it' carries what was asked, as a quote, and is nothing without it", () => {
    const a = id();
    expect(noticePromises(a, { text: "I'll do it.", to: "user" }, T0).made).toEqual([]);
    noticePromises(a, { text: "I'll do it.", to: "user", asked: "Can you hang the \"open\" sign\nat the bakery?" }, T0);
    expect(saidPromises(a, T0)[0]!.title).toBe("do it (asked: \"Can you hang the 'open' sign at the bakery?\")");
    expect(noticePromises(a, { text: "I hung the open sign at the bakery.", to: "user" }, T0 + H).kept).toHaveLength(1);
  });
  it("one nobody came back to fades; one they wrote down does not, and is never closed for them", () => {
    const a = id();
    createCommitment(a, { title: "paint the garden gate", to: "Fern", now: T0 });
    noticePromises(a, { text: "I'll bake Moss a pie.", to: "Moss" }, T0);
    expect(noticePromises(a, { text: "I painted the garden gate.", to: "self" }, T0 + H).kept).toEqual([]);
    expect(noticePromises(a, { text: "Quiet day.", to: "self" }, T0 + 15 * D).faded).toEqual(["bake Moss a pie"]);
    expect(listCommitments(a, { status: "open" }).map((c) => c.title)).toEqual(["paint the garden gate"]);
  });
  it("when two fit the same, neither is closed", () => {
    const a = id();
    noticePromises(a, { text: "I'll paint the red gate for Fern. I'll paint the blue gate for Fern.", to: "Fern" }, T0);
    expect(saidPromises(a, T0)).toHaveLength(2);
    expect(noticePromises(a, { text: "I painted the gate for Fern.", to: "Fern" }, T0 + H).kept).toEqual([]);
  });
  it("does not turn into a task nudge", () => {
    const a = id();
    noticePromises(a, { text: "I'll bring your record back tomorrow.", to: "Tripp" }, T0);
    expect(runCommitmentCheck(a, {}, T0 + 3 * D).nudged).toBe(null);
  });
});
