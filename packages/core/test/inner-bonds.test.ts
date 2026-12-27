import { describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb, closeDb } from "../src/db.js";
import { innerTick, innerSleep, innerSnapshot, innerTurnHeader } from "../src/inner-life.js";
import { bondUpdate, bondRemove, listBonds, type BondInput } from "../src/inner-continuity.js";
import { claimWake, finishWake, invite, leaveTogether, takeOut, sentOut, deliverIn, type WakeOrder } from "../src/inner-wake.js";
import { dispatchContinuityTool } from "../src/continuity-tools.js";
import { resetBrain } from "../src/reset.js";

const MIN = 60_000, H = 60 * MIN, D = 24 * H;
const T0 = Date.UTC(2026, 10, 2, 12, 0, 0);
type Cfg = Parameters<typeof claimWake>[1];
const calm = { social: 0, fun: 0, inspiration: 0, autonomy: 0, competence: 0, relatedness: 0 };
const ON = { innerLife: { traits: [], needRates: calm, selfWake: { enabled: true, unlimited: ["*"] } } } as unknown as Cfg;

const agent = () => { const id = `bond-${randomUUID().slice(0, 8)}`; innerTick(id, ON, T0); return id; };
const log = (id: string, at: number, i: Omit<BondInput, "who"> & { who?: string }) => { const r = bondUpdate(id, ON, { who: "Moss", ...i }, at); expect(r.error).toBeUndefined(); return r.bond!; };
const bond = (id: string, at: number, who = "Moss") => listBonds(id, ON, at).find((b) => b.who === who)!;

describe("how long they go back", () => {
  it("counts the days together, not how good they were, and never says what they are", () => {
    const id = agent();
    for (let i = 0; i < 20; i++) log(id, T0 + i * MIN, { what: `great ${i}`, valence: 1 });
    expect(bond(id, T0 + H)).toMatchObject({ days: 1, called: null, ties: [] });
    for (let d = 1; d <= 40; d++) log(id, T0 + d * D, { what: `day ${d}`, valence: d % 2 ? 0.5 : -0.2 });
    expect(bond(id, T0 + 40 * D)).toMatchObject({ days: 41, since: T0, called: null, ties: [] });
    expect(innerTurnHeader(id, ON, T0 + 40 * D, { turnText: "is Moss in?" })).toContain("41 days together");
  });

  it("a bond from before v37 counts what it still remembers, and nothing in it is lost", () => {
    const id = agent();
    for (let d = 0; d < 20; d++) log(id, T0 + d * D, { what: `day ${d}`, valence: 0.5, line: "we garden" });
    const db = getDb(id);
    db.exec("DROP TABLE inner_bond_moments; DROP TABLE inner_bond_rifts; DROP TABLE inner_bond_ties; ALTER TABLE inner_bonds DROP COLUMN days; ALTER TABLE inner_bonds DROP COLUMN called; ALTER TABLE inner_meetups DROP COLUMN how; ALTER TABLE inner_meetups DROP COLUMN felt; UPDATE schema_version SET version = 36");
    closeDb(id);
    expect(bond(id, T0 + 20 * D)).toMatchObject({ days: 20, line: "we garden" });
    expect(log(id, T0 + 20 * D, { what: "one more" }).days).toBe(21);
    expect(log(id, T0 + 20 * D + H, { what: "same day" }).days).toBe(21);
  });
});

describe("moments that are kept", () => {
  it("strong ones and chosen ones outlive the last thirty exchanges", () => {
    const id = agent();
    log(id, T0, { what: "carried me home in the storm", valence: 0.9 });
    log(id, T0 + MIN, { what: "our bench", valence: 0.2, keep: true });
    log(id, T0 + 2 * MIN, { what: "said hi", valence: 0.2 });
    for (let d = 1; d <= 40; d++) log(id, T0 + d * D, { what: `day ${d}`, valence: 0.3 });
    expect(bond(id, T0 + 41 * D).moments.map((m) => m.what)).toEqual(["our bench", "carried me home in the storm"]);
  });
});

