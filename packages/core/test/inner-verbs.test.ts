import { describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { readVerb } from "../src/inner-verbs.js";
import { claimWake, deliverIn, dispatchWakeTool, finishWake, sayVerb, signalWake, takeOut, wakeStatus } from "../src/inner-wake.js";
import { innerTick } from "../src/inner-life.js";

const MIN = 60_000, H = 60 * MIN, T0 = new Date(2026, 10, 2, 13, 0, 0).getTime();
const clock = (day: number, h: number, m = 0) => new Date(2026, 10, day, h, m).getTime();
const CFG = { innerLife: { traits: [], needRates: { social: 0, fun: 0, inspiration: 0, autonomy: 0, competence: 0, relatedness: 0 }, selfWake: { enabled: true, unlimited: ["*"] } } } as Parameters<typeof claimWake>[1];

describe("what it is", () => {
  it.each<[string, object]>([
    ["remind me in two hours to check the bread", { what: "check the bread", at: T0 + 2 * H }],
    ["remind me to check the bread in 20 minutes", { what: "check the bread", at: T0 + 20 * MIN }],
    ["Remind me to water the plants in half an hour.", { what: "water the plants", at: T0 + 30 * MIN }],
    ["remind me at 7 to eat", { what: "eat", at: clock(2, 19) }],
    ["remind me to eat at 11", { what: "eat", at: clock(2, 23) }],
    ["remind me to eat at 12:30", { what: "eat", at: clock(3, 0, 30) }],
    ["remind me tomorrow to call Wren", { what: "call Wren", at: clock(3, 9) }],
    ["remind me to call Wren tomorrow at 3", { what: "call Wren", at: clock(3, 15) }],
    ["remind me at 9am tomorrow about the sign", { what: "the sign", at: clock(3, 9) }],
    ["remind me tonight to look at the stars", { what: "look at the stars", at: clock(2, 20) }],
    ["remind me every day at 9am to open the shop", { what: "open the shop", at: clock(3, 9), every: "day" }],
    ["remind me when Wren's awake to ask about lunch", { what: "ask about lunch", on: "Wren is back" }],
    ["remind me to ask about lunch when Wren wakes up", { what: "ask about lunch", on: "Wren is back" }],
    ["remind me when the bread is done, take it out", { what: "take it out", on: "the bread is done" }],
    ["remind me to wave whenever Tripp is back", { what: "wave", on: "Tripp is back", every: "time" }],
    ["wake me in an hour", { what: "you asked to be woken now", at: T0 + H }],
  ])("%s", (text, note) => { const v = readVerb(text, T0); expect(v).toMatchObject({ do: "remind" }); expect((v as { note: object }).note).toEqual(note); });
  it.each<[string, object]>([
    ["invite Wren to a film at 7", { who: ["Wren"], what: "a film", at: clock(2, 19) }],
    ["invite Wren, Tripp and Mila to sit at the pond in an hour", { who: ["Wren", "Tripp", "Mila"], what: "sit at the pond", place: "the pond", at: T0 + H }],
    ["invite Wren to the bench", { who: ["Wren"], what: "meet at the bench", place: "the bench" }],
    ["invite Wren over for cocoa", { who: ["Wren"], what: "cocoa" }],
  ])("%s", (text, ask) => { expect((readVerb(text, T0) as { ask: object }).ask).toEqual(ask); });
  it("says what is missing", () => {
    expect(readVerb("remind me to eat", T0)).toMatchObject({ do: "unclear", why: expect.stringMatching(/say when/) });
    expect(readVerb("remind me in an hour", T0)).toMatchObject({ do: "unclear" });
    expect(readVerb("remind me at 45 to eat", T0)).toMatchObject({ do: "unclear" });
    expect(readVerb("invite Wren to a film when the rain stops", T0)).toMatchObject({ do: "unclear" });
  });
  it.each(["go to the pond", "say hello to Wren", "ask Wren to pass the salt", "wave at Tripp", "wake Wren", "invite", "say yes", ""])("not one of these: %s", (t) => { expect(readVerb(t, T0)).toBeNull(); });
});

describe("done", () => {
  const agent = (n: string) => { const id = `${n}-${randomUUID().slice(0, 6)}`; innerTick(id, CFG, T0); return id; };
  it("a reminder comes back when it was asked for, and asking twice is one reminder", () => {
    const a = agent("moss");
    expect(sayVerb(a, CFG, "remind me in two hours to check the bread", T0)).toMatchObject({ ok: true, did: expect.stringMatching(/in two hours: check the bread/) });
    sayVerb(a, CFG, "remind me in two hours to check the bread", T0 + 1000);
    expect(claimWake(a, CFG, T0 + H).wake).toBeNull();
    const w = claimWake(a, CFG, T0 + 2 * H + MIN).wake!;
    expect(w.prompt).toMatch(/check the bread/); finishWake(a, CFG, w.id, { ok: true, text: "Done." }, T0 + 2 * H + MIN);
    expect(claimWake(a, CFG, T0 + 3 * H).wake).toBeNull();
  });
  it("when Wren's awake is what a host calls Wren is back", () => {
    const a = agent("moss"); sayVerb(a, CFG, "remind me when Wren's awake to ask about lunch", T0);
    expect(signalWake(a, CFG, "Tripp is back", T0 + H)).toBe(0); expect(signalWake(a, CFG, "Wren is back", T0 + H)).toBe(1);
  });
  it("an invitation is asked and answered by name, and yes to nobody is just talk", () => {
    const moss = agent("moss"), wren = agent("wren");
    expect(sayVerb(wren, CFG, "say yes to Moss", T0)).toBeNull();
    expect(sayVerb(moss, CFG, "invite Wren to a film in an hour", T0)).toMatchObject({ ok: true });
    const m = takeOut(moss, CFG)[0]!; deliverIn(wren, CFG, { id: m.id, from: moss, fromName: "Moss", to: "Wren", body: m.body }, T0);
    expect(sayVerb(wren, CFG, "say yes to Tripp", T0)).toBeNull();
    expect(sayVerb(wren, CFG, "say yes to Moss: I'll bring snacks", T0)).toEqual({ ok: true, did: "said yes to: a film" });
    expect(takeOut(wren, CFG)[0]!.body).toMatchObject({ kind: "answer", yes: true, text: "I'll bring snacks" });
    expect(wakeStatus(wren, CFG, T0)!.together).toHaveLength(1);
  });
  it("nothing when self-waking is off, and the same over the service", () => {
    const a = agent("moss");
    expect(sayVerb(a, { innerLife: true } as never, "remind me in an hour to eat", T0)).toBeNull();
    expect(JSON.parse(dispatchWakeTool(a, CFG, { action: "say", text: "remind me in an hour to eat" }, T0).text)).toMatchObject({ said: { ok: true } });
    expect(JSON.parse(dispatchWakeTool(a, CFG, { action: "say", text: "sit down" }, T0).text)).toEqual({ said: null });
  });
});
