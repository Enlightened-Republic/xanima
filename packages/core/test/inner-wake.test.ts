import { describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb, closeDb } from "../src/db.js";
import { appendEpisode } from "../src/episodes.js";
import { innerTick, addWant } from "../src/inner-life.js";
import { bondUpdate } from "../src/inner-continuity.js";
import { dispatchContinuityTool } from "../src/continuity-tools.js";
import { resetBrain } from "../src/reset.js";
import {
  selfWakeConfig, selfWakeOn, claimWake, finishWake, readWakeReply, wakeLine,
  addWakeNote, cancelWakeNote, signalWake, pauseWakes, resumeWakes, wakeStatus, dispatchWakeTool,
} from "../src/inner-wake.js";

const MIN = 60_000, H = 60 * MIN;
const T0 = Date.UTC(2026, 10, 2, 12, 0, 0);
type Cfg = Parameters<typeof claimWake>[1];
/** The switch under test, plus whatever else a case needs. */
const on = (selfWake: object = {}, inner: object = {}): Cfg => ({ innerLife: { traits: [], selfWake: { enabled: true, ...selfWake }, ...inner } }) as Cfg;
const fresh = (p = "wake") => `${p}-${randomUUID().slice(0, 8)}`;
const start = (cfg: Cfg = on(), at = T0) => { const id = fresh(); innerTick(id, cfg, at); return id; };
/** Pulse once a minute (well, every `step`) from T0 and collect every wake, answering each with `reply`. */
function live(id: string, cfg: Cfg, hours: number, reply = "I went and did it.", step = 10 * MIN) {
  const wakes: Array<{ atH: number; key: string; prompt: string }> = [];
  for (let t = T0 + step; t <= T0 + hours * H; t += step) {
    const c = claimWake(id, cfg, t);
    if (!c.wake) continue;
    wakes.push({ atH: (t - T0) / H, key: c.wake.key, prompt: c.wake.prompt });
    finishWake(id, cfg, c.wake.id, { ok: true, text: reply }, t + MIN);
  }
  return wakes;
}

describe("self-wake: off by default", () => {
  it("stays off with no innerLife, with innerLife alone, and with a selfWake block that does not say enabled: true", () => {
    for (const cfg of [{}, { innerLife: true }, { innerLife: { selfWake: {} } }, { innerLife: { selfWake: { unlimited: ["a"] } } }, { innerLife: { selfWake: false } }, { innerLife: { enabled: false, selfWake: true } }] as Cfg[]) {
      expect(selfWakeOn(cfg, "a")).toBe(false);
      const id = fresh();
      innerTick(id, cfg, T0);
      expect(claimWake(id, cfg, T0 + 90 * H)).toEqual({ wake: null, skip: "off" });
    }
    expect(selfWakeOn({ innerLife: { selfWake: true } } as Cfg, "a")).toBe(true);
    expect(selfWakeOn(on(), "a")).toBe(true);
  });

  it("can be on for one citizen only, and excludeAgents still wins", () => {
    expect(selfWakeOn(on({ agents: ["Moss"] }), "moss")).toBe(true);
    expect(selfWakeOn(on({ agents: ["moss"] }), "fern")).toBe(false);
    expect(selfWakeOn(on({ agents: [] }), "fern")).toBe(false);
    expect(selfWakeOn(on({}, { excludeAgents: ["fern"] }), "fern")).toBe(false);
  });

  it("falls back to safe numbers when the config holds nonsense", () => {
    const c = selfWakeConfig(on({ dailyMax: -3, restMinutes: "soon", sameWantHours: NaN, maxFailures: 0 }));
    expect(c).toMatchObject({ dailyMax: 0, restMinutes: 30, sameWantHours: 6, maxFailures: 1 });
    expect(selfWakeConfig(on()).dailyMax).toBe(12);
  });
});