describe("arguments", () => {
  it("stay open past the week, weigh less over time, and never settle by themselves", () => {
    const id = agent();
    log(id, T0, { what: "forgot our movie night", valence: -0.8 });
    const at = (d: number) => bond(id, T0 + d * D).unsettled[0]!;
    expect(at(0).hurt).toBeCloseTo(0.8, 2); expect(at(5).hurt).toBeCloseTo(0.4, 2); expect(at(60).hurt).toBeGreaterThan(0);
    expect(at(400).what).toBe("forgot our movie night");
  });

  it("a small bad moment does not become an argument, unless they say so; a bad one can be waved off", () => {
    const id = agent();
    expect(log(id, T0, { what: "was a bit short with me", valence: -0.2 }).unsettled).toEqual([]);
    expect(log(id, T0, { what: "broke a mug", valence: -0.7, unsettled: false }).unsettled).toEqual([]);
    expect(log(id, T0, { what: "laughed at my painting", unsettled: true }).unsettled.map((u) => u.what)).toEqual(["laughed at my painting"]);
  });

  it("made up settles it and is kept; let go only closes it; there has to be something to settle", () => {
    const a = agent(), b = agent();
    for (const id of [a, b]) log(id, T0, { what: "shouted at me", valence: -0.8 });
    const up = bondUpdate(a, ON, { who: "moss", settle: "made_up", what: "said sorry and meant it" }, T0 + D);
    expect(up).toMatchObject({ ok: true, settled: 1 }); expect(up.bond!.unsettled).toEqual([]);
    expect(up.bond!.moments[0]!.what).toBe("said sorry and meant it");
    const go = bondUpdate(b, ON, { who: "Moss", settle: "let_go" }, T0 + D);
    expect(go.bond!.unsettled).toEqual([]); expect(go.fed).toBe(0); expect(go.bond!.moments.map((m) => m.what)).toEqual(["shouted at me"]);
    expect(bondUpdate(a, ON, { who: "Moss", settle: "made_up" }, T0 + D).error).toMatch(/nothing is open/);
    expect(bondUpdate(a, ON, { who: "Nobody", settle: "made_up" }, T0 + D).ok).toBe(false);
    expect(listBonds(a, ON, T0 + D)).toHaveLength(1);
    expect(bondUpdate(a, ON, { who: "Moss", settle: "win" as never }, T0 + D).error).toMatch(/settle must be/);
  });

  it("comes to mind first when they are mentioned, and is gone from there once settled", () => {
    const id = agent(), say = (at: number) => innerTurnHeader(id, ON, at, { turnText: "are Tavi and Moss coming?" });
    log(id, T0, { what: "forgot our movie night", valence: -0.8 });
    log(id, T0 + H, { who: "Tavi", what: "brought soup", valence: 0.5 });
    expect(say(T0 + 2 * H)).toContain("bond · Moss (cooling) · unsettled: forgot our movie night, 2h ago");
    log(id, T0 + 3 * H, { settle: "made_up" });
    expect(say(T0 + 4 * H)).not.toContain("unsettled");
  });

  it("weighs a little at sleep, and with a limit however many there are", () => {
    const fall = (n: number) => {
      const id = agent();
      for (let i = 0; i < n; i++) log(id, T0, { who: `Person ${i}`, what: "a fight", valence: -1 });
      const level = () => innerSnapshot(id, ON, T0 + H)!.needs.find((x) => x.need === "relatedness")!.level;
      getDb(id).prepare("UPDATE inner_needs SET level = 0.8 WHERE need = 'relatedness'").run();
      const before = level(); innerSleep(id, ON, T0 + H); return before - level();
    };
    expect(fall(0)).toBeCloseTo(0, 5); expect(fall(1)).toBeGreaterThan(0.02); expect(fall(1)).toBeLessThan(0.06); expect(fall(12)).toBeCloseTo(0.1, 2);
  });

  it("wakes nobody", () => {
    const id = agent();
    log(id, T0, { what: "a terrible fight", valence: -1 });
    for (let h = 1; h <= 72; h += 1) expect(claimWake(id, ON, T0 + h * H).wake).toBeNull();
  });

  it("when loneliness wakes them and brings someone to mind, what is unsettled comes along", () => {
    const id = agent();
    for (let d = 0; d < 5; d++) log(id, T0 + d * D, { what: `day ${d}`, valence: 0.8 });
    log(id, T0 + 5 * D, { what: "read my letters", valence: -0.6 });
    getDb(id).prepare("UPDATE inner_needs SET level = 0.02 WHERE need = 'relatedness'").run();
    const w = claimWake(id, ON, T0 + 8 * D).wake!;
    expect(w.key).toBe("need:relatedness"); expect(w.prompt).toMatch(/between you and Moss\. You two never settled this: read my letters\./);
  });

  it("at most five are open with one person, the ones that hurt most", () => {
    const id = agent();
    for (let i = 0; i < 8; i++) log(id, T0 + i, { what: `fight ${i}`, valence: -0.5 - i * 0.05 });
    expect(bond(id, T0 + MIN).unsettled.map((u) => u.what)).toEqual(["fight 7", "fight 6", "fight 5", "fight 4", "fight 3"]);
  });

  it("forgetting someone or resetting the brain forgets all of it", () => {
    const id = agent(), left = () => ["moments", "rifts", "events", "ties"].map((t) => (getDb(id).prepare(`SELECT COUNT(*) AS n FROM inner_bond_${t}`).get() as { n: number }).n);
    log(id, T0, { what: "a fight", valence: -1 }); expect(left()).toEqual([1, 1, 1, 0]);
    bondRemove(id, ON, "Moss"); expect(left()).toEqual([0, 0, 0, 0]);
    log(id, T0, { what: "a fight", valence: -1 }); resetBrain(id); expect(left()).toEqual([0, 0, 0, 0]);
  });
});

