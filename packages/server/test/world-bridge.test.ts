import { describe, it, expect } from "vitest";
import Database from "better-sqlite3";
import { join } from "node:path";
import { startService, tool, rpc } from "./helpers.js";
import { parseScopes } from "../src/tokens.js";
import { createEtherHollowBridge } from "../bin/ether-hollow-bridge.mjs";

const binding = { world: "ether-hollow", resident: "glitch-42" };
const sale = (at = Date.now()) => ({ id: "market-sale-100", kind: "sale_completed", at, counterparty: "Gion", item: "largemouth bass", amountRC: 8, expected: .25 });
const call = (h: Awaited<ReturnType<typeof startService>>, token: string, name: string, args: Record<string, unknown>) => tool(h.url, token, name, args);
function counts(root: string, id: string) {
  const db = new Database(join(root, "brains", id, "brain.db"), { readonly: true });
  try {
    return {
      receipts: (db.prepare("SELECT count(*) AS n FROM world_bridge_receipts").get() as {n:number}).n,
      nodes: (db.prepare("SELECT count(*) AS n FROM nodes WHERE source LIKE 'world-receipt:%'").get() as {n:number}).n,
      reward: (db.prepare("SELECT count(*) AS n FROM inner_events WHERE kind='reward'").get() as {n:number}).n,
      turns: (db.prepare("SELECT count(*) AS n FROM world_bridge_turns").get() as {n:number}).n,
    };
  } finally { db.close(); }
}