describe("self-wake: is anything strong enough?", () => {
  it("a content citizen sleeps; the same citizen left alone wakes up lonely", () => {
    const id = start();
    expect(claimWake(id, on(), T0 + H).skip).toBe("nothing_strong_enough");
    const wakes = live(id, on(), 48);
    expect(wakes.length).toBeGreaterThan(0);
    expect(wakes.map((w) => w.key)).toContain("need:social");
  });

  it("traits set the line: a social one wakes for company sooner than a citizen without the trait", () => {
    const social = start(on({}, { traits: ["social"] })), plain = start();
    const at = (id: string, cfg: Cfg) => live(id, cfg, 72).find((w) => w.key === "need:social")!.atH;
    expect(at(social, on({}, { traits: ["social"] }))).toBeLessThan(at(plain, on()));
    expect(wakeLine("a", "need:social", true, 1, 0)).toBeLessThan(wakeLine("a", "need:social", false, 1, 0));
  });

  it("two citizens with different traits wake at different times for different first reasons", () => {
    const a = on({}, { traits: ["social", "warm"] }), b = on({}, { traits: ["curious", "restless"] });
    const [wa] = live(start(a), a, 72), [wb] = live(start(b), b, 72);
    expect(wa!.key).not.toBe(wb!.key);
    expect(wa!.atH).not.toBe(wb!.atH);
  });

  it("the randomness is per citizen and per wake, and does not change between two pulses", () => {
    const l = (id: string, last: number) => wakeLine(id, "need:fun", false, 1, last);
    expect(l("a", 5)).toBe(l("a", 5));
    expect(new Set([l("a", 5), l("a", 6), l("b", 5), l("c", 5)]).size).toBe(4);
    for (let i = 0; i < 200; i++) { expect(l(`x${i}`, i)).toBeGreaterThanOrEqual(0.3 * 0.85 - 1e-9); expect(l(`x${i}`, i)).toBeLessThanOrEqual(0.3 * 1.15 + 1e-9); }
  });

  it("being tired never wakes anyone, and raises the line for everything else", () => {
    const id = start();
    getDb(id).prepare("UPDATE inner_needs SET level = 0 WHERE need = 'rest'").run();
    expect(claimWake(id, on(), T0 + MIN).skip).toBe("nothing_strong_enough");
    expect(wakeLine("a", "need:fun", false, 0.1, 0)).toBeGreaterThan(wakeLine("a", "need:fun", false, 1, 0));
  });

  it("a want they wrote themselves wakes them once it has sat long enough", () => {
    const cfg = on({}, { autoWants: false, needRates: { social: 0, fun: 0, inspiration: 0, autonomy: 0, competence: 0, relatedness: 0 } });
    const id = start(cfg);
    addWant(id, cfg, { what: "Paint the porch", why: "it has been bare since spring" }, T0);
    const [w] = live(id, cfg, 96);
    expect(w!.key).toMatch(/^want:/);
    expect(w!.atH).toBeGreaterThan(20);
    expect(w!.prompt).toContain("Paint the porch");
    expect(w!.prompt).toContain("it has been bare since spring");
  });
});

describe("self-wake: rest and quiet", () => {
  it("takes at most one wake at a time, and rests after it", () => {
    const id = start(), t = T0 + 40 * H;
    const w = claimWake(id, on(), t).wake!;
    expect(claimWake(id, on(), t + MIN).skip).toBe("already_awake");
    finishWake(id, on(), w.id, { ok: true, text: "Went for a walk." }, t + 2 * MIN);
    expect(claimWake(id, on(), t + 10 * MIN).skip).toBe("resting");
  });

  it("let it pass counts as an answer, and that want stays quiet twice as long as one they acted on", () => {
    const only = { needRates: { fun: 0, inspiration: 0, autonomy: 0, competence: 0, relatedness: 0 } };
    const gap = (reply: string) => {
      const id = start(on({}, only)), t = T0 + 40 * H;
      const w = claimWake(id, on({}, only), t).wake!;
      expect(w.key).toBe("need:social");
      const f = finishWake(id, on({}, only), w.id, { ok: true, text: reply }, t);
      for (let h = 1; h < 30; h += 0.5) if (claimWake(id, on({}, only), t + h * H).wake) return { outcome: f.outcome, h };
      return { outcome: f.outcome, h: Infinity };
    };
    expect(gap("I knocked on the door.")).toEqual({ outcome: "acted", h: 6 });
    expect(gap("I'll let it pass.")).toEqual({ outcome: "passed", h: 12 });
  });

  it("does not wake someone who is already in a conversation", () => {
    const id = start(), t = T0 + 40 * H;
    appendEpisode(id, "agent:x:main", "user", "hey, are you around?", 0.3);
    getDb(id).prepare("UPDATE episodes SET created_at = ?").run(t - 2 * MIN);
    expect(claimWake(id, on(), t).skip).toBe("in_conversation");
    expect(claimWake(id, on(), t + 11 * MIN).wake).toBeTruthy();
  });

  it("a wake the host never reported back stops blocking after half an hour and is not a failure", () => {
    const id = start(), t = T0 + 40 * H;
    claimWake(id, on(), t);
    const next = claimWake(id, on(), t + 40 * MIN);
    expect(next.skip ?? "woke").not.toBe("already_awake");
    expect(wakeStatus(id, on(), t + 40 * MIN)!.recent.at(-1)).toMatchObject({ status: "lost" });
    expect(wakeStatus(id, on(), t + 40 * MIN)!.failures).toBe(0);
  });
});