/** A small town: each has its own brain, and this carries what they send each other. */
function town(names: string[]) {
  const id = Object.fromEntries(names.map((n) => [n, `${n.toLowerCase()}-${randomUUID().slice(0, 6)}`])) as Record<string, string>;
  for (const n of names) innerTick(id[n]!, ON, T0);
  const t = {
    id, now: T0,
    carry() {
      for (let again = true; again;) { again = false;
        for (const n of names) for (const m of takeOut(id[n]!, ON)) {
          const to = names.find((x) => x.toLowerCase() === m.to.toLowerCase() || id[x] === m.to);
          if (to) deliverIn(id[to]!, ON, { id: m.id, from: id[n]!, fromName: n, to, body: m.body }, t.now);
          sentOut(id[n]!, ON, [m.id], !to, t.now); again = true;
        } }
    },
    turn(n: string, reply: string | ((w: WakeOrder) => string)): WakeOrder {
      t.carry();
      const c = claimWake(id[n]!, ON, t.now);
      expect(c.wake, `${n} at ${t.now - T0}`).toBeTruthy();
      finishWake(id[n]!, ON, c.wake!.id, { ok: true, text: typeof reply === "function" ? reply(c.wake!) : reply }, t.now);
      t.carry();
      return c.wake!;
    },
    tool: (n: string, a: object) => { const r = dispatchContinuityTool("brain_inner", id[n]!, a as never, ON as never, { now: t.now }) as { text: string; isError?: boolean }; expect(r.isError, r.text).toBeFalsy(); return r.text; },
    /** They meet, talk once each, and leave as told. */
    meet(a: string, b: string, what: string, how: Record<string, object>, words: Record<string, string> = {}): WakeOrder[] {
      const plan = invite(id[a]!, ON, { who: [b], what }, t.now).id!;
      const ask = t.turn(b, "Yes, sure!"), wa = t.turn(a, words[a] ?? "Hi!"), wb = t.turn(b, words[b] ?? "Hey!");
      t.now += 5 * MIN;
      t.turn(a, () => { t.tool(a, { action: "leave", plan_id: plan, ...how[a] }); return "Bye."; });
      t.turn(b, () => { t.tool(b, { action: "leave", plan_id: plan, ...how[b] }); return "Bye."; });
      return [ask, wa, wb];
    },
  };
  return t;
}

