import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { innerSleep, innerSnapshot, innerTick } from "../src/inner-life.js";
import { claimWake, dispatchWakeTool } from "../src/inner-wake.js";

const MIN = 60_000, H = 60 * MIN, T0 = Date.UTC(2026, 10, 2, 9);
type Cfg = Parameters<typeof claimWake>[1];
const cfg = { innerLife: { traits: [], selfWake: { enabled: true } } } as Cfg;
/** Somebody who has had two days of nothing. */
const dull = () => { const id = `lived-${randomUUID().slice(0, 6)}`; for (let h = 48; h >= 0; h -= 6) innerTick(id, cfg, T0 - h * H); return id; };
const need = (id: string, n: string, now: number) => innerSnapshot(id, cfg, now)!.needs.find((x) => x.need === n)!.level;
let k = 0;
const does = (id: string, what: string, now: number, ok = true, act = `a${k++}`) => dispatchWakeTool(id, cfg, { action: "practise", practice: { id: act, what, ok } }, now);

describe("doing something does something", () => {
  const DAY = ["go to the hill", "fly the old kite", "go to the workshop", "paint a picture of the pond", "play the guitar", "go to the bakery", "help knead the dough", "make tea"];
  const talks = (id: string, n: number, now: number) => { for (let i = 0; i < n; i++) dispatchWakeTool(id, cfg, { action: "hear", world: { place: "the bench", heard: [{ id: `t${k++}`, says: `And then ${i}?`, from: "Moss", fromId: "m1" }] } }, now + i * MIN); };
  it("days with things to do and a friend in them keep somebody well; days alone don't", () => {
    const week = (friend: boolean) => {
      const id = `lived-${randomUUID().slice(0, 6)}`, moods: string[] = []; innerTick(id, cfg, T0);
      for (let d = 0; d < 7; d++) {
        DAY.forEach((x, i) => { const now = T0 + (d * 24 + i * 1.5) * H; does(id, x, now); if (friend && i % 4 === 2) talks(id, 4, now); });
        moods.push(innerSnapshot(id, cfg, T0 + (d * 24 + 12) * H)!.moodState.rung); innerSleep(id, cfg, T0 + (d * 24 + 19) * H);
      }
      return moods;
    };
    expect(week(true).filter((m) => m === "sad" || m === "low")).toEqual([]);
    expect(week(false).at(-1)).toBe("sad");
  });
  it("a full day with a friend lifts somebody who was bored and sad, without a word filed", () => {
    const id = dull(), before = innerSnapshot(id, cfg, T0)!;
    expect(before.moodState.rung).toBe("sad"); expect(need(id, "fun", T0)).toBe(0);
    DAY.forEach((x, i) => does(id, x, T0 + i * H)); talks(id, 8, T0 + 7 * H);
    const after = innerSnapshot(id, cfg, T0 + 8 * H)!;
    expect(need(id, "fun", T0 + 8 * H)).toBeGreaterThan(0.5); expect(need(id, "inspiration", T0 + 8 * H)).toBeGreaterThan(0.5);
    expect(after.mood - before.mood).toBeGreaterThan(2);
  });
  it("nobody gets happier without end, and the same thing over and over gives less", () => {
    const id = dull(), gain = (now: number) => { const was = need(id, "fun", now); does(id, "fly the old kite", now); return (need(id, "fun", now) - was) / (1 - was); };
    const first = gain(T0); for (let i = 1; i < 12; i++) gain(T0 + i * 20 * MIN);
    expect(first).toBeCloseTo(0.4, 2); expect(gain(T0 + 5 * H)).toBeLessThan(0.3); expect(need(id, "fun", T0 + 5 * H)).toBeLessThan(1);
  });
  it("a new place inspires, the same place again doesn't", () => {
    const id = dull(); does(id, "go to the hill", T0); const once = need(id, "inspiration", T0); does(id, "go to the hill", T0 + MIN); const twice = need(id, "inspiration", T0 + MIN);
    expect(once).toBeGreaterThan(0.4); expect(twice - once).toBeLessThan(0.1);
  });
  it("what didn't work, and the same act sent twice, give nothing more", () => {
    const id = dull(); does(id, "fly the old kite", T0, false); expect(need(id, "fun", T0)).toBe(0);
    does(id, "fly the old kite", T0, true, "one"); const was = need(id, "fun", T0); does(id, "fly the old kite", T0, true, "one"); expect(need(id, "fun", T0)).toBe(was);
  });
  it("company: each thing said to them closes a part of being alone", () => {
    const id = dull(), says = (n: number) => dispatchWakeTool(id, cfg, { action: "hear", world: { place: "the bench", heard: [{ id: `s${n}`, says: `And then ${n}?`, from: "Moss", fromId: "m1" }] } }, T0 + n * MIN);
    says(1); const hello = need(id, "social", T0 + MIN); for (let i = 2; i < 9; i++) says(i);
    expect(hello).toBeGreaterThan(0.1); expect(hello).toBeLessThan(0.35); expect(need(id, "social", T0 + 9 * MIN)).toBeGreaterThan(0.55);
  });
  it("a night's sleep takes the edge off", () => { const id = dull(); innerSleep(id, cfg, T0); expect(need(id, "fun", T0)).toBeCloseTo(0.5, 1); });
});
