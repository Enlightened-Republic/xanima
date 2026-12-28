/** Self-waking over the service: brain_wake runs the same check as local mode, on the caller's own brain, only when switched on. */
import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { join } from "node:path";
import { startService, tool } from "./helpers.js";

const lonely = (root: string, agent: string) => {
  const db = new Database(join(root, "brains", agent, "brain.db"));
  db.prepare("UPDATE inner_needs SET level = 0.05 WHERE need = 'social'").run();
  db.close();
};

describe("brain_wake", () => {
  it("claims a wake for the caller's own brain, once, and takes the outcome", async () => {
    const h = await startService({ brain: { innerLife: { selfWake: { enabled: true } } } } as never);
    try {
      const a = h.mint("a"), b = h.mint("b");
      const call = async (t: string, args: object) => JSON.parse((await tool(h.url, t, "brain_wake", args as never)).text);
      expect((await call(a, { action: "claim" })).skip).toBe("nothing_strong_enough");
      expect((await call(b, { action: "claim" })).skip).toBe("nothing_strong_enough");
      lonely(h.root, "a");
      const c = await call(a, { action: "claim" });
      expect(c.wake.key).toBe("need:social");
      expect(c.wake.prompt).toContain("lonely");
      expect((await call(b, { action: "claim" })).wake).toBeNull(); // b's brain is untouched
      expect((await call(a, { action: "claim" })).skip).toBe("already_awake");
      expect(await call(a, { action: "finish", wake_id: c.wake.id, ok: true, text: "I'll let it pass." })).toMatchObject({ outcome: "passed" });
      await call(a, { action: "stop", reason: "stopped by the owner" });
      expect((await call(a, { action: "claim" })).skip).toBe("paused");
      expect((await call(b, { action: "claim" })).skip).toBe("nothing_strong_enough"); // stopping one stops only that one
    } finally { await h.stop(); }
  });

  it("contact: an unread text wakes the one it is for, once, and only when contact is on", async () => {
    const h = await startService({ brain: { innerLife: { selfWake: { enabled: true, contact: true } } } } as never);
    try {
      const a = h.mint("a"), b = h.mint("b");
      const call = async (t: string, args: object) => JSON.parse((await tool(h.url, t, "brain_wake", args as never)).text);
      const text = { action: "contact", kind: "text", from: "citizen", chat: "c1", count: 3 };
      expect(await call(a, text)).toEqual({ recorded: true });
      expect(await call(a, text)).toEqual({ recorded: false });
      expect((await call(b, { action: "claim" })).wake).toBeNull();
      const c = await call(a, { action: "claim" });
      expect(c.wake).toMatchObject({ kind: "contact", chats: [] });
      await call(a, { action: "finish", wake_id: c.wake.id, ok: true, text: "I wrote back." });
      expect((await call(a, { action: "claim" })).wake).toBeNull();
      expect(await call(a, { action: "left_off", session: "s1", text: "The gate is half painted.", done: true })).toEqual({ saved: true });
      expect((await call(a, { action: "left_off", session: "s2", read: true, fresh: true, private: true })).text).toContain("The gate is half painted.");
      expect((await call(a, { action: "left_off", session: "s2", read: true, fresh: true })).text).toMatch(/^\[What you just know\]\nIt's [^\n]+\.$/); // nobody vouched for it: only the time
      expect((await call(b, { action: "left_off", session: "s2", read: true, fresh: true, private: true })).text).not.toContain("gate");
      expect(await call(b, { action: "basics" })).toEqual({ text: "" });
      expect((await tool(h.url, a, "brain_inner", { action: "invite", who: "B", what: "Movies", hours: 2 })).text).toMatch(/Asked B/);
      const { messages } = await call(a, { action: "together_out" });
      expect(messages).toHaveLength(1);
      expect(await call(b, { action: "together_in", message: { id: messages[0].id, from: "a", fromName: "A", to: "B", body: messages[0].body } })).toEqual({ delivered: true });
      await call(a, { action: "together_sent", ids: [messages[0].id] });
      expect((await call(a, { action: "together_out" })).messages).toEqual([]);
      expect(await call(b, { action: "together_in", message: "nonsense" })).toEqual({ delivered: false });
      expect((await call(b, { action: "claim" })).wake.prompt).toMatch(/A asks you along: "Movies"/);
    } finally { await h.stop(); }
    const off = await startService({ brain: { innerLife: { selfWake: { enabled: true }, leftOff: false } } } as never);
    expect(JSON.parse((await tool(off.url, off.mint("b"), "brain_wake", { action: "left_off", session: "s1", text: "x" })).text)).toEqual({ saved: false });
    try {
      expect(JSON.parse((await tool(off.url, off.mint("a"), "brain_wake", { action: "contact", kind: "text", from: "owner", chat: "c1", count: 1 })).text)).toEqual({ recorded: false });
    } finally { await off.stop(); }
  });

  it("is off without selfWake, needs the write scope, and never touches the shared brain", async () => {
    const h = await startService({ brain: { innerLife: true } } as never);
    try {
      const a = h.mint("a");
      expect(JSON.parse((await tool(h.url, a, "brain_wake", { action: "claim" })).text)).toEqual({ wake: null, skip: "off" });
      expect((await tool(h.url, h.mint("ro", ["read"]), "brain_wake", { action: "claim" })).text).toMatch(/needs the write scope/);
      expect((await tool(h.url, a, "brain_wake", { action: "claim", visibility: "shared" })).isError).toBe(true);
    } finally { await h.stop(); }
  });
});