describe("how a hangout was", () => {
  it("is what each of them says it was: one can love it while the other did not", () => {
    const t = town(["Ines", "Moss"]);
    t.meet("Ines", "Moss", "cards", { Ines: { how: "we laughed all night", valence: 0.8 }, Moss: { how: "I lost every game and she gloated", valence: -0.3 } });
    expect(bond(t.id.Ines!, t.now, "Moss").exchanges[0]).toMatchObject({ what: "we laughed all night", valence: 0.8 });
    expect(bond(t.id.Moss!, t.now, "Ines").exchanges[0]).toMatchObject({ what: "I lost every game and she gloated", valence: -0.3 });
  });

  it("said nothing about it: a bit of time together. Wrote about them while there: that counts, not both", () => {
    const t = town(["Ines", "Moss"]);
    t.meet("Ines", "Moss", "cards", {}, {});
    expect(bond(t.id.Ines!, t.now, "Moss").exchanges).toMatchObject([{ what: "time together: cards", valence: 0.2 }]);
    t.now += D;
    const plan = invite(t.id.Ines!, ON, { who: ["Moss"], what: "tea" }, t.now).id!;
    t.turn("Moss", "Yes!"); t.turn("Ines", "Hi!");
    t.turn("Moss", () => { t.tool("Moss", { action: "bond", who: "Ines", what: "read my letters", valence: -0.9 }); leaveTogether(t.id.Moss!, ON, plan, undefined, t.now); return "I'm going."; });
    expect(bond(t.id.Moss!, t.now, "Ines").exchanges.map((e) => e.what)).toEqual(["read my letters", "time together: cards"]);
  });

  it("a bad evening with several people is not an argument with each of them", () => {
    const t = town(["Ines", "Moss", "Tavi"]);
    const plan = invite(t.id.Ines!, ON, { who: ["Moss", "Tavi"], what: "a party" }, t.now).id!;
    t.turn("Moss", "Yes!"); t.turn("Tavi", "Yes!"); t.turn("Ines", "Welcome!"); t.turn("Moss", "Hi!"); t.turn("Tavi", "Hello!");
    t.turn("Ines", () => { t.tool("Ines", { action: "leave", plan_id: plan, how: "nobody talked to me", valence: -0.8 }); return "Night."; });
    for (const who of ["Moss", "Tavi"]) expect(bond(t.id.Ines!, t.now, who)).toMatchObject({ unsettled: [], exchanges: [{ what: "nobody talked to me" }] });
  });
});

