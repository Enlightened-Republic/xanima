import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { innerTick } from "../src/inner-life.js";
import { claimWake, finishWake, keepIntent, recordContact, selfWakeConfig, withPace, type Whereabouts } from "../src/inner-wake.js";
import { contactConfig } from "../src/inner-contact.js";

const MIN = 60_000, H = 60 * MIN, DAY0 = new Date(2026, 10, 2, 0, 0, 0).getTime();
type Cfg = Parameters<typeof claimWake>[1];
const on = (selfWake: object = {}): Cfg => ({ innerLife: { traits: [], selfWake: { enabled: true, ...selfWake } } }) as Cfg;
const fresh = () => `pace-${randomUUID().slice(0, 8)}`;
const FREE = { restMinutes: 15, idleMinutes: 20, overSeconds: 20, talksPerHour: 1000, sleeps: true };

/** A day, one pulse a minute. `walks`: after each turn they go somewhere for this many minutes, and want to hear when they are there. */
function day(id: string, cfg: Cfg, walks = 0): number[] {
  const at: number[] = []; let until = 0, n = 0, act = "";
  innerTick(id, cfg, DAY0);
  for (let t = DAY0 + MIN; t <= DAY0 + 24 * H; t += MIN) {
    if (act && t >= until) { keepIntent(id, cfg, { id: act, acts: [`go to place ${n}`], at: 0, tell: true, end: { id: act, ok: true } }); act = ""; }
    const w = claimWake(id, cfg, t, { world: { place: "the pond", moving: t < until } as Whereabouts }).wake;
    if (!w) continue;
    at.push((t - DAY0) / H); finishWake(id, cfg, w.id, { ok: true, text: "I went for a walk." }, t + 20_000); keepIntent(id, cfg, null);
    if (walks) { act = `a${++n}`; until = t + walks * MIN; keepIntent(id, cfg, { id: act, acts: [`go to place ${n}`], at: 0, tell: true }); }
  }
  return at;
}

