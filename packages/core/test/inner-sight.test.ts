import Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import { claimWake, dispatchWakeTool, finishWake, inFront, keepSight, lookFor, see, sightBook, sightsOf, SIGHT_H, SIGHT_W } from "../src/index.js";
import { closeDb } from "../src/db.js";

const SEC = 1000, MIN = 60 * SEC, HOUR = 60 * MIN, DAY = 24 * HOUR;
const T0 = new Date(2026, 5, 1, 12).getTime();
const cfg = { innerLife: { enabled: true, selfWake: { enabled: true, restMinutes: 30, dailyMax: 24 } } } as never;
let n = 0, agent = "";
const fresh = () => (agent = `sight-${Date.now()}-${n++}`);
afterEach(() => { if (agent) closeDb(agent); });

/** A picture made of soft blobs, the same for the same seed. */
function scene(seed: number, o: { light?: number; shift?: number } = {}): number[] {
  let s = seed * 7919 + 13; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const blobs = Array.from({ length: 9 }, () => [rnd() * SIGHT_W, rnd() * SIGHT_H, 2 + rnd() * 5, rnd() * 200 - 100] as const);
  return Array.from({ length: SIGHT_W * SIGHT_H }, (_, i) => { const x = (i % SIGHT_W) + (o.shift ?? 0), y = Math.floor(i / SIGHT_W); let v = 120; for (const [bx, by, r, a] of blobs) v += a * Math.exp(-((x - bx) ** 2 + (y - by) ** 2) / (2 * r * r)); return Math.max(0, Math.min(255, Math.round(v * (o.light ?? 1)))); });
}
/** Something the size of a person, at x. */
const withFigure = (g: number[], x: number) => g.map((v, i) => (Math.abs((i % SIGHT_W) - x) < 2 && Math.floor(i / SIGHT_W) > 10 && Math.floor(i / SIGHT_W) < 19 ? 255 - v : v));
const look = (grey: number[], now: number, more = {}) => see(agent, cfg, { grey, ...more }, now)!;

describe("seeing", () => {
  it("a place never seen is new, and staying there is not", () => {
    fresh();
    expect(look(scene(1), T0)).toMatchObject({ look: true, why: "new", novelty: 1 });
    for (let s = 1; s < 30; s++) expect(look(scene(1), T0 + s * SEC)).toMatchObject({ look: false, why: "familiar", change: 0 });
  });
  it("gets used to a view, and it grows new again with time away", () => {
    fresh();
    const seen = [0, 1, 2, 3, 4, 5, 6].map((h) => { look(scene(99), T0 + h * HOUR - MIN); return look(scene(1), T0 + h * HOUR).novelty; });
    for (let i = 1; i < seen.length; i++) expect(seen[i]!).toBeLessThan(seen[i - 1]!);
    expect(seen[6]!).toBeLessThan(0.35);
    look(scene(99), T0 + 60 * DAY - MIN);
    expect(look(scene(1), T0 + 60 * DAY)).toMatchObject({ look: true, why: "new" });
  });
  it("knows a view again in other light and from a step aside, and not another view", () => {
    fresh();
    const a = look(scene(1), T0);
    expect(look(scene(1, { light: 0.7 }), T0 + 20 * SEC, { moving: true }).view).toBe(a.view);
    expect(look(scene(1, { shift: 1 }), T0 + 40 * SEC, { moving: true }).view).toBe(a.view);
    expect(look(scene(2), T0 + 60 * SEC, { moving: true }).view).not.toBe(a.view);
  });
  it("someone walking into a known view catches the eye, and it says where", () => {
    fresh();
    look(scene(1), T0); look(scene(1), T0 + 9 * SEC);
    const g = look(withFigure(scene(1), 26), T0 + 10 * SEC);
    expect(g).toMatchObject({ look: true, why: "changed" });
    expect(g.at!.x).toBeGreaterThan(0.7);
  });
  it("the picture changing because they turned their head is not something happening", () => {
    fresh();
    look(scene(1), T0); look(scene(2), T0 + 10 * SEC, { moving: true }); look(scene(1), T0 + 20 * SEC, { moving: true }); 
    for (let i = 3; i < 14; i++) look(scene(1 + (i % 2)), T0 + i * 10 * SEC, { moving: true });
    expect(look(scene(1), T0 + 140 * SEC, { moving: true }).look).toBe(false);
  });
  it("takes one look at a time, and what was passed in a hurry is still new later", () => {
    fresh();
    expect(look(scene(1), T0).look).toBe(true);
    expect(look(scene(2), T0 + SEC, { moving: true }).look).toBe(false);
    expect(look(scene(2), T0 + 6 * SEC, { moving: true })).toMatchObject({ look: true, why: "new" });
  });
  it("a face full of wall is blocked, not a view", () => {
    fresh();
    expect(look(Array(SIGHT_W * SIGHT_H).fill(90), T0)).toMatchObject({ look: false, why: "blocked", view: null });
    expect(look(scene(1), T0 + SEC, { blocked: true })).toMatchObject({ look: false, why: "blocked", view: null });
  });
  it("the same picture in another place is another view", () => {
    fresh();
    const a = look(scene(1), T0, { place: "1" }), b = look(scene(1), T0 + 10 * SEC, { place: "2" });
    expect(b.view).not.toBe(a.view); expect(b.why).toBe("new");
  });
  it("is off unless self-waking is on, and refuses a picture of the wrong size", () => {
    fresh();
    expect(see(agent, {}, { grey: scene(1) }, T0)).toBeNull();
    expect(keepSight(agent, {}, { what: "x" }, T0).ok).toBe(false);
    expect(() => see(agent, cfg, { grey: [1, 2, 3] }, T0)).toThrow();
  });
});