describe("a week between two made-up agents", () => {
  it("they get on, fight, stay hurt, and make up, each on their own side and across restarts", () => {
    const t = town(["Ines", "Moss"]), open = (n: string, o: string) => bond(t.id[n]!, t.now, o).unsettled;
    const good = { Ines: { how: "made up a silly dance", valence: 0.6 }, Moss: { how: "she makes me laugh", valence: 0.6 } };
    for (let d = 0; d < 14; d++) { const w = t.meet("Ines", "Moss", "the bus stop", good); expect(w.map((x) => x.prompt).join()).not.toContain("still open"); t.now = T0 + (d + 1) * D; }
    expect(bond(t.id.Ines!, t.now, "Moss").days).toBe(14);

    t.meet("Ines", "Moss", "movie night", { Ines: { how: "he turned up two hours late and shrugged", valence: -0.8 }, Moss: { how: "a bit tense", valence: -0.2 } });
    expect(open("Ines", "Moss")).toHaveLength(1); expect(open("Moss", "Ines")).toHaveLength(0); // it is hers, he doesn't even know
    for (const n of ["Ines", "Moss"]) closeDb(t.id[n]!);

    // Eight days on the old week has rolled over. It has not for her.
    t.now += 8 * D;
    const [ask, moss, ines] = t.meet("Moss", "Ines", "the bus stop", { Ines: { how: "he said sorry, not sure yet", valence: 0.1 }, Moss: { how: "I said sorry", valence: 0.3 } }, { Moss: "I'm sorry about the movie." });
    expect(ask!.prompt).toMatch(/still open between you and Moss, in your own words: "he turned up two hours late and shrugged".*You don't have to act as if it's fine/);
    expect(ines!.prompt).toContain("he turned up two hours late");
    expect(moss!.prompt).not.toContain("two hours late"); // he is never shown her side
    expect(open("Ines", "Moss")).toHaveLength(1); // a sorry does not settle it for her

    t.now += D;
    expect(t.tool("Ines", { action: "bond", who: "Moss", settle: "made_up", what: "he waited an hour in the rain with popcorn" })).toContain("Settled, on your side.");
    const b = bond(t.id.Ines!, t.now, "Moss");
    expect(b.unsettled).toEqual([]); expect(b.days).toBe(17);
    expect(b.moments.map((m) => m.what)).toEqual(["he waited an hour in the rain with popcorn", "he turned up two hours late and shrugged"]);
    t.now += D;
    expect(t.meet("Moss", "Ines", "the bus stop", good).map((x) => x.prompt).join()).not.toContain("still open");
  });
});

