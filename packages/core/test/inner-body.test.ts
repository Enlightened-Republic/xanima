import { describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "../src/db.js";
import { innerSnapshot, innerTick } from "../src/inner-life.js";
import { claimWake, finishWake, readWhereabouts, recordContact, buildEveryday, addWakeNote, signalWake, type Whereabouts } from "../src/index.js";
import { restAfter } from "../src/inner-body.js";

const MIN = 60_000, H = 60 * MIN;
const local = (h: number) => new Date(2026, 11, 30, h, 0, 0).getTime();
type Cfg = Parameters<typeof claimWake>[1];
const bored = { social: 0, fun: 2, inspiration: 0, autonomy: 0, competence: 0, relatedness: 0 };
const cfg = (selfWake: object = {}): Cfg => ({ innerLife: { traits: [], needRates: bored, everyday: true, selfWake: { enabled: true, unlimited: ["*"], sleeps: true, contact: { enabled: true }, restMinutes: 1, quietMinutes: 1, idleMinutes: 20, ...selfWake } } }) as Cfg;
const some = (c: Cfg, at: number) => { const id = `moss-${randomUUID().slice(0, 6)}`; innerTick(id, c, at); return id; };
const world = (senses: object, more: object = {}): Whereabouts => readWhereabouts({ place: "home", senses, ...more })!;
const end = (id: string, c: Cfg, wake: string, now: number) => finishWake(id, c, wake, { ok: true, text: "Fine." }, now);

describe("asleep in the world", () => {
  const asleep = { sleep: { hours: 0, asleep: true, minutesLeft: 300 } };
  it("nothing of their own accord wakes them, at any hour", () => {
    const c = cfg();
    for (const h of [3, 14]) { const now = local(h), id = some(c, now - 10 * H); expect(claimWake(id, c, now, { world: world(asleep) })).toEqual({ wake: null, skip: "asleep" }); }
  });
  it("neither does something that is over, waits half done, or a note of their own, and all of it is there when they are up", () => {
    const c = cfg(), now = local(3), id = some(c, now - H);
    addWakeNote(id, c, { what: "water the plants", inHours: 1 }, now - 61 * MIN);
    const w = { ...asleep }, more = { finished: { id: "a1", what: "It went wrong.", ok: false }, unfinished: { id: "a2", what: "painting" } };
    expect(claimWake(id, c, now, { world: world(w, more) }).skip).toBe("asleep");
    expect(claimWake(id, c, now + H, { world: world({ sleep: { hours: 1 } }) }).wake?.kind).toBe("note");
  });
  it("whoever turns to them wakes them, an alarm too", () => {
    const c = cfg(), now = local(3), id = some(c, now - H);
    expect(claimWake(id, c, now, { world: world(asleep, { heard: [{ id: "w1", says: "Moss! Wake up!", from: "Fern", toYou: true }] }) }).wake?.reason).toMatch(/spoken to by Fern/);
  });
  it("a text wakes them while the phone isn't silent, letters and the feed keep", () => {
    const c = cfg(), now = local(3), id = some(c, now - H);
    recordContact(id, c, { kind: "mail", from: "owner", chat: "m", count: 1 }, now - 10 * MIN);
    expect(claimWake(id, c, now, { world: world(asleep) }).skip).toBe("asleep");
    recordContact(id, c, { kind: "text", from: "owner", chat: "c", count: 1 }, now - 9 * MIN);
    expect(claimWake(id, c, now, { world: world(asleep) }).wake?.kind).toBe("contact");
  });
  it("an hour without the world leaves them asleep, and the end of their sleep counts then too", () => {
    const c = cfg(), now = local(3), id = some(c, now - 10 * H);
    claimWake(id, c, now, { world: world(asleep) });
    expect(claimWake(id, c, now + H, {}).skip).toBe("asleep");
    expect(claimWake(id, c, now + 11 * H, {}).skip).not.toBe("asleep");
  });
});

describe("a sleep without an end", () => {
  const open = { sleep: { hours: 0, asleep: true } };
  it("their own reminder wakes them, once, and nothing else of their own accord does", () => {
    const c = cfg(), now = local(21), id = some(c, now - 10 * H);
    addWakeNote(id, c, { what: "call Fern", inHours: 2 }, now);
    addWakeNote(id, c, { what: "say hi", on: "Rowan is home" }, now);
    signalWake(id, c, "Rowan is home", now + MIN);
    for (const t of [MIN, H, 119 * MIN]) expect(claimWake(id, c, now + t, { world: world(open) }).skip).toBe("asleep");
    const w = claimWake(id, c, now + 2 * H, { world: world(open) }).wake!;
    expect(w.reason).toBe("call Fern"); expect(w.prompt).toMatch(/^You were asleep, and this wakes you\. You asked to be woken around now\. What you wanted: call Fern\./);
    end(id, c, w.id, now + 121 * MIN);
    expect(claimWake(id, c, now + 125 * MIN, { world: world(open) }).skip).toBe("asleep");
  });
  it("wakes them for it too when the world has been away for an hour", () => {
    const c = cfg(), now = local(21), id = some(c, now - H);
    addWakeNote(id, c, { what: "call Fern", inHours: 1 }, now);
    expect(claimWake(id, c, now, { world: world(open) }).skip).toBe("asleep");
    expect(claimWake(id, c, now + H, {}).wake?.reason).toBe("call Fern");
  });
  it("lasts a night at most, and a new one counts anew", () => {
    const c = cfg(), now = local(21), id = some(c, now - 10 * H);
    for (let t = 0; t < 9; t++) expect(claimWake(id, c, now + t * H, { world: world(open) }).skip).toBe("asleep");
    const w = claimWake(id, c, now + 9 * H, { world: world(open) }).wake!;
    expect(w).toBeTruthy(); end(id, c, w.id, now + 9 * H + MIN);
    claimWake(id, c, now + 10 * H, { world: world({ sleep: { hours: 1 } }) });
    expect(claimWake(id, c, now + 15 * H, { world: world(open) }).skip).toBe("asleep");
  });
  it("a sleep that has an end is left alone for longer than that", () => {
    const c = cfg(), now = local(21), id = some(c, now - 10 * H);
    for (let t = 0; t < 12; t++) expect(claimWake(id, c, now + t * H, { world: world({ sleep: { hours: 0, asleep: true, minutesLeft: (12 - t) * 60 } }) }).skip).toBe("asleep");
  });
});

describe("up as long as they like", () => {
  it("rested, they get up to something in the middle of the night. Where the world says nothing, the clock decides as before", () => {
    const c = cfg(), now = local(3), id = some(c, now - 10 * H);
    expect(claimWake(id, c, now, { world: world({}) }).skip).toBe("asleep");
    expect(claimWake(id, c, now, { world: world({ sleep: { hours: 2 } }) }).wake).toBeTruthy();
  });
  it("sleepy, they are asked about bed, once an hour, and boredom gets nobody up", () => {
    const c = cfg(), now = local(15), id = some(c, now - 10 * H), w = world({ sleep: { hours: 17, sleepy: true } });
    const first = claimWake(id, c, now, { world: w }).wake!;
    expect(first.reason).toBe("sleepy"); expect(first.prompt).toMatch(/up for 17 hours and you're sleepy\. Do you want to go to bed/);
    end(id, c, first.id, now + MIN);
    expect(claimWake(id, c, now + 30 * MIN, { world: w }).skip).toBe("sleepy");
    expect(claimWake(id, c, now + 62 * MIN, { world: w }).wake?.reason).toBe("sleepy");
  });
  it("how tired they are follows the hours they have been up", () => {
    expect([0, 16, 22, 30].map(restAfter)).toEqual([1, 0.5, 0, 0]);
    const c = cfg(), now = local(15), id = some(c, now - H);
    const w = world({ sleep: { hours: 19 } });
    buildEveryday(id, c, { session: "s", private: true, world: w }, now);
    expect(innerSnapshot(id, c, now)!.needs.find((n) => n.need === "rest")!.level).toBeCloseTo(0.25, 1);
  });
  it("a daily number of wakes is spread over their own day, not over the clock's", () => {
    const c = cfg({ unlimited: [], dailyMax: 12 }), now = local(2), id = some(c, now - 10 * H);
    getDb(id).prepare("INSERT INTO inner_wakes (id, kind, key, reason, urge, line, at, status, ended_at) VALUES ('x','need','need:fun','bored',1,0,?,'acted',?)").run(now - 9 * H, now - 9 * H);
    expect(claimWake(id, c, now, { world: world({ sleep: { hours: 1 } }) }).wake).toBeTruthy();
  });
});

describe("a silent phone", () => {
  it("no text wakes them, whoever it is from, asleep or not, and it wakes them once when the phone is on again", () => {
    const c = cfg({ idleMinutes: 0 }), now = local(12), id = some(c, now), silent = { phone: { silent: true, until: "7 am", unread: 2 } };
    recordContact(id, c, { kind: "text", from: "owner", chat: "c", count: 1 }, now);
    expect(claimWake(id, c, now + 10 * MIN, { world: world(silent) }).wake).toBeNull();
    expect(claimWake(id, c, now + 20 * MIN, {}).wake).toBeNull(); // the world is away
    const w = claimWake(id, c, now + 30 * MIN, { world: world({ phone: { unread: 2 } }) }).wake!;
    expect(w.kind).toBe("contact"); end(id, c, w.id, now + 31 * MIN);
    expect(claimWake(id, c, now + 40 * MIN, { world: world({ phone: { unread: 2 } }) }).wake).toBeNull();
  });
  it("they know that it is silent", () => {
    const c = cfg(), now = local(12), id = some(c, now);
    expect(buildEveryday(id, c, { session: "s", private: true, world: world({ phone: { silent: true, until: "7 am", unread: 2 } }) }, now)).toContain("Your phone is silenced until 7 am. 2 texts wait on it.");
  });

  it("they notice a phone that runs low, once, and one that is dead", () => {
    const c = cfg(), now = local(12), id = some(c, now), at = (battery: unknown, t: number) => buildEveryday(id, c, { session: "b", private: true, world: world({ phone: { battery } }) }, t);
    expect(at(80, now)).not.toMatch(/phone/i);
    expect(at(18, now + 1000)).toContain("Your phone is low on battery.");
    expect(at(12, now + 2000)).not.toMatch(/phone/i); // told already
    expect(at(0, now + 3000)).toContain("Your phone is dead, so no text or call reaches you on it until you charge it.");
    expect(at(60, now + 4000)).not.toMatch(/phone/i);
    expect(at("0", now + 5000)).not.toMatch(/phone/i); // not a number: nothing is known
    expect(at(0, now + 6000)).toContain("Your phone is dead");
  });
});

describe("from outside", () => {
  it("the hours they picked for themselves are theirs to know", () => {
    const c = cfg(), now = local(12), id = some(c, now), say = (sleep: object) => buildEveryday(id, c, { session: "s", private: true, world: world({ sleep }) }, now);
    expect(say({ hours: 3, bedtime: "1 AM", wakes: "9:30 AM" })).toContain("You picked 1 AM to 9:30 AM for your sleep.");
    expect(say({ hours: 3, wakes: 9 })).not.toContain("You picked");
  });
  it("who is awake stays a list of names, and nonsense counts for nothing", () => {
    expect(world({ awake: ["Fern"], sleep: { hours: 3 } }).senses).toMatchObject({ awake: ["Fern"], sleep: { hours: 3 } });
    for (const x of [7, "yes", [], {}, { hours: "9" }, { hours: -1 }, { asleep: "true" }]) expect(world({ weather: "rain", sleep: x }).senses?.sleep).toBeUndefined();
    expect(world({ weather: "rain", phone: { silent: "yes", until: 7, unread: -3 } }).senses?.phone).toBeUndefined();
  });
});