describe("remembering what was seen", () => {
  it("is in front of them while they look, and comes back with the feeling when they return", () => {
    fresh();
    const g = look(scene(1), T0);
    expect(inFront(agent, cfg, T0)).toBeNull();
    keepSight(agent, cfg, { view: g.view, what: "A pond with a heron.", felt: "Quiet. I want to come back.", picture: "p/1.jpg" }, T0);
    expect(inFront(agent, cfg, T0 + SEC)).toEqual({ text: "In front of you: A pond with a heron.", picture: "p/1.jpg" });
    expect(inFront(agent, cfg, T0 + 5 * MIN)).toBeNull(); // the eyes have been closed
    look(scene(1), T0 + 3 * DAY);
    expect(inFront(agent, cfg, T0 + 3 * DAY)!.text).toMatch(/as you remember it from about 3 days ago: A pond with a heron\. You felt: Quiet/);
    expect(sightsOf(agent, cfg, { about: "heron" })).toHaveLength(1);
    expect(sightsOf(agent, cfg, { about: "castle" })).toHaveLength(0);
  });
});

describe("look at that", () => {
  it("finds a thing by name where they last saw it, and nothing they have never seen", () => {
    fresh();
    keepSight(agent, cfg, { what: "A street.", picture: "p/1", things: [{ what: "Algen's Curiosities shop", x: 0.8, y: 0.4 }, { what: "bakery shop", x: 0.2, y: 0.5 }] }, T0);
    keepSight(agent, cfg, { what: "Another street.", picture: "p/2", things: [{ what: "flower shop", x: 0.5, y: 0.5 }, { what: "off the picture", x: 3, y: 0.5 }] }, T0 + MIN);
    expect(lookFor(agent, cfg, "Algen's shop")).toMatchObject({ picture: "p/1", x: 0.8, y: 0.4 });
    expect(lookFor(agent, cfg, "the shop")).toMatchObject({ picture: "p/2", what: "flower shop" });
    expect(lookFor(agent, cfg, "the castle")).toBeNull();
    expect(lookFor(agent, cfg, "off the picture")).toBeNull();
    expect(lookFor(agent, cfg, "")).toBeNull();
  });
});