describe("self-wake: limits are for other people's agents", () => {
  const busy = { restMinutes: 0, sameWantHours: 0, quietMinutes: 0 };
  it("a listed agent has no daily cap; an unlisted one stops at dailyMax and starts again a day later", () => {
    const count = (id: string, cfg: Cfg, from: number) => { let n = 0; for (let i = 0; i < 40; i++) { const t = from + i * MIN; const c = claimWake(id, cfg, t); if (c.wake) { n++; finishWake(id, cfg, c.wake.id, { ok: true, text: "ok" }, t); } } return n; };
    const id = start(), from = T0 + 60 * H;
    expect(count(id, on({ ...busy, dailyMax: 12 }), from)).toBe(12);
    expect(claimWake(id, on({ ...busy, dailyMax: 12 }), from + H).skip).toBe("daily_cap");
    expect(claimWake(id, on({ ...busy, dailyMax: 12 }), from + 25 * H).wake).toBeTruthy();
    const free = start();
    expect(count(free, on({ ...busy, dailyMax: 12, unlimited: [free.toUpperCase()] }), from)).toBe(40);
  });

  it("an unlimited agent still has the fault breaker: failures in a row pause it, a good turn resets the count", () => {
    const id = start(), cfg = on({ ...busy, unlimited: [id] });
    let t = T0 + 60 * H;
    const go = (ok: boolean) => { t += H; const w = claimWake(id, cfg, t).wake!; return finishWake(id, cfg, w.id, ok ? { ok, text: "fine" } : { ok, error: "model unreachable" }, t); };
    expect(go(false).paused).toBe(false); expect(go(false).paused).toBe(false);
    expect(go(true).paused).toBe(false);
    expect(go(false).paused).toBe(false); expect(go(false).paused).toBe(false);
    expect(go(false)).toMatchObject({ outcome: "failed", paused: true });
    expect(claimWake(id, cfg, t + 5 * H).skip).toBe("paused");
    expect(wakeStatus(id, cfg, t)!.pausedReason).toContain("model unreachable");
    resumeWakes(id);
    expect(claimWake(id, cfg, t + 5 * H).wake).toBeTruthy();
  });

  it("a turn the host cut off is written off at once: not a failure, not a success, and it does not block the next wake", () => {
    const id = start(), cfg = on({ ...busy });
    const t = T0 + 60 * H;
    const claim = (at: number) => claimWake(id, cfg, at).wake!;
    finishWake(id, cfg, claim(t).id, { ok: false, error: "model unreachable" }, t);
    expect(finishWake(id, cfg, claim(t + H).id, { ok: false, interrupted: true, error: "gateway restart" }, t + H)).toMatchObject({ ok: true, outcome: "lost", paused: false });
    expect(wakeStatus(id, cfg, t + H)).toMatchObject({ failures: 1 });
    expect(claim(t + H + MIN)).toBeTruthy();
    const id2 = start(), w2 = claimWake(id2, cfg, t).wake!;
    expect(JSON.parse(dispatchWakeTool(id2, cfg, { action: "finish", wake_id: w2.id, ok: false, interrupted: true }, t).text)).toMatchObject({ outcome: "lost" });
  });

  it("the stop switch halts it at once and survives a reopen", () => {
    const id = start(), t = T0 + 40 * H;
    pauseWakes(id, "stopped by the owner", t);
    expect(claimWake(id, on(), t).skip).toBe("paused");
    closeDb(id);
    expect(claimWake(id, on(), t).skip).toBe("paused");
    resumeWakes(id);
    expect(claimWake(id, on(), t).wake).toBeTruthy();
  });
});