describe("a pace of their own", () => {
  it("is for the one it names, and everybody else keeps theirs", () => {
    const cfg = on({ dailyMax: 9, perAgent: { Moss: { ...FREE, dailyMax: "x" }, fern: null } });
    expect(selfWakeConfig(cfg, "moss")).toMatchObject({ ...FREE, dailyMax: 9 }); expect(selfWakeConfig(cfg, "fern")).toEqual(selfWakeConfig(cfg)); expect(selfWakeConfig(cfg)).toMatchObject({ restMinutes: 30, idleMinutes: 90, overSeconds: 60, talksPerHour: 40, contactOnly: false, sleeps: false });
  });
  it("a day: as before, with a pace of their own, and always on the way somewhere", () => {
    const was = day(fresh(), on()), a = fresh(), free = day(a, on({ unlimited: [a], perAgent: { [a]: FREE } })), b = fresh(), out = day(b, on({ unlimited: [b], perAgent: { [b]: FREE } }), 5);
    console.log("wakes in a day:", { was: was.length, free: free.length, out: out.length });
    expect(was.length).toBeLessThanOrEqual(12); expect(free.length).toBeGreaterThan(30); expect(free.length).toBeLessThan(70); expect(out.length).toBeGreaterThan(100);
    expect(free.filter((h) => h < 7 || h >= 23)).toEqual([]);
  });
  it("only when somebody reaches out: nothing of their own, and no daily cap on others", () => {
    const id = fresh(), cfg = on({ contact: true, dailyMax: 0, perAgent: { [id]: { contactOnly: true } } });
    expect(day(id, cfg)).toEqual([]);
    const t = DAY0 + 30 * H; recordContact(id, cfg, { kind: "text", from: "citizen", chat: "c1", count: 1 }, t);
    let w = null; for (let i = 1; i < 10 && !w; i++) w = claimWake(id, cfg, t + i * MIN).wake;
    expect(w).toMatchObject({ kind: "contact" }); finishWake(id, cfg, w!.id, { ok: true, text: "Hi!" }, t + 11 * MIN);
    expect(claimWake(id, cfg, t + 12 * MIN, { world: { place: "the pond", heard: [{ id: "h", says: "hello", from: "Ann" }] } as Whereabouts }).wake?.reason).toMatch(/^spoken to by/);
  });
  it("a loop is stopped, a body that asks is heard once", () => {
    const id = fresh(), cfg = on({ unlimited: [id], perAgent: { [id]: { ...FREE, overSeconds: 5 } } }), t0 = DAY0 + 12 * H; let n = 0; innerTick(id, cfg, t0);
    const world = (feels?: string[]) => ({ world: { place: "the pond", ...(feels ? { senses: { feels } } : {}) } as Whereabouts });
    expect(claimWake(id, cfg, t0, world(["cold", "hungry"])).wake?.reason).toBe("feels hungry");
    finishWake(id, cfg, (claimWake(id, cfg, t0 + 31 * MIN, world(["hungry"])).wake ?? { id: "" }).id, { ok: true, text: "x" }, t0 + 31 * MIN);
    for (let t = t0 + 32 * MIN; t < t0 + 42 * MIN; t += 10_000) { keepIntent(id, cfg, { id: `x${t}`, acts: ["open the gate"], at: 0, end: { id: `x${t}`, ok: false, why: "locked" } }); const w = claimWake(id, cfg, t, world()).wake; if (w?.key.startsWith("world-done")) n++; if (w) finishWake(id, cfg, w.id, { ok: true, text: "again" }, t + 1000); }
    expect(n).toBe(5);
    let m = 0; for (let t = t0 + 50 * H; t < t0 + 51 * H - 1; t += 5000) { const w = claimWake(id, cfg, t, { world: { place: "the pond", heard: [{ id: `s${t}`, says: "hi", from: "Ann", owner: true }] } as Whereabouts }).wake; if (w) { m++; finishWake(id, cfg, w.id, { ok: true, text: "hi" }, t + 100); } }
    expect(m).toBe(240);
  });
  it("each reads only how they themselves look at their phone", () => {
    const base = { contact: { enabled: true, howToCheck: { phone: "Use your phone.", feed: "Look at the feed." } }, perAgent: { Moss: { howToCheck: { phone: "Run `moss-phone`." } }, fern: { howToCheck: { phone: "" } } } };
    const says = (id: string, cfg: never) => { innerTick(id, cfg, DAY0 + 12 * H); recordContact(id, cfg, { kind: "text", from: "citizen", chat: "c", count: 1 }, DAY0 + 12 * H); return claimWake(id, cfg, DAY0 + 12 * H + 1000).wake!.prompt; };
    expect(contactConfig(on(base) as never, "moss").howToCheck).toEqual({ phone: "Run `moss-phone`.", mail: "", feed: "Look at the feed." });
    expect(contactConfig(on(base) as never, "fern").howToCheck.phone).toBe(""); expect(contactConfig(on(base) as never, "bo").howToCheck.phone).toBe("Use your phone.");
    const [a, b] = [fresh(), fresh()], cfg = on({ ...base, perAgent: { [a]: { howToCheck: { phone: "Run `moss-phone`." } }, [b]: { howToCheck: { phone: "" } } } }) as never;
    expect(says(a, cfg)).toContain("Run `moss-phone`."); expect(says(b, cfg)).not.toMatch(/moss-phone|Use your phone/); expect(says(fresh(), cfg)).toContain("Use your phone.");
    expect(contactConfig(withPace(on({ contact: base.contact }) as never, on(base) as never) as never, "moss").howToCheck.phone).toBe("Run `moss-phone`."); // read again without a restart
  });
  it("a new pace from the file changes nothing else", () => {
    const cfg = on({ dailyMax: 9, agents: ["moss"] }), n = withPace(cfg as never, on({ enabled: false, agents: [], perAgent: { moss: FREE }, unlimited: ["moss"] }) as never) as never;
    expect(selfWakeConfig(n, "moss")).toMatchObject({ enabled: true, agents: ["moss"], unlimited: ["moss"], dailyMax: 12, idleMinutes: 20 }); expect(withPace(cfg as never, {} as never)).toBe(cfg);
  });
});
