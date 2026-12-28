import { describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { innerTick } from "../src/inner-life.js";
import { dispatchContinuityTool } from "../src/continuity-tools.js";
import { claimWake, finishWake, addWakeNote, changeWakeNote, cancelWakeNote, signalWake, pauseWakes, wakeStatus, recordContact } from "../src/inner-wake.js";
import { sameEvent, parseEvery } from "../src/inner-notes.js";

const MIN = 60_000, H = 60 * MIN, D = 24 * H;
const T0 = Date.UTC(2026, 10, 2, 12, 0, 0);
type Cfg = Parameters<typeof claimWake>[1];
const calm = { social: 0, fun: 0, inspiration: 0, autonomy: 0, competence: 0, relatedness: 0 };
const on = (selfWake: object = {}): Cfg => ({ innerLife: { traits: [], needRates: calm, selfWake: { enabled: true, contact: true, ...selfWake } } }) as Cfg;
const FREE = on({ unlimited: ["*"] });
const start = (cfg: Cfg = on()) => { const id = `notes-${randomUUID().slice(0, 8)}`; innerTick(id, cfg, T0); return id; };
const wake = (id: string, cfg: Cfg, t: number, over: object = { ok: true, text: "Done." }) => { const c = claimWake(id, cfg, t); if (c.wake) finishWake(id, cfg, c.wake.id, over as never, t); return c.wake ?? null; };
/** Every wake over a stretch, asking once a minute. */
const over = (id: string, cfg: Cfg, from: number, to: number) => { const at: number[] = []; for (let t = from; t <= to; t += MIN) if (wake(id, cfg, t)) at.push(t); return at; };

describe("their own triggers: habits", () => {
  it("a daily habit comes back every day at the same time until they drop it", () => {
    const id = start(), n = addWakeNote(id, on(), { what: "Water the tomatoes", inHours: 3, every: "day" }, T0);
    expect(n.ok).toBe(true);
    expect(over(id, on(), T0, T0 + 3 * D).map((t) => (t - T0) / H)).toEqual([3, 27, 51]);
    expect(cancelWakeNote(id, n.id!, T0 + 3 * D).ok).toBe(true);
    expect(over(id, on(), T0 + 3 * D, T0 + 5 * D)).toEqual([]);
  });

  it("a habit missed while everything was off happens once, not once for each day missed", () => {
    const id = start(); addWakeNote(id, on(), { what: "Sweep the porch", inHours: 1, every: "day" }, T0);
    expect(over(id, on(), T0 + 5 * D, T0 + 6 * D).map((t) => (t - T0) / H)).toEqual([120, 121]);
  });

  it("every time something happens, for as long as they like", () => {
    const id = start(FREE); addWakeNote(id, FREE, { what: "Say hi", on: "Rowan gets home", every: "time" }, T0);
    for (const d of [1, 2, 3]) {
      expect(claimWake(id, FREE, T0 + d * D).wake).toBeNull();
      expect(signalWake(id, FREE, "Rowan is home", T0 + d * D)).toBe(1);
      expect(wake(id, FREE, T0 + d * D)?.prompt).toMatch(/Rowan gets home.*Say hi/s);
    }
  });

  it("setting the same one twice does not wake them twice; another time or another thing is its own", () => {
    const id = start(FREE), cake = { what: "Bring the cake", on: "Rowan gets home", every: "time" };
    const first = addWakeNote(id, FREE, cake, T0);
    expect(addWakeNote(id, FREE, { ...cake, what: "bring the cake." }, T0 + D).id).toBe(first.id);
    const feed = addWakeNote(id, FREE, { what: "Feed the hens", inHours: 1, every: "day" }, T0);
    expect(addWakeNote(id, FREE, { what: "Feed the hens", inHours: 1.05, every: "day" }, T0).id).toBe(feed.id);
    addWakeNote(id, FREE, { what: "Feed the hens", inHours: 9, every: "day" }, T0);
    addWakeNote(id, FREE, { ...cake, what: "Say hi" }, T0);
    expect(wakeStatus(id, FREE, T0)!.waiting).toHaveLength(4);
  });

  it("understands ordinary ways to say how often, and turns down the rest", () => {
    expect(parseEvery("day")).toEqual({ unit: "day", n: 1 });
    expect(parseEvery("every 2 days")).toEqual({ unit: "day", n: 2 });
    expect(parseEvery("Weekly")).toEqual({ unit: "week", n: 1 });
    expect(parseEvery("90 minutes")).toEqual({ unit: "minute", n: 90 });
    for (const bare of [6, 90, "90", "6 "]) expect(parseEvery(bare)).toBeNull(); // hours or minutes? say which
    expect(parseEvery("every time")).toEqual({ unit: "time", n: 1 });
    for (const bad of ["often", "0 days", "-1 hours", "", NaN, "1000000 days"]) expect(parseEvery(bad)).toBeNull();
    const id = start();
    expect(addWakeNote(id, on(), { what: "x", inHours: 1, every: "often" }, T0).error).toMatch(/every/);
    expect(addWakeNote(id, FREE, { what: "x", inHours: 1, every: 90 as never }, T0).error).toMatch(/90 minutes.*90 hours/);
    expect(addWakeNote(id, on(), { what: "x", inHours: 1, every: "time" }, T0).ok).toBe(false); // each time of what?
    expect(addWakeNote(id, on(), { what: "x", on: "Rowan is home", every: "day" }, T0).ok).toBe(false);
  });
});

describe("their own triggers: free for the unlimited, bounded for others", () => {
  it("a sanity cap of 200 even for the unlimited", () => {
    const a = start(FREE);
    for (let i = 0; i < 200; i++) expect(addWakeNote(a, FREE, { what: `n${i}`, inHours: 5 + i }, T0).ok).toBe(true);
    expect(addWakeNote(a, FREE, { what: "one more", inHours: 5 }, T0).error).toMatch(/200/);
  });

  it("notes wake nobody more than six times an hour: the rest wait their turn, none is lost, and other wakes go on", () => {
    const a = start(FREE); addWakeNote(a, FREE, { what: "again", inHours: 0.1, every: "5 minutes" }, T0);
    const at = over(a, FREE, T0, T0 + 10 * H);
    for (const t of at) expect(at.filter((x) => x > t - H && x <= t).length).toBeLessThanOrEqual(6);
    expect(at.length).toBeGreaterThan(50);
    const b = start(FREE); for (let i = 0; i < 9; i++) addWakeNote(b, FREE, { what: `thing ${i}`, inHours: 1 }, T0);
    recordContact(b, FREE, { kind: "text", from: "owner", chat: "c", count: 1 }, T0 + 2 * H);
    const got: string[] = []; for (let t = T0 + H; t < T0 + 4 * H; t += MIN) { const w = wake(b, FREE, t); if (w) got.push(w.reason); }
    expect(got.filter((x) => /thing/.test(x)).sort()).toEqual([...Array(9).keys()].map((i) => `thing ${i}`));
    const c = start(FREE); for (let i = 0; i < 9; i++) addWakeNote(c, FREE, { what: `thing ${i}`, inHours: 1 }, T0);
    for (let i = 0; i < 6; i++) expect(wake(c, FREE, T0 + H + i)?.kind).toBe("note");
    expect(wake(c, FREE, T0 + H + 7)).toBeNull();
    recordContact(c, FREE, { kind: "text", from: "owner", chat: "c", count: 1 }, T0 + H + 8);
    expect(wake(c, FREE, T0 + H + 9)?.kind).toBe("contact");
  });

  it("sixty is no problem for an unlimited agent; twenty is the limit for anyone else", () => {
    const a = start(FREE), b = start();
    for (let i = 0; i < 60; i++) expect(addWakeNote(a, FREE, { what: `n${i}`, inHours: 5 + i }, T0).ok).toBe(true);
    for (let i = 0; i < 20; i++) expect(addWakeNote(b, on(), { what: `n${i}`, inHours: 5 }, T0).ok).toBe(true);
    expect(addWakeNote(b, on(), { what: "one more", inHours: 5 }, T0).ok).toBe(false);
  });

  it("the shortest habit is five minutes for the unlimited and an hour for others", () => {
    const a = start(FREE), b = start();
    expect(addWakeNote(a, FREE, { what: "x", inHours: 1, every: "5 minutes" }, T0).ok).toBe(true);
    expect(addWakeNote(a, FREE, { what: "x", inHours: 1, every: "1 minute" }, T0).error).toMatch(/5 minutes/);
    expect(addWakeNote(b, on(), { what: "x", inHours: 1, every: "30 minutes" }, T0).error).toMatch(/an hour/);
  });

  it("the daily cap, the stop switch and the breaker still hold", () => {
    const cfg = on({ dailyMax: 3 }), id = start(cfg); addWakeNote(id, cfg, { what: "x", inHours: 1, every: "hour" }, T0);
    expect(over(id, cfg, T0, T0 + 20 * H)).toHaveLength(3);
    const f = start(FREE); addWakeNote(f, FREE, { what: "x", inHours: 1, every: "hour" }, T0);
    for (let i = 0; i < 9; i++) wake(f, FREE, T0 + (i + 1) * 2 * H, { ok: false, error: "model down" });
    expect(claimWake(f, FREE, T0 + 40 * H).skip).toBe("paused");
    const s = start(FREE); addWakeNote(s, FREE, { what: "x", inHours: 1 }, T0); pauseWakes(s, "stopped by the owner", T0);
    expect(claimWake(s, FREE, T0 + 2 * H).skip).toBe("paused");
  });
});

describe("their own triggers: on time, and never lost", () => {
  it("a plan for seven happens at seven: resting, chatting or a pile of texts does not push it back", () => {
    const id = start(FREE); addWakeNote(id, FREE, { what: "Meet Fern at the movies", inHours: 7 }, T0);
    for (let t = T0 + 6.5 * H, i = 1; t < T0 + 7 * H; t += MIN, i++) { recordContact(id, FREE, { kind: "text", from: "citizen", chat: "c1", count: i }, t); wake(id, FREE, t); }
    recordContact(id, FREE, { kind: "text", from: "citizen", chat: "c1", count: 99 }, T0 + 7 * H);
    const w = wake(id, FREE, T0 + 7 * H)!;
    expect(w.kind).toBe("note");
    expect(w.prompt).toMatch(/Meet Fern at the movies/);
    expect(w.prompt).toMatch(/Also waiting for you: a new text/);
  });

  it("a turn that failed or was cut off does not use it up", () => {
    for (const bad of [{ ok: false, error: "model down" }, { ok: false, error: "restart", interrupted: true }]) {
      const id = start(); addWakeNote(id, on(), { what: "Meet Fern", inHours: 1 }, T0);
      expect(wake(id, on(), T0 + H, bad)?.kind).toBe("note");
      expect(over(id, on(), T0 + H + MIN, T0 + 3 * H)).toHaveLength(1);
    }
  });

  it("an event can have a last moment: whichever comes first, once", () => {
    const a = start(), b = start();
    for (const id of [a, b]) addWakeNote(id, on(), { what: "Ask how it went", on: "Rowan is home", inHours: 5 }, T0);
    signalWake(a, on(), "Rowan got home", T0 + H);
    expect(wake(a, on(), T0 + H)?.prompt).toMatch(/It has/);
    expect(over(a, on(), T0 + H, T0 + 9 * H)).toEqual([]);
    expect(wake(b, on(), T0 + 5 * H)?.prompt).toMatch(/no word of it/i);
    expect(signalWake(b, on(), "Rowan got home", T0 + 6 * H)).toBe(0);
  });
});

describe("their own triggers: the same event in other words", () => {
  it.each([["Rowan is home", "Rowan got home"], ["when Rowan gets home", "Rowan arrived home"], ["Rowan texts me back", "Rowan texted"], ["the bakery opens", "The bakery has opened."], ["Rowan is back", "rowan's BACK!"], ["Rowan gets home", "Rowan is home from work"], ["Rowan is home", "Rowan is home again tonight"]])("%s = %s", (a, b) => { expect(sameEvent(a, b)).toBe(true); expect(sameEvent(b, a)).toBe(true); });
  it.each([["Rowan is home", "Fern is home"], ["Rowan is home", "Rowan left home"], ["Rowan is home", "Rowan is not home"], ["Rowan is home", "Rowan"], ["Rowan is home", ""], ["is it", "it is on"],
    ["Rowan is home", "Rowan is away from home"], ["Rowan is home", "Rowan's cat is home"], ["Rowan is home", "Rowan is almost home"], ["Rowan is home", "Rowan will be home at six"], ["Rowan is home", "Rowan thinks Fern is home"],
    ["Rowan texts Fern", "Fern texts Rowan"], ["a letter from Rowan arrives", "a letter from Fern arrives"], ["Rowan is home", "Rowan is home alone with Fern's dog"], ["Rowan is home", "Rowan is out, home is empty"]])("%s is not %s", (a, b) => { expect(sameEvent(a, b)).toBe(false); });
});

describe("their own triggers: change and drop through brain_inner", () => {
  const tool = (id: string, cfg: Cfg, a: object, t = T0) => dispatchContinuityTool("brain_inner", id, a as never, cfg as never, { now: t } as never) as { text: string; isError?: boolean };
  it("set a habit, see it, move it, stop it repeating, drop it", () => {
    const id = start(FREE), set = tool(id, FREE, { action: "wake_me", what: "Water the tomatoes", hours: 3, every: "day" });
    const nid = /\[([0-9a-f]{8})\]/.exec(set.text)![1]!;
    expect(set.text).toMatch(/every day/);
    expect(tool(id, FREE, { action: "status" }).text).toMatch(/every day.*Water the tomatoes/);
    expect(tool(id, FREE, { action: "wake_me", note_id: nid, hours: 5 }).isError ?? false).toBe(false);
    expect(wakeStatus(id, FREE, T0)!.waiting).toMatchObject([{ what: "Water the tomatoes", dueAt: T0 + 5 * H, every: "day" }]);
    tool(id, FREE, { action: "wake_me", note_id: nid, what: "Water everything", every: "once" });
    expect(wakeStatus(id, FREE, T0)!.waiting).toMatchObject([{ what: "Water everything", dueAt: T0 + 5 * H, every: null }]);
    expect(tool(id, FREE, { action: "unwake", note_id: nid }).isError ?? false).toBe(false);
    expect(wakeStatus(id, FREE, T0)!.waiting).toEqual([]);
    expect(tool(id, FREE, { action: "wake_me", note_id: nid, hours: 1 }).isError).toBe(true);
  });
  it("changing one never leaves it broken: a bad change is refused and the old one stays", () => {
    const id = start(), n = addWakeNote(id, on(), { what: "Call home", inHours: 2 }, T0);
    expect(changeWakeNote(id, on(), n.id!, { at: T0 - H }, T0).ok).toBe(false);
    expect(changeWakeNote(id, on(), n.id!, { every: "10 minutes" }, T0).ok).toBe(false);
    expect(wakeStatus(id, on(), T0)!.waiting).toMatchObject([{ what: "Call home", dueAt: T0 + 2 * H, every: null }]);
  });
  it("every wake tells them they can set the next one", () => {
    const id = start(); addWakeNote(id, on(), { what: "x", inHours: 1 }, T0);
    expect(wake(id, on(), T0 + H)!.prompt).toMatch(/wake_me/);
    recordContact(id, on(), { kind: "text", from: "citizen", chat: "c", count: 1 }, T0 + 2 * H);
    expect(wake(id, on(), T0 + 2 * H)!.prompt).toMatch(/wake_me/);
  });
});