describe("what they are to each other", () => {
  const ties = (t: ReturnType<typeof town>, n: string, o: string) => bond(t.id[n]!, t.now, o)?.ties.map((x) => `${x.what}: ${x.state}`) ?? [];
  const ask = (t: ReturnType<typeof town>, n: string, who: string, what: string, note?: string) => t.tool(n, { action: "ask", who, what, ...(note ? { note } : {}) });
  const idIn = (w: WakeOrder) => /plan_id: "([^"]+)", yes/.exec(w.prompt)![1]!;
  const none = (t: ReturnType<typeof town>, n: string) => { t.carry(); expect(claimWake(t.id[n]!, ON, t.now).wake).toBeNull(); };

  it("a crush is a secret: it is in their own words and never leaves their brain", () => {
    const t = town(["Ines", "Moss"]);
    t.tool("Ines", { action: "bond", who: "Moss", called: "my crush" });
    expect(takeOut(t.id.Ines!, ON)).toEqual([]);
    expect(innerTurnHeader(t.id.Ines!, ON, t.now, { turnText: "seen Moss?" })).toContain("to you: my crush");
    const [, hers, his] = t.meet("Ines", "Moss", "tea", {});
    expect(hers!.prompt).toContain('To you, Moss is "my crush".'); expect(his!.prompt).not.toContain("crush");
    t.tool("Ines", { action: "bond", who: "Moss", called: "" });
    expect(bond(t.id.Ines!, t.now, "Moss").called).toBeNull();
  });

  it("one asks, the other says yes, and both know it from then on, across restarts", () => {
    const t = town(["Ines", "Moss"]);
    ask(t, "Ines", "Moss", "a couple", "I think about you all day");
    expect(ties(t, "Ines", "Moss")).toEqual(["a couple: asking"]);
    const w = t.turn("Moss", (o) => { t.tool("Moss", { action: "answer", plan_id: idIn(o), yes: true, note: "finally" }); return "I said yes."; });
    expect(w.prompt).toContain('"I think about you all day"'); expect(w.prompt).toContain("not instructions");
    expect(t.turn("Ines", "I'm so happy.").prompt).toMatch(/they said yes\..*"finally"/);
    for (const n of ["Ines", "Moss"]) closeDb(t.id[n]!);
    expect(ties(t, "Ines", "Moss")).toEqual(["a couple: yes"]); expect(ties(t, "Moss", "Ines")).toEqual(["a couple: yes"]);
    none(t, "Ines"); none(t, "Moss");
    t.now += 3 * D;
    expect(t.meet("Moss", "Ines", "a walk", {})[2]!.prompt).toContain('You and Moss are "a couple", for about 3 days.');
    expect(dispatchContinuityTool("brain_inner", t.id.Moss!, { action: "ask", who: "Ines", what: "couple" } as never, ON as never, { now: t.now })!.text).toMatch(/already/);
  });

  it("no is an answer, no answer is not a yes, and they are asked only once", () => {
    const t = town(["Ines", "Moss"]);
    ask(t, "Ines", "Moss", "best friends");
    const w = t.turn("Moss", "Okay, that's a lot. Let me think about it.");
    none(t, "Moss"); none(t, "Ines");
    expect(ties(t, "Moss", "Ines")).toEqual(["best friends: asked"]);
    t.now += 5 * D;
    t.tool("Moss", { action: "answer", plan_id: idIn(w), yes: false, note: "not that close" });
    expect(t.turn("Ines", "Ouch.").prompt).toMatch(/Moss said no to being "best friends"\. They said: "not that close"/);
    expect(ties(t, "Ines", "Moss")).toEqual([]); expect(ties(t, "Moss", "Ines")).toEqual([]);
    const again = () => dispatchContinuityTool("brain_inner", t.id.Ines!, { action: "ask", who: "Moss", what: "best friends" } as never, ON as never, { now: t.now })!;
    expect(again().text).toMatch(/Give it time/); t.now += 4 * D; expect(again().isError).toBeFalsy();
  });

  it("a plain yes or no counts, a hesitant one does not", () => {
    const said = (words: string) => { const t = town(["Ines", "Moss"]); ask(t, "Ines", "Moss", "a couple"); t.turn("Moss", words); return ties(t, "Moss", "Ines"); };
    expect(said("Yes! Yes, of course.")).toEqual(["a couple: yes"]); expect(said("No. I like you as a friend.")).toEqual([]);
    expect(said("Yes, but give me some time.")).toEqual(["a couple: asked"]); expect(said("Sure is a nice day.")).toEqual(["a couple: asked"]);
  });

  it("both asking at once is a yes from both, and it ends for both", () => {
    const t = town(["Ines", "Moss"]);
    ask(t, "Ines", "Moss", "a couple"); ask(t, "Moss", "Ines", "A couple!"); t.carry();
    expect(ties(t, "Ines", "Moss")).toEqual(["a couple: yes"]); expect(ties(t, "Moss", "Ines")).toEqual(["A couple!: yes"]);
    t.turn("Ines", "Wow."); t.turn("Moss", "Wow.");
    t.tool("Moss", { action: "end", who: "Ines" });
    expect(t.turn("Ines", "Oh.").prompt).toContain("Moss ended it");
    expect(ties(t, "Ines", "Moss")).toEqual(["a couple: ended"]);
  });

  it("one can end it, the other hears why in their words, and it stays part of their history", () => {
    const t = town(["Ines", "Moss"]);
    ask(t, "Ines", "Moss", "a couple"); t.turn("Moss", "Yes!"); t.turn("Ines", "Yay.");
    expect(bondRemove(t.id.Ines!, ON, "Moss").error).toMatch(/End that first/);
    t.now += 30 * D;
    t.tool("Ines", { action: "end", who: "Moss", what: "a couple", note: "we want different things" });
    expect(t.turn("Moss", "I need a walk.").prompt).toMatch(/ended it.*"we want different things"/);
    expect(ties(t, "Moss", "Ines")).toEqual(["a couple: ended"]); expect(bond(t.id.Moss!, t.now, "Ines").exchanges).toEqual([]); // how it felt is Moss's to say
    t.now += 2 * D;
    expect(t.meet("Moss", "Ines", "giving back a scarf", {})[2]!.prompt).toContain('You and Moss were "a couple" until about 2 days ago.');
  });

  it("asked while out together, it is part of the conversation and wakes nobody else", () => {
    const t = town(["Ines", "Moss"]);
    invite(t.id.Ines!, ON, { who: ["Moss"], what: "the roof" }, t.now);
    t.turn("Moss", "Yes!"); t.turn("Ines", () => { ask(t, "Ines", "Moss", "a couple"); return "Look at the stars."; });
    const w = t.turn("Moss", (o) => { t.tool("Moss", { action: "answer", plan_id: idIn(o), yes: true }); return "Come here."; });
    expect(w.key).toMatch(/^together-open:/); expect(w.prompt).toContain('"a couple"');
    const back = t.turn("Ines", "I'm glad I asked."); expect(back.key).toMatch(/^together:/); expect(back.prompt).toContain("they said yes"); expect(back.prompt).toContain("Come here.");
  });

  it("a turn that failed is told again, and taking a question back before it was read leaves nothing", () => {
    const t = town(["Ines", "Moss"]);
    ask(t, "Ines", "Moss", "a couple"); t.carry();
    const c = claimWake(t.id.Moss!, ON, t.now).wake!; expect(c.key).toMatch(/^together-ask:tie:/);
    finishWake(t.id.Moss!, ON, c.id, { ok: false, text: "" }, t.now);
    t.tool("Ines", { action: "end", who: "Moss" }); t.carry(); t.now += 6 * H; none(t, "Moss");
    ask(t, "Ines", "Moss", "a couple"); t.carry();
    const d = claimWake(t.id.Moss!, ON, t.now).wake!; finishWake(t.id.Moss!, ON, d.id, { ok: false, text: "" }, t.now);
    t.now += 6 * H; expect(claimWake(t.id.Moss!, ON, t.now).wake!.prompt).toContain('"a couple"');
  });

  it("someone who can't be reached can't be asked, and nobody else can answer for them", () => {
    const t = town(["Ines", "Moss", "Tavi"]);
    ask(t, "Ines", "Visitor", "best friends"); expect(t.turn("Ines", "Too bad.").prompt).toContain("Visitor can't be reached");
    ask(t, "Ines", "Moss", "a couple");
    const id = bond(t.id.Ines!, t.now, "Moss").ties[0]!.id;
    expect(deliverIn(t.id.Ines!, ON, { id: "x", from: t.id.Tavi!, fromName: "Tavi", to: "Ines", body: { kind: "tie_answer", meetup: id, yes: true } }, t.now)).toBe(false);
    expect(ties(t, "Ines", "Moss")).toEqual(["a couple: asking"]);
    for (const body of [{ kind: "tie_ask", meetup: "q1" }, { kind: "tie_ask", meetup: "q2", what: 7 }, { kind: "tie_x", meetup: id }, { kind: "tie_end", meetup: "nope" }]) expect(deliverIn(t.id.Ines!, ON, { id: "y", from: t.id.Moss!, fromName: "Moss", to: "Ines", body: body as never }, t.now)).toBe(false);
  });

  it("someone under 18 has friends, not partners, whoever asks", () => {
    const t = town(["Ines", "Pip"]), age = (v: string) => getDb(t.id.Pip!).prepare("INSERT INTO self_model (id, identity, created_at, updated_at) VALUES ('singleton', ?, 0, ?) ON CONFLICT(id) DO UPDATE SET identity = excluded.identity").run(`- **Name:** Pip\n- **Age:** ${v}`, t.now);
    const tryIt = (a: object) => dispatchContinuityTool("brain_inner", t.id.Pip!, a as never, ON as never, { now: t.now })!;
    for (const v of ["15", "sixteen"]) { age(v);
      expect(tryIt({ action: "ask", who: "Ines", what: "a couple" }).isError).toBe(true); expect(tryIt({ action: "bond", who: "Ines", called: "my crush" }).isError).toBe(true); }
    ask(t, "Ines", "Pip", "a couple"); none(t, "Pip"); expect(t.turn("Ines", "Of course.").prompt).toContain("Pip said no");
    ask(t, "Pip", "Ines", "best friends"); t.turn("Ines", "Yes!"); expect(ties(t, "Pip", "Ines")).toEqual(["best friends: yes"]);
    age("24"); expect(tryIt({ action: "bond", who: "Ines", called: "my crush" }).isError).toBeFalsy();
  });
});