it("what keeps stirring in the same picture gets boring, and someone walking into it does not", () => {
  fresh();
  const a = scene(3), b = a.map((v, i) => (i % SIGHT_W > 3 && i % SIGHT_W < 8 && Math.floor(i / SIGHT_W) > 12 && Math.floor(i / SIGHT_W) < 17 ? (v + 90) % 256 : v)); // a small thing going back and forth
  let looks = 0; for (let s = 0; s < 600; s++) if (look(s % 2 ? a : b, T0 + s * SEC).look) looks++;
  expect(look(b, T0 + 600 * SEC).change).toBeGreaterThan(0.01); expect(looks).toBeGreaterThan(1); expect(looks).toBeLessThan(9);
  const big = a.map((v, i) => (i % SIGHT_W > 14 && i % SIGHT_W < 24 ? 255 - v : v));
  expect(look(big, T0 + 601 * SEC)).toMatchObject({ look: true });
});

describe("waking for something they saw", () => {
  const saw = (id: string) => ({ moving: false, saw: { id, what: "A heron by the pond.", picture: "p/1.jpg" } });
  it("wakes once for one thing, with the picture, and not without limit", () => {
    fresh();
    const w = claimWake(agent, cfg, T0, { world: saw("a") }).wake!;
    expect(w).toMatchObject({ kind: "world", key: "world-saw:a", picture: "p/1.jpg" });
    expect(w.prompt).toContain("A heron by the pond.");
    finishWake(agent, cfg, w.id, { ok: true, text: "I went closer." }, T0 + MIN);
    expect(claimWake(agent, cfg, T0 + 2 * MIN, { world: saw("a") }).wake?.key).not.toBe("world-saw:a");
    let woke = 1;
    for (let i = 0; i < 12; i++) { const at = T0 + (i + 1) * HOUR / 2, x = claimWake(agent, cfg, at, { world: saw(`b${i}`) }).wake; if (x?.key.startsWith("world-saw:")) woke++; if (x) finishWake(agent, cfg, x.id, { ok: true, text: "ok" }, at + MIN); }
    expect(woke).toBe(6);
  });
});

describe("over the brain service", () => {
  it("see, sight_keep and sights", () => {
    fresh();
    const call = (args: Record<string, unknown>) => { return dispatchWakeTool(agent, cfg, args); };
    const g = JSON.parse(call({ action: "see", view: { grey: scene(1) } }).text);
    expect(g).toMatchObject({ look: true, why: "new" });
    expect(JSON.parse(call({ action: "sight_keep", sight: { view: g.view, what: "A lamp." } }).text).ok).toBe(true);
    expect(JSON.parse(call({ action: "sights" }).text)).toMatchObject({ sights: [{ what: "A lamp." }], inFront: { text: "In front of you: A lamp." } });
    expect(call({ action: "see", view: { grey: [1] } }).text).toMatch(/768 numbers/);
  });
});

it("a book of their own for a brain that can't hold sights yet: the same answers, and nothing but the tables of sight", () => {
  const db = new Database(":memory:"), b = sightBook(db), g = b.see({ grey: scene(1) }, T0);
  expect(g).toMatchObject({ look: true, why: "new" });
  expect(b.keep({ view: g.view, what: "A lamp.", things: [{ what: "a lamp", x: 0.2, y: 0.5 }], picture: "p1" }, T0)).toMatchObject({ ok: true });
  expect(b.inFront(T0 + 1000)?.text).toBe("In front of you: A lamp."); expect(b.find("the lamp")).toMatchObject({ x: 0.2, picture: "p1" });
  expect((db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as Array<{ name: string }>).map((t) => t.name)).toEqual(["inner_eyes", "inner_sights", "inner_views"]);
  sightBook(db); db.close();
});