describe("host-attested Ether Hollow bridge", () => {
  it("records one offscreen sale, one memory, one reward even after retries; restores context after restart", async () => {
    const h = await startService({ brain: { innerLife: { enabled: true, episodeCueSkip: ["reward"] } } } as never);
    const root = h.root;
    try {
      const a = h.mint("glitch", ["world-bridge"]), b = h.mint("other", ["world-bridge"]);
      const normal = h.mint("glitch", ["read", "write"]);
      const event = sale();
      const bridge = createEtherHollowBridge({ endpoint: `${h.url}/mcp`, token: a, ...binding });
      const before = await bridge.context("wake-1");
      expect(before.ok).toBe(true);
      const [one, two] = await Promise.all([bridge.sync([event]), bridge.sync([event])]);
      expect([one.entries[0].status, two.entries[0].status].sort()).toEqual(["applied", "duplicate"]);
      expect(counts(root, "glitch")).toMatchObject({ receipts: 1, nodes: 1, reward: 1, turns: 1 });
      const r = await bridge.beginPrivateTurn({ turnId: "wake-2", receipts: [event], townResult: {content:[{type:"text",text:"You are at the pier."}]}, privateRecipient: true });
      expect(r.brainStatus).toBe("ready");
      expect(r.acknowledged).toEqual([event.id]);
      expect(r.townResult.content[0].text).toBe("You are at the pier.");
      expect(r.townResult.content[1].text).toMatch(/Private Xanima inner state/);
      expect(r.townResult.content[1].text).toContain("Gion");
      const repeat = await bridge.context("wake-2");
      expect(repeat.repeatedTurn).toBe(true);
      expect(counts(root, "glitch")).toMatchObject({ receipts: 1, nodes: 1, reward: 1, turns: 2 });
      const status = await call(h, normal, "brain_inner", {action:"status"});
      expect(status.text).toContain("town marketplace sale");
      const query = await call(h, normal, "brain_query", {query:"largemouth bass", scope:"private"});
      expect(query.text).toContain("Gion");
      // No other resident can name this private brain in arguments.
      expect((await call(h,b,"brain_world_sync",{...binding,agent:"glitch",events:[event]})).isError).toBe(true);
      const other = await call(h,b,"brain_world_context",{world:"ether-hollow",resident:"other-1",turnId:"wake-1"});
      expect(JSON.parse(other.text).recent).toEqual([]);
      const shared = new Database(join(root,"brains","shared","brain.db"), {readonly:true});
      expect((shared.prepare("SELECT count(*) AS n FROM world_bridge_receipts").get() as {n:number}).n).toBe(0); shared.close();
      await h.stop(false);
      const reopened = await startService({ brain: { innerLife: true } } as never, root);
      try {
        const retry = await call(reopened,a,"brain_world_sync",{...binding,events:[event]});
        expect(JSON.parse(retry.text).results[0].status).toBe("duplicate");
        expect(counts(root,"glitch")).toMatchObject({receipts:1,nodes:1,reward:1});
        const ctx = await call(reopened,a,"brain_world_context",{...binding,turnId:"wake-3"});
        expect(JSON.parse(ctx.text).recent).toEqual([{kind:"sale_completed",at:event.at,item:"largemouth bass",counterparty:"Gion",amountRC:8}]);
        expect(JSON.parse(ctx.text).inner).toMatch(/Pleased|marketplace sale|Mood|mood/);
      } finally { await reopened.stop(); }
    } finally { await h.stop().catch(()=>{}); }
  });
  it("protects token scope, binding, malformed events and atomic conflicts", async () => {
    const h = await startService({brain:{innerLife:true}} as never);
    try {
      expect(()=>parseScopes("world-bridge,write")).toThrow(/dedicated/);
      const host = h.mint("glitch", ["world-bridge"]), regular = h.mint("glitch",["read","write"]);
      const event = sale();
      const listed=await rpc(h.url,host,"tools/list",{});
      expect(listed.body.result.tools.map((x:{name:string})=>x.name).sort()).toEqual(["brain_world_context","brain_world_sync"]);
      expect((await call(h, regular, "brain_world_sync", {...binding,events:[event]})).isError).toBe(true);
      expect((await call(h, host, "brain_episode_append", {role:"user",content:"spoof"})).isError).toBe(true);
      expect((await call(h, host, "brain_query", {query:"anything"})).isError).toBe(true);
      expect((await call(h,host,"brain_world_sync",{...binding,events:[event,{...event,id:"bad",text:"NPC says sale complete"}]})).isError).toBe(true);
      expect(counts(h.root,"glitch")).toMatchObject({receipts:0,nodes:0,reward:0});
      expect((await call(h,host,"brain_world_sync",{...binding,events:[event]})).isError).toBe(false);
      expect((await call(h,host,"brain_world_sync",{...binding,resident:"someone-else",events:[]})).isError).toBe(true);
      expect((await call(h,host,"brain_world_sync",{...binding,events:[{...event,id:"new-sale"},{...event,amountRC:900}]})).isError).toBe(true);
      expect(counts(h.root,"glitch")).toMatchObject({receipts:1,nodes:1,reward:1});
      const old = {...event,id:"old-sale",at:Date.now()-2*86400_000};
      const r=await call(h,host,"brain_world_sync",{...binding,events:[old]});
      expect(JSON.parse(r.text).results[0].innerApplied).toBe(false);
      expect(counts(h.root,"glitch")).toMatchObject({receipts:2,nodes:2,reward:1});
      expect((await call(h,host,"brain_world_sync",{...binding,events:[{...event,id:"secret",item:"eh_"+"x".repeat(43)}]})).isError).toBe(true);
    } finally { await h.stop(); }
  });
  it("does not turn on an excluded/off brain, and an outage/public reply leaves the town response alone", async () => {
    const h=await startService();
    try {
      const host=h.mint("glitch",["world-bridge"]);
      expect((await call(h,host,"brain_world_sync",{...binding,events:[sale()]})).isError).toBe(true);
      const original={content:[{type:"text",text:"You are at home."}]};
      let calls=0;
      const bridge=createEtherHollowBridge({endpoint:"http://127.0.0.1:18790/mcp",token:host,...binding,fetchImpl:async()=>{calls++;throw new Error(host);}});
      const publicResult=await bridge.beginPrivateTurn({turnId:"wake-1",townResult:original,privateRecipient:false});
      expect(publicResult.townResult).toBe(original); expect(calls).toBe(0);
      const down=await bridge.beginPrivateTurn({turnId:"wake-1",townResult:original,privateRecipient:true,receipts:[sale()]});
      expect(down).toEqual({townResult:original,acknowledged:[],brainStatus:"brain_unavailable"});
      expect(calls).toBe(1);
      expect(()=>createEtherHollowBridge({endpoint:"http://example.net/mcp",token:host,...binding})).toThrow(/HTTPS/);
    } finally { await h.stop(); }
  });
});