describe("self-wake: the prompt comes from their real state", () => {
  it("names the feeling, how long it has been and who they miss, and says letting it pass is fine", () => {
    const id = start();
    bondUpdate(id, on(), { who: "Rowan", what: "traded records", valence: 0.8 }, T0);
    const w = claimWake(id, on({}, { needRates: { fun: 0, inspiration: 0, autonomy: 0, competence: 0 } }), T0 + 48 * H).wake!;
    expect(w.prompt).toContain("Rowan");
    expect(w.prompt).toMatch(/about 2 days/);
    expect(w.prompt).toMatch(/lonely|cut off/i);
    expect(w.prompt).toMatch(/let it pass/);
    expect(w.prompt).not.toMatch(/^\s*[-*\d]/m); // no checklist
    expect(w.prompt.length).toBeLessThan(900);
  });

  it("is never read as a heartbeat or system wake, so the turn is kept", async () => {
    const { classifySystemTurn } = await import("../src/system-noise.js");
    const w = claimWake(start(), on(), T0 + 48 * H).wake!;
    expect(classifySystemTurn({ role: "user", content: w.prompt }).skip).toBe(false);
  });
});

describe("self-wake: reading the reply", () => {
  it("tells acting from letting it pass", () => {
    for (const s of ["I'll let it pass.", "Let it pass", "*lets it pass*", "Letting this one pass for now.", "NO_REPLY", "Pass.", "", "   "]) expect(readWakeReply(s)).toBe("passed");
    for (const s of ["I'm going to text Rowan.", "I won't let it pass this time, I'm going over there.", "I passed Rowan on the path and we talked.", "Let me think about the porch. Blue, maybe.", "I'm not going to let this pass"]) expect(readWakeReply(s)).toBe("acted");
  });
});

describe("self-wake: wake me when", () => {
  const calm = on({}, { needRates: { social: 0, fun: 0, inspiration: 0, autonomy: 0, competence: 0, relatedness: 0 } });
  it("by time: fires once, at the time, in their own words", () => {
    const id = start(calm);
    const n = addWakeNote(id, calm, { what: "See if the bread has risen", inHours: 2 }, T0);
    expect(n.ok).toBe(true);
    expect(claimWake(id, calm, T0 + 1.9 * H).wake).toBeNull();
    const w = claimWake(id, calm, T0 + 2 * H).wake!;
    expect(w.kind).toBe("note");
    expect(w.prompt).toContain("See if the bread has risen");
    finishWake(id, calm, w.id, { ok: true, text: "It has." }, T0 + 2 * H);
    expect(claimWake(id, calm, T0 + 9 * H).wake).toBeNull();
  });

  it("by event: waits for the event, whatever its case, and a different event does nothing", () => {
    const id = start(calm);
    addWakeNote(id, calm, { what: "Ask how the trip went", on: "Rowan is back" }, T0);
    expect(signalWake(id, calm, "someone else is back", T0 + H)).toBe(0);
    expect(claimWake(id, calm, T0 + H).wake).toBeNull();
    expect(signalWake(id, calm, "rowan's  BACK!", T0 + 2 * H)).toBe(1);
    const w = claimWake(id, calm, T0 + 2 * H).wake!;
    expect(w.prompt).toContain("Ask how the trip went");
    expect(w.prompt).toContain("Rowan is back");
  });

  it("a due note comes before a feeling, and does not wait out the rest period: they asked for that moment", () => {
    const id = start();
    const w = claimWake(id, on(), T0 + 40 * H).wake!;
    addWakeNote(id, on(), { what: "Call home", inHours: 0.1 }, T0 + 40 * H);
    finishWake(id, on(), w.id, { ok: true, text: "ok" }, T0 + 40 * H);
    expect(claimWake(id, on(), T0 + 40.05 * H).skip).toBe("resting");
    expect(claimWake(id, on(), T0 + 40.2 * H).wake).toMatchObject({ kind: "note" });
  });

  it("needs a reason and a trigger, caps how many can wait, and can be cancelled", () => {
    const id = start(calm);
    expect(addWakeNote(id, calm, { what: "", inHours: 1 }, T0).ok).toBe(false);
    expect(addWakeNote(id, calm, { what: "x" }, T0).ok).toBe(false);
    expect(addWakeNote(id, calm, { what: "x", inHours: 1, at: T0 + H }, T0).ok).toBe(false);
    expect(addWakeNote(id, calm, { what: "x", at: T0 - H }, T0).ok).toBe(false);
    const n = addWakeNote(id, calm, { what: "x", inHours: 1 }, T0);
    expect(cancelWakeNote(id, n.id!, T0).ok).toBe(true);
    expect(claimWake(id, calm, T0 + 2 * H).wake).toBeNull();
    for (let i = 0; i < 20; i++) expect(addWakeNote(id, calm, { what: `n${i}`, inHours: 5 }, T0).ok).toBe(true);
    expect(addWakeNote(id, calm, { what: "one more", inHours: 5 }, T0).ok).toBe(false);
  });
});

