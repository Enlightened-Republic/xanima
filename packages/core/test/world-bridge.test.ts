import { randomUUID } from "node:crypto";
import { describe, it, expect } from "vitest";
import { getDb, closeDb } from "../src/db.js";
import { syncWorldReceipts, worldTurnContext } from "../src/world-bridge.js";
import { resetBrain } from "../src/reset.js";
import { writeNode } from "../src/nodes.js";
import { innerSnapshot } from "../src/inner-life.js";

const binding = { world: "ether-hollow", resident: "glitch" };
const cfg = { innerLife: true };
const T = Date.UTC(2027,0,1,12);
const sale = { id:"sale-123",kind:"sale_completed",at:T,amountRC:8,item:"bass",counterparty:"Gion",expected:.25 };
const fresh = () => `world-bridge-${randomUUID()}`;

describe("world receipts (schema v39)", () => {
  it("adds only bridge tables to an old brain and resets the learned ledger with an explicit brain reset", () => {
    const id=fresh();
    try {
      const db=getDb(id);
      const node=writeNode(id,"semantic","old memory","preserve existing contents");
      db.exec("DROP TABLE world_bridge_binding; DROP TABLE world_bridge_receipts; DROP TABLE world_bridge_turns; UPDATE schema_version SET version=38;");
      closeDb(id);
      const migrated=getDb(id);
      expect(migrated.prepare("SELECT version FROM schema_version").get()).toEqual({version:39});
      expect(migrated.prepare("SELECT content FROM nodes WHERE id=?").get(node)).toEqual({content:"preserve existing contents"});
      syncWorldReceipts(id,cfg,{...binding, events:[sale]},T);
      worldTurnContext(id,cfg,{...binding,turnId:"wake-1"},T);
      const reset=resetBrain(id);
      expect(reset.other).toMatchObject({world_bridge_binding:1,world_bridge_receipts:1,world_bridge_turns:1});
      expect(migrated.prepare("SELECT count(*) AS n FROM world_bridge_binding").get()).toEqual({n:0});
      expect(migrated.prepare("SELECT count(*) AS n FROM world_bridge_receipts").get()).toEqual({n:0});
    } finally {closeDb(id);}
  });
  it("updates actual inner state once and does not tick on a repeated decision-turn ID", () => {
    const id=fresh();
    try {
      const first=worldTurnContext(id,cfg,{...binding,turnId:"first"},T-1000);
      expect(first.repeatedTurn).toBe(false);
      syncWorldReceipts(id,cfg,{...binding,events:[sale]},T);
      const state=innerSnapshot(id,cfg,T)!;
      expect(state.dopamine.lastRpe).toBeCloseTo(.75);
      expect(state.moodlets.some(x=>x.key==="pleased")).toBe(true);
      expect(syncWorldReceipts(id,cfg,{...binding,events:[sale]},T+10).results[0]?.status).toBe("duplicate");
      const context=worldTurnContext(id,cfg,{...binding,turnId:"second"},T+1000);
      expect(context.recent).toEqual([{kind:"sale_completed",at:T,item:"bass",counterparty:"Gion",amountRC:8}]);
      const db=getDb(id);
      const before=db.prepare("SELECT last_tick_at FROM inner_state WHERE id='singleton'").get();
      expect(worldTurnContext(id,cfg,{...binding,turnId:"second"},T+5000).repeatedTurn).toBe(true);
      expect(db.prepare("SELECT last_tick_at FROM inner_state WHERE id='singleton'").get()).toEqual(before);
      const receipt= db.prepare("SELECT node_id FROM world_bridge_receipts WHERE event_id=?").get(sale.id) as {node_id:string};
      db.prepare("UPDATE nodes SET status='retracted' WHERE id=?").run(receipt.node_id);
      expect(worldTurnContext(id,cfg,{...binding,turnId:"third"},T+6000).recent).toEqual([]);
    } finally {closeDb(id);}
  });
});
