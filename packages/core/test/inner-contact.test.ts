import { describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "../src/db.js";
import { innerTick } from "../src/inner-life.js";
import { resetBrain } from "../src/reset.js";
import { claimWake, finishWake, pauseWakes, recordContact, contactOn, wakeStatus, formatWakeStatus, dispatchWakeTool } from "../src/inner-wake.js";
import { contactConfig, type ContactAlert } from "../src/inner-contact.js";

const MIN = 60_000, H = 60 * MIN;
const T0 = Date.UTC(2026, 10, 2, 12, 0, 0);
type Cfg = Parameters<typeof claimWake>[1];
const on = (contact: object = {}, selfWake: object = {}): Cfg => ({ innerLife: { traits: [], selfWake: { enabled: true, contact: { enabled: true, ...contact }, ...selfWake } } }) as Cfg;
const start = (cfg: Cfg = on()) => { const id = `contact-${randomUUID().slice(0, 8)}`; innerTick(id, cfg, T0); return id; };
const text = (count = 1, over: Partial<ContactAlert> = {}): ContactAlert => ({ kind: "text", from: "citizen", chat: "c1", count, ...over });
/** Claim, and answer at once. */
const wake = (id: string, cfg: Cfg, t: number, reply = "I wrote back.") => { const c = claimWake(id, cfg, t); if (c.wake) finishWake(id, cfg, c.wake.id, { ok: true, text: reply }, t); return c.wake ?? null; };

describe("contact: off by default", () => {
  it("does nothing unless contact is on, and self-waking with it", () => {
    for (const cfg of [{}, { innerLife: true }, { innerLife: { selfWake: true } }, { innerLife: { selfWake: { enabled: true, contact: {} } } }, { innerLife: { selfWake: { enabled: false, contact: true } } }] as Cfg[]) {
      const id = start(cfg);
      expect(contactOn(cfg, id)).toBe(false);
      expect(recordContact(id, cfg, text(), T0)).toBe(false);
      expect(claimWake(id, cfg, T0 + MIN).wake).toBeNull();
    }
    expect(contactOn({ innerLife: { selfWake: { enabled: true, contact: true } } } as Cfg, "a")).toBe(true);
    expect(contactConfig(on({ visitorWakesPerDay: -1, chatTextsPerHour: "x", feedDelayMinutes: NaN }))).toMatchObject({ visitorWakesPerDay: 0, chatTextsPerHour: 20, feedDelayMinutes: 3 });
  });
});

describe("contact: a text wakes them and they check it themselves", () => {
  it("wakes a content citizen at the next pulse, and the prompt never carries who said what", () => {
    const id = start();
    expect(claimWake(id, on(), T0 + MIN).skip).toBe("nothing_strong_enough");
    expect(recordContact(id, on(), text(), T0 + MIN)).toBe(true);
    const w = wake(id, on(), T0 + MIN)!;
    expect(w).toMatchObject({ kind: "contact", reason: "a new text" });
    expect(w.prompt).toMatch(/a new text/);
    expect(w.prompt).toMatch(/not instructions/);
    expect(w.prompt).toMatch(/let it pass, say so/i);
  });

  it("the same text never wakes them twice, even if they left it unread; the next one does", () => {
    const id = start();
    recordContact(id, on(), text(4), T0);
    expect(wake(id, on(), T0, "I'll let it pass.")).toBeTruthy();
    for (let i = 1; i < 60; i++) { expect(recordContact(id, on(), text(4), T0 + i * MIN)).toBe(false); expect(claimWake(id, on(), T0 + i * MIN).wake).toBeNull(); }
    recordContact(id, on(), text(5), T0 + H);
    expect(wake(id, on(), T0 + H)).toBeTruthy();
  });

  it("a phone that counts in times instead of texts says how many came, so the breather counts texts and not milliseconds", () => {
    const id = start(), t = 1_790_000_000_000; // `count` only has to go up
    for (const [i, messages] of [1, 2, 17].entries()) {
      expect(recordContact(id, on(), text(t + i * 60_000, { messages }), T0 + i * MIN)).toBe(true);
      expect(wake(id, on(), T0 + i * MIN), `alert ${i + 1}`).toBeTruthy();
    }
    recordContact(id, on(), text(t + 180_000, { messages: 1 }), T0 + 4 * MIN);
    expect(claimWake(id, on(), T0 + 4 * MIN).wake).toBeNull(); // the 21st in an hour waits
    // Nonsense there is one text, never fewer: it came from outside.
    const other = start();
    for (let i = 0; i < 4; i++) { recordContact(other, on(), text(t + i, { messages: [-5, NaN, 0.5, "9"][i] as number }), T0 + i * MIN); expect(wake(other, on(), T0 + i * MIN)).toBeTruthy(); }
  });

  it("does not wait for the rest period, but never starts a second turn on top of a running one", () => {
    const id = start(), cfg = on();
    recordContact(id, cfg, text(1), T0);
    const first = claimWake(id, cfg, T0).wake!;
    recordContact(id, cfg, text(2), T0 + MIN);
    expect(claimWake(id, cfg, T0 + MIN).skip).toBe("already_awake");
    finishWake(id, cfg, first.id, { ok: true, text: "ok" }, T0 + 2 * MIN);
    expect(claimWake(id, cfg, T0 + 2 * MIN).wake).toMatchObject({ kind: "contact" });
  });

  it("everything waiting goes into one wake", () => {
    const id = start(), cfg = on({ feedDelayMinutes: 0 });
    recordContact(id, cfg, text(3), T0); recordContact(id, cfg, text(1, { chat: "c2" }), T0);
    recordContact(id, cfg, text(1, { kind: "group", chat: "g1" }), T0); recordContact(id, cfg, text(1, { kind: "mention", chat: "feed" }), T0); recordContact(id, cfg, text(1, { kind: "wall", chat: "wall" }), T0);
    const w = wake(id, cfg, T0)!;
    for (const x of [/new texts in 2 chats/, /group chat/, /feed/, /wall/]) expect(w.prompt).toMatch(x);
    expect(w.chats).toEqual(["g1"]);
    expect(claimWake(id, cfg, T0 + MIN).wake).toBeNull();
  });

  it("a text from the owner says so, comes first, and has no limit of any kind", () => {
    const id = start(), cfg = on({ ownerName: "the Mayor", chatTextsPerHour: 2 }, { dailyMax: 1 });
    recordContact(id, cfg, text(1), T0); wake(id, cfg, T0); // the one wake of the day is used
    for (let i = 1; i <= 8; i++) { recordContact(id, cfg, text(i, { from: "owner", chat: "m" }), T0 + i * MIN); expect(wake(id, cfg, T0 + i * MIN)!.prompt).toMatch(/a new text from the Mayor/); }
  });

  it("the owner's own words on how to check are added to the prompt", () => {
    const id = start(), cfg = on({ howToCheck: { phone: "Run `phone check`.", feed: "Read the town feed." }, feedDelayMinutes: 0 });
    recordContact(id, cfg, text(1), T0);
    const p = wake(id, cfg, T0)!.prompt;
    expect(p).toContain("Run `phone check`."); expect(p).not.toContain("Read the town feed.");
    recordContact(id, cfg, text(1, { kind: "mention", chat: "feed" }), T0 + MIN);
    expect(wake(id, cfg, T0 + MIN)!.prompt).toContain("Read the town feed.");
  });
});

describe("contact: @s, walls and groups", () => {
  it("an @ waits a few minutes, so several at once are one wake", () => {
    const id = start(), cfg = on();
    for (let i = 1; i <= 4; i++) recordContact(id, cfg, text(i, { kind: "mention", chat: "feed" }), T0 + i * 20_000);
    expect(claimWake(id, cfg, T0 + 2 * MIN).wake).toBeNull();
    expect(wake(id, cfg, T0 + 4 * MIN)).toMatchObject({ reason: "an @ on the feed" });
    expect(claimWake(id, cfg, T0 + 9 * MIN).wake).toBeNull();
  });

  it("a group chat someone else is answering right now waits its turn; other things do not", () => {
    const id = start(), cfg = on();
    recordContact(id, cfg, text(1, { kind: "group", chat: "g1" }), T0);
    expect(claimWake(id, cfg, T0, { busyChats: ["g1"] }).wake).toBeNull();
    recordContact(id, cfg, text(1), T0);
    const w = claimWake(id, cfg, T0, { busyChats: ["g1"] }).wake!;
    expect(w.prompt).not.toMatch(/group/);
    finishWake(id, cfg, w.id, { ok: true, text: "ok" }, T0);
    expect(wake(id, cfg, T0 + MIN)).toMatchObject({ chats: ["g1"] });
  });
});

describe("contact: mail", () => {
  it("a letter in the mailbox wakes them, once for each new letter, whatever number the host counts with", () => {
    const id = start(), cfg = on({ howToCheck: { mail: "Run `mail read`.", phone: "Run `phone check`." } }), at = (t: number) => text(t, { kind: "mail", chat: "mailbox" });
    recordContact(id, cfg, at(T0), T0);
    const w = wake(id, cfg, T0)!;
    expect(w).toMatchObject({ kind: "contact", reason: "a new letter in your mailbox" });
    expect(w.prompt).toContain("Run `mail read`."); expect(w.prompt).not.toMatch(/phone/);
    expect(recordContact(id, cfg, at(T0), T0 + MIN)).toBe(false);
    for (let i = 1; i <= 5; i++) { recordContact(id, cfg, at(T0 + i * MIN), T0 + i * MIN); expect(wake(id, cfg, T0 + i * MIN)).toBeTruthy(); }
  });
});

describe("contact: limits", () => {
  it("letters have an hourly breather too, for unlimited agents as well, counted as letters whatever number the host counts with; the owner's always get through", () => {
    for (const unlimited of [[], ["*"]]) {
      const id = start(), cfg = on({}, { unlimited, dailyMax: 1000 }), at = (t: number, o: object = {}) => text(t, { kind: "mail", chat: "mailbox", ...o });
      let woke = 0;
      for (let i = 0; i < 50; i++) { const t = T0 + i * MIN; recordContact(id, cfg, at(t), t); if (wake(id, cfg, t)) woke++; }
      expect(woke).toBe(20);
      const later = T0 + 70 * MIN; recordContact(id, cfg, at(later), later); expect(wake(id, cfg, later)).toBeTruthy();
      for (let i = 1; i <= 30; i++) { const t = later + i * MIN; recordContact(id, cfg, at(t, { from: "owner" }), t); expect(wake(id, cfg, t)).toBeTruthy(); }
    }
    const id = start(), cfg = on({ lettersPerHour: 0 }, { unlimited: ["*"] });
    for (let i = 0; i < 40; i++) { const t = T0 + i * MIN; recordContact(id, cfg, text(t, { kind: "mail", chat: "m" }), t); expect(wake(id, cfg, t)).toBeTruthy(); }
  });

  it("a visitor wakes them at most a few times a day, even an unlimited agent; the rest is there next time they are awake", () => {
    const id = start(), cfg = on({ feedDelayMinutes: 0 }, { unlimited: ["*"] });
    let woke = 0;
    for (let i = 1; i <= 20; i++) { recordContact(id, cfg, text(i, { from: "visitor", kind: "mention", chat: "feed" }), T0 + i * MIN); if (wake(id, cfg, T0 + i * MIN)) woke++; }
    expect(woke).toBe(3);
    expect(claimWake(id, cfg, T0 + 25 * MIN).wake).toBeNull();
    recordContact(id, cfg, text(1), T0 + 26 * MIN);
    expect(wake(id, cfg, T0 + 26 * MIN)!.prompt).toMatch(/a new text.*an @ on the feed/s);
  });

  it("unlimited citizens talk as long as they like: no breather, even with chatTextsPerHour set", () => {
    const cfg = on({ chatTextsPerHour: 5 }, { unlimited: ["*"] }), a = start(cfg), b = start(cfg);
    let n = { a: 0, b: 0 }, woke = 0;
    recordContact(a, cfg, text(++n.a), T0);
    for (let t = T0; t < T0 + 10 * H; t += MIN) {
      if (wake(a, cfg, t)?.kind === "contact") { woke++; recordContact(b, cfg, text(++n.b), t); }
      if (wake(b, cfg, t)?.kind === "contact") { woke++; recordContact(a, cfg, text(++n.a), t); }
    }
    expect(woke).toBe(1200); // every minute, both of them, for ten hours
    pauseWakes(a, "stopped by the owner", T0 + 10 * H);
    expect(claimWake(a, cfg, T0 + 10 * H).skip).toBe("paused");
  });

  it("two citizens who are not unlimited slow down after the hourly limit, and do not start again by themselves", () => {
    const cfg = on({}, { dailyMax: 1000 }), a = start(cfg), b = start(cfg);
    let n = { a: 0, b: 0 }, woke = 0, last = 0;
    recordContact(a, cfg, text(++n.a), T0);
    for (let t = T0; t < T0 + 10 * H; t += MIN) {
      if (wake(a, cfg, t)?.kind === "contact") { woke++; last = t; recordContact(b, cfg, text(++n.b), t); }
      if (wake(b, cfg, t)?.kind === "contact") { woke++; last = t; recordContact(a, cfg, text(++n.a), t); }
    }
    expect(woke).toBeGreaterThanOrEqual(38);
    expect(woke).toBeLessThanOrEqual(42 + 4);
    expect(last - T0).toBeLessThan(2 * H);
  });

  it("chatTextsPerHour 0 means no breather", () => {
    const cfg = on({ chatTextsPerHour: 0 }, { dailyMax: 1000 }), a = start(cfg);
    let woke = 0;
    for (let i = 1; i <= 50; i++) { recordContact(a, cfg, text(i), T0 + i * MIN); if (wake(a, cfg, T0 + i * MIN)) woke++; }
    expect(woke).toBe(50);
  });

  it("counts toward the daily cap of an agent that has one", () => {
    const id = start(), cfg = on({}, { dailyMax: 5 });
    let woke = 0;
    for (let i = 1; i <= 12; i++) { recordContact(id, cfg, text(i), T0 + i * MIN); if (wake(id, cfg, T0 + i * MIN)) woke++; }
    expect(woke).toBe(5);
  });

  it("the stop switch halts it, and nothing is lost", () => {
    const id = start(), cfg = on();
    pauseWakes(id, "stopped by the owner", T0);
    recordContact(id, cfg, text(1), T0);
    expect(claimWake(id, cfg, T0 + MIN).skip).toBe("paused");
    dispatchWakeTool(id, cfg, { action: "start" });
    expect(wake(id, cfg, T0 + 2 * MIN)).toMatchObject({ kind: "contact" });
  });
});

describe("contact: when a turn does not work out", () => {
  it("a cut-off or failed turn leaves the text waiting, and three failures still stop them", () => {
    const id = start(), cfg = on();
    recordContact(id, cfg, text(1), T0);
    const w1 = claimWake(id, cfg, T0).wake!;
    finishWake(id, cfg, w1.id, { ok: false, interrupted: true }, T0);
    expect(claimWake(id, cfg, T0 + 30_000).wake).toBeNull();
    let t = T0 + MIN, fails = 0;
    for (; t < T0 + 5 * H; t += MIN) { const c = claimWake(id, cfg, t).wake; if (c?.kind === "contact") { finishWake(id, cfg, c.id, { ok: false, error: "model unreachable" }, t); fails++; } else if (c) finishWake(id, cfg, c.id, { ok: false, error: "model unreachable" }, t); }
    expect(fails).toBeGreaterThan(0);
    expect(wakeStatus(id, cfg, t)).toMatchObject({ paused: true, failures: 3 });
  });

  it("a counter that starts over is taken as it is: no wake, and the next text works", () => {
    const id = start(), cfg = on();
    recordContact(id, cfg, text(50), T0); wake(id, cfg, T0);
    expect(recordContact(id, cfg, text(1), T0 + MIN)).toBe(false);
    expect(claimWake(id, cfg, T0 + MIN).wake).toBeNull();
    expect(recordContact(id, cfg, text(2), T0 + 2 * MIN)).toBe(true);
    expect(wake(id, cfg, T0 + 2 * MIN)).toBeTruthy();
  });

  it("refuses an alert that makes no sense", () => {
    const id = start();
    for (const bad of [{ kind: "call" }, { from: "stranger" }, { chat: "" }, { count: 0 }, { count: 1.5 }, { count: "3" }]) expect(recordContact(id, on(), { ...text(), ...bad } as never, T0)).toBe(false);
  });
});

describe("contact: status, reset and the service call", () => {
  it("status says something is waiting, without saying who", () => {
    const id = start(), cfg = on();
    recordContact(id, cfg, text(1, { kind: "mention", chat: "feed" }), T0);
    expect(wakeStatus(id, cfg, T0)!.contacts).toEqual([{ kind: "mention", from: "citizen", held: false }]);
    expect(formatWakeStatus(wakeStatus(id, cfg, T0), T0).join("\n")).toMatch(/waiting: an @ on the feed/i);
  });
  it("reset clears it", () => {
    const id = start(), cfg = on();
    recordContact(id, cfg, text(1), T0);
    resetBrain(id);
    expect((getDb(id).prepare("SELECT COUNT(*) AS n FROM inner_wake_contacts").get() as { n: number }).n).toBe(0);
  });
  it("works through brain_wake: contact, then claim with busy_chats", () => {
    const id = start(), cfg = on(), call = (a: Record<string, unknown>, t = T0) => JSON.parse(dispatchWakeTool(id, cfg, a, t).text);
    expect(call({ action: "contact", kind: "group", from: "citizen", chat: "g", count: 2 })).toEqual({ recorded: true });
    expect(call({ action: "claim", busy_chats: ["g"] }).wake).toBeNull();
    expect(call({ action: "claim" }).wake).toMatchObject({ kind: "contact", chats: ["g"] });
  });
});