describe("self-wake: tools and storage", () => {
  it("brain_inner wake_me / unwake set and drop a note, and status lists it with why they last woke", () => {
    const id = start(), tool = (a: object, t = T0) => dispatchContinuityTool("brain_inner", id, a as never, on() as never, { now: t } as never) as { text: string; isError?: boolean };
    const added = tool({ action: "wake_me", what: "See if the bread has risen", hours: 2 });
    expect(added.isError ?? false).toBe(false);
    const status = tool({ action: "status" }).text;
    expect(status).toContain("See if the bread has risen");
    const nid = /\[([0-9a-f]{8})\]/.exec(added.text)![1]!;
    expect(tool({ action: "unwake", note_id: nid }).isError ?? false).toBe(false);
    expect(tool({ action: "status" }).text).not.toContain("See if the bread has risen");
    const w = claimWake(id, on(), T0 + 40 * H).wake!;
    finishWake(id, on(), w.id, { ok: true, text: "went out" }, T0 + 40 * H);
    expect(tool({ action: "status" }, T0 + 40 * H).text).toMatch(/woke/i);
  });

  it("wake_me says so when self-waking is off, instead of keeping a note that can never fire", () => {
    const cfg = { innerLife: { traits: [] } } as Cfg, id = start(cfg);
    const r = dispatchContinuityTool("brain_inner", id, { action: "wake_me", what: "x", hours: 1 } as never, cfg as never) as { text: string; isError?: boolean };
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/self-waking is off/);
  });

  it("the host call (brain_wake) claims, finishes, signals, stops, starts and reports as JSON", () => {
    const id = start(), call = (a: object, t: number) => JSON.parse(dispatchWakeTool(id, on(), a, t).text);
    const c = call({ action: "claim" }, T0 + 40 * H);
    expect(c.wake.prompt).toBeTruthy();
    expect(call({ action: "finish", wake_id: c.wake.id, ok: true, text: "let it pass" }, T0 + 40 * H)).toMatchObject({ outcome: "passed", paused: false });
    expect(call({ action: "stop", reason: "stopped by the owner" }, T0 + 60 * H)).toMatchObject({ paused: true });
    expect(call({ action: "claim" }, T0 + 60 * H)).toEqual({ wake: null, skip: "paused" });
    expect(call({ action: "start" }, T0 + 60 * H)).toMatchObject({ paused: false });
    expect(call({ action: "signal", event: "x" }, T0 + 60 * H)).toEqual({ matched: 0 });
    expect(call({ action: "status" }, T0 + 60 * H).recent[0]).toMatchObject({ status: "passed" });
    expect(dispatchWakeTool(id, on(), { action: "nope" }, T0).isError).toBe(true);
  });

  it("two processes pulsing the same brain cannot both get the wake", () => {
    const id = start(), t = T0 + 40 * H;
    const got = [claimWake(id, on(), t), claimWake(id, on(), t)].filter((c) => c.wake);
    expect(got).toHaveLength(1);
  });

  it("v31 -> v32 only adds tables, and reset clears them", () => {
    const id = start();
    addWant(id, on(), { what: "keep this want" }, T0);
    const db = getDb(id);
    for (const t of ["inner_wakes", "inner_wake_notes", "inner_wake_state"]) db.exec(`DROP TABLE ${t}`);
    db.exec("DELETE FROM schema_version; INSERT INTO schema_version VALUES (31);");
    closeDb(id);
    expect((getDb(id).prepare("SELECT version FROM schema_version").get() as { version: number }).version).toBe(38);
    expect(getDb(id).prepare("SELECT 1 FROM inner_wants WHERE what = 'keep this want'").get()).toBeTruthy();
    expect(claimWake(id, on(), T0 + 40 * H).wake).toBeTruthy();
    resetBrain(id);
    expect((getDb(id).prepare("SELECT COUNT(*) AS n FROM inner_wakes").get() as { n: number }).n).toBe(0);
  });
});
