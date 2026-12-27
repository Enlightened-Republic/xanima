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

describe("closeness", () => {
  it("takes weeks to build, and one great day does not make a best friend", () => {
    const id = agent();
    for (let i = 0; i < 20; i++) log(id, T0 + i * MIN, { what: `great ${i}`, valence: 1 });
    expect(bond(id, T0 + H).close).toBe("you hardly know each other");
    for (let d = 1; d <= 30; d++) log(id, T0 + d * D, { what: `day ${d}`, valence: 0.5 });
    expect(bond(id, T0 + 30 * D).closeness).toBeGreaterThan(0.7);
    expect(bond(id, T0 + 30 * D).close).toBe("you're close");
  });

  it("one terrible day does not end a long friendship, but it shows", () => {
    const id = agent();
    for (let d = 0; d < 40; d++) log(id, T0 + d * D, { what: `day ${d}`, valence: 0.6 });
    const before = bond(id, T0 + 40 * D).closeness;
    for (let i = 0; i < 10; i++) log(id, T0 + 40 * D + i * MIN, { what: `fight ${i}`, valence: -1 });
    const after = bond(id, T0 + 40 * D + H);
    expect(after.closeness).toBeLessThan(before);
    expect(after.closeness).toBeGreaterThan(before - 0.15);
    expect(after.direction).toBe("cooling");
  });

  it("holds for two weeks without contact, then fades slowly and never to nothing", () => {
    const id = agent();
    for (let d = 0; d < 40; d++) log(id, T0 + d * D, { what: `day ${d}`, valence: 0.6 });
    const end = T0 + 39 * D, top = bond(id, end).closeness;
    expect(bond(id, end + 14 * D).closeness).toBe(top);
    expect(bond(id, end + 74 * D).closeness).toBeCloseTo(top * 0.75, 2);
    expect(bond(id, end + 2000 * D).closeness).toBeCloseTo(top / 2, 2);
    // and picks up from there
    expect(log(id, end + 74 * D, { what: "back again", valence: 1 }).closeness).toBeGreaterThan(top * 0.75);
  });

  it("someone met twice and a friend of a year are not the same, however the week went", () => {
    const id = agent();
    for (let d = 0; d < 360; d += 6) log(id, T0 + d * D, { what: `day ${d}`, valence: 0.6 });
    log(id, T0 + 359 * D, { who: "Tavi", what: "nice chat", valence: 0.6 }); log(id, T0 + 360 * D, { who: "Tavi", what: "nice chat again", valence: 0.6 });
    const t = T0 + 360 * D;
    expect(bond(id, t).closeness).toBeGreaterThan(0.7); expect(bond(id, t, "Tavi").closeness).toBeLessThan(0.15);
    expect(bond(id, t, "Tavi").direction).toBe("warming");
  });

  it("speed makes it faster", () => {
    const slow = agent(), fast = agent(), cfg = { innerLife: { ...(ON as { innerLife: object }).innerLife, bonds: { speed: 4 } } } as unknown as Cfg;
    bondUpdate(slow, ON, { who: "Moss", what: "x", valence: 0.5 }, T0); bondUpdate(fast, cfg, { who: "Moss", what: "x", valence: 0.5 }, T0);
    expect(listBonds(fast, cfg, T0)[0]!.closeness).toBeGreaterThan(3 * bond(slow, T0).closeness);
  });

  it("a bond from before v37 is worked out from what it still remembers, and nothing in it is lost", () => {
    const id = agent();
    for (let d = 0; d < 20; d++) log(id, T0 + d * D, { what: `day ${d}`, valence: 0.5, line: "we garden" });
    const want = bond(id, T0 + 20 * D), db = getDb(id);
    db.exec("DROP TABLE inner_bond_moments; DROP TABLE inner_bond_rifts; ALTER TABLE inner_bonds DROP COLUMN closeness; ALTER TABLE inner_bonds DROP COLUMN closest; ALTER TABLE inner_meetups DROP COLUMN how; ALTER TABLE inner_meetups DROP COLUMN felt; UPDATE schema_version SET version = 36");
    closeDb(id);
    const got = bond(id, T0 + 20 * D);
    expect(got.closeness).toBeCloseTo(want.closeness, 2); expect(got.line).toBe("we garden");
    expect(log(id, T0 + 20 * D, { what: "one more" }).closeness).toBeGreaterThan(got.closeness);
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
  it("stay open past the week, hurt less over time, and never settle by themselves", () => {
    const id = agent();
    log(id, T0, { what: "forgot our movie night", valence: -0.8 });
    const at = (d: number) => bond(id, T0 + d * D).unsettled[0]!;
    expect(at(0).feels).toBe("it's still raw"); expect(at(5).feels).toBe("it still stings"); expect(at(60).feels).toMatch(/never settled/);
    expect(at(400).what).toBe("forgot our movie night");
  });

  it("a small bad moment does not become an argument, unless they say so; a bad one can be waved off", () => {
    const id = agent();
    expect(log(id, T0, { what: "was a bit short with me", valence: -0.2 }).unsettled).toEqual([]);
    expect(log(id, T0, { what: "broke a mug", valence: -0.7, unsettled: false }).unsettled).toEqual([]);
    expect(log(id, T0, { what: "laughed at my painting", unsettled: true }).unsettled.map((u) => u.what)).toEqual(["laughed at my painting"]);
  });

  it("made up settles it, brings them closer and is kept; let go only closes it; there has to be something to settle", () => {
    const a = agent(), b = agent();
    for (const id of [a, b]) log(id, T0, { what: "shouted at me", valence: -0.8 });
    const was = bond(a, T0).closeness;
    const up = bondUpdate(a, ON, { who: "moss", settle: "made_up", what: "said sorry and meant it" }, T0 + D);
    expect(up).toMatchObject({ ok: true, settled: 1 }); expect(up.bond!.unsettled).toEqual([]);
    expect(up.bond!.closeness).toBeGreaterThan(was); expect(up.bond!.moments[0]!.what).toBe("said sorry and meant it");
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
    expect(say(T0 + 2 * H)).toContain("bond · Moss (cooling) · unsettled: forgot our movie night, 2h ago, it's still raw");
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
    const id = agent(), left = () => ["moments", "rifts", "events"].map((t) => (getDb(id).prepare(`SELECT COUNT(*) AS n FROM inner_bond_${t}`).get() as { n: number }).n);
    log(id, T0, { what: "a fight", valence: -1 }); expect(left()).toEqual([1, 1, 1]);
    bondRemove(id, ON, "Moss"); expect(left()).toEqual([0, 0, 0]);
    log(id, T0, { what: "a fight", valence: -1 }); resetBrain(id); expect(left()).toEqual([0, 0, 0]);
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
    expect(bond(t.id.Ines!, t.now, "Moss").close).toBe("you know each other well");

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
    expect(b.unsettled).toEqual([]); expect(b.close).toBe("you know each other well");
    expect(b.moments.map((m) => m.what)).toEqual(["he waited an hour in the rain with popcorn", "he turned up two hours late and shrugged"]);
    t.now += D;
    expect(t.meet("Moss", "Ines", "the bus stop", good).map((x) => x.prompt).join()).not.toContain("still open");
  });
});
