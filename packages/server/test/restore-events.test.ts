// restore-events through the REAL CLI: brings back events that a newer, similar memory had
// replaced, and nothing else.
import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { nodeIdFrom, startService, tempRoot, tool } from "./helpers.js";

const run = promisify(execFile);
const SERVER_CLI = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const CHANGED = Date.UTC(2026, 11, 28, 0, 43), HOUR = 3600_000;
const REPLACED = "reconsolidation: newer near-duplicate";

describe.skipIf(!existsSync(SERVER_CLI))("restore-events (real CLI)", () => {
  it("brings back events replaced since a moment, leaves everything else, and can run twice", async () => {
    const root = tempRoot("xa-events-"), h = await startService({}, root), tok = h.mint("ev");
    const write = async (type: string, label: string) => nodeIdFrom((await tool(h.url, tok, "brain_write", { type, label, content: `${label}, as it went that day`, importance: 0.7 })).text);
    const newer = await write("episodic", "Lantern walk with nine people");
    const mine = await write("episodic", "Took the ferry across the bay");
    const earlier = await write("episodic", "Baked bread with the neighbours");
    const fact = await write("semantic", "The workshop door code changed");
    const byHand = await write("episodic", "Painted the greenhouse shutters");
    const dbPath = h.svc.brains.dbPath("ev"), port = h.svc.url().split(":").pop()!;
    const cli = (...args: string[]) => run(process.execPath, [SERVER_CLI, "restore-events", "--agent", "ev", "--json", ...args, "--root", root, "--tailnet-ip", "none", "--port", port]);
    const since = new Date(CHANGED).toISOString();
    await expect(cli("--since", since)).rejects.toThrow(/stop it first/);
    await h.svc.stop();

    const replace = (id: string, at: number, reason: string) => {
      const db = new Database(dbPath);
      db.prepare("UPDATE nodes SET status = 'superseded', status_reason = ?, status_changed_at = ?, valid_until = ?, retrievability = 0.68 WHERE id = ?").run(reason, at, at, id);
      db.prepare("INSERT INTO edges (id, from_id, to_id, type, weight, valid_from, learned_at, created_at) VALUES (?, ?, ?, 'supersedes', 0.9, ?, ?, ?)").run(`e-${id}`, newer, id, at, at, at);
      db.close();
    };
    replace(mine, CHANGED + HOUR, REPLACED);
    replace(earlier, CHANGED - HOUR, REPLACED);
    replace(fact, CHANGED + HOUR, REPLACED);
    replace(byHand, CHANGED + HOUR, "corrected by its owner");
    const all = () => {
      const db = new Database(dbPath, { readonly: true });
      const rows = Object.fromEntries((db.prepare("SELECT n.id, n.status, n.status_reason, n.valid_until, n.retrievability, e.valid_until IS NULL AS replaced FROM nodes n JOIN edges e ON e.to_id = n.id AND e.type = 'supersedes'").all() as Array<Record<string, unknown>>).map((r) => [r["id"], r]));
      db.close();
      return rows;
    };
    const before = all();

    await expect(cli()).rejects.toThrow(/--since/);
    await expect(cli("--since", "yesterday-ish")).rejects.toThrow(/--since/);
    expect(JSON.parse((await cli("--since", since, "--dry-run")).stdout)).toMatchObject({ dryRun: true, restored: [mine], backup: null });
    expect(all()).toEqual(before);

    const r = JSON.parse((await cli("--since", since)).stdout);
    expect(r).toMatchObject({ dryRun: false, restored: [mine] });
    expect(existsSync(r.backup)).toBe(true);
    const after = all();
    expect(after[mine]).toMatchObject({ status: "active", status_reason: null, valid_until: null, replaced: 0 });
    expect(after[mine]!["retrievability"]).toBeCloseTo(0.8);
    for (const id of [earlier, fact, byHand]) expect(after[id]).toEqual(before[id]);
    expect(readFileSync(join(root, "audit", "audit.jsonl"), "utf8")).toContain("events.restore");
    expect(JSON.parse((await cli("--since", since)).stdout)).toMatchObject({ restored: [], backup: null });

    const h2 = await startService({}, root);
    expect((await tool(h2.url, tok, "brain_query", { query: "ferry bay", scope: "private", format: "json" })).text).toContain(mine);
    await h2.stop();
  }, 60_000);
});
