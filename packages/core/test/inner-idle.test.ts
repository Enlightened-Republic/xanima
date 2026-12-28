import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { claimWake, closeDb, finishWake, innerTick, type BrainConfig } from "../src/index.js";

const H = 3600_000, NOON = new Date(2026, 5, 10, 12).getTime(), world = { place: "the hill" };
const calm = Object.fromEntries(["social", "fun", "inspiration", "rest", "autonomy", "competence", "relatedness"].map((n) => [n, 0]));
const cfg = (selfWake: object = {}) => ({ innerLife: { traits: [], needRates: calm, selfWake: { enabled: true, ...selfWake } } }) as Partial<BrainConfig>;
/** Somebody whose last turn ended at noon, and who wants for nothing. */
const content = (c = cfg()) => {
  const id = `idle-${randomUUID().slice(0, 6)}`; innerTick(id, c, NOON);
  const w = claimWake(id, c, NOON, { world: { ...world, heard: [{ id: "s1", says: "Hey.", from: "Moss" }] } }).wake!; finishWake(id, c, w.id, { ok: true, text: "Hey." }, NOON);
  return id;
};
const first = (id: string, c: Partial<BrainConfig>, from: number, to: number, w: object | null = world) => { for (let t = from; t <= to; t += H / 12) { const k = claimWake(id, c, t, w ? { world: w as never } : {}).wake; if (k) return { ...k, t }; } return null; };

describe("nothing going on", () => {
  it("content, with a body somewhere: after a while they think of the next thing", () => {
    const id = content(), w = first(id, cfg(), NOON + H / 12, NOON + 5 * H)!;
    expect(w.reason).toBe("nothing going on"); expect(w.t - NOON).toBeGreaterThan(1.1 * H); expect(w.t - NOON).toBeLessThan(2 * H);
    expect(w.prompt).toMatch(/^Nothing has happened for .* You're still at the hill\. What do you feel like now\?/);
    // Letting it pass is fine, and then it takes longer.
    finishWake(id, cfg(), w.id, { ok: true, text: "I'll let it pass." }, w.t);
    expect(first(id, cfg(), w.t + H / 12, w.t + 8 * H)!.t - w.t).toBeGreaterThan(2.2 * H); closeDb(id);
  });
  it("somebody brand new doesn't wait for a need either", () => {
    const id = `idle-${randomUUID().slice(0, 6)}`; innerTick(id, cfg(), NOON);
    expect(first(id, cfg(), NOON, NOON + 3 * H)?.reason).toBe("nothing going on"); closeDb(id);
  });
  it("late it says so, at night nobody is woken for it, and the morning is a new day", () => {
    const id = content(), day = NOON - 12 * H; finishWake(id, cfg(), claimWake(id, cfg(), day + 19.8 * H, { world: { ...world, heard: [{ id: "s2", says: "Night.", from: "Moss" }] } }).wake!.id, { ok: true, text: "Night." }, day + 19.8 * H);
    const late = first(id, cfg(), day + 20 * H, day + 23 * H)!; expect(late.prompt).toContain("It's getting late."); finishWake(id, cfg(), late.id, { ok: true, text: "DO: go home" }, late.t);
    const next = first(id, cfg(), Math.max(late.t + H, day + 23 * H), day + 34 * H)!; expect(new Date(next.t).getHours()).toBe(7); expect(next.prompt).toContain("A new day. You're at the hill."); closeDb(id);
  });
  it("not without a body, not on the way, not when it is off, and it counts toward the day", () => {
    for (const [c, w] of [[cfg(), null], [cfg(), { ...world, moving: true }], [cfg({ idleMinutes: 0 }), world], [cfg({ dailyMax: 0 }), world]] as const) { const id = content(c); expect(first(id, c, NOON + H, NOON + 6 * H, w)).toBeNull(); closeDb(id); }
  });
  it("a day full of things to do lasts until the evening", () => {
    const id = content(), day = NOON + 12 * H, at: number[] = [];
    for (let t = day + 7 * H; t < day + 23 * H; t += H / 12) { // every five minutes something is over
      const w = claimWake(id, cfg({ dailyMax: 16 }), t, { world: { ...world, finished: { id: `a${at.length}`, ok: false, what: "The kite came down." } } as never }).wake;
      if (w) { at.push((t - day) / H); finishWake(id, cfg(), w.id, { ok: true, text: "DO: fly a kite" }, t); }
    }
    expect(at.length).toBe(16); expect(at.filter((h) => h < 12).length).toBeLessThan(9); expect(at.filter((h) => h >= 17).length).toBeGreaterThan(3);
    expect(Math.max(...at.slice(1).map((h, i) => h - at[i]!))).toBeLessThan(2); closeDb(id);
  });
});
