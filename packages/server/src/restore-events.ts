// restore-events: bring back events that a newer, similar memory had replaced.
//
// Until the check in xanima-core's embeddings.ts was limited to facts and patterns, an
// episodic memory could be marked superseded by another that only read much like it. Nothing
// was deleted: the row, its text and its embedding are all there, out of recall. This puts
// such rows back. It touches nothing that was superseded for any other reason.
import type { AuditLog } from "./audit.js";
import { openWrite, takeBackup } from "./noise.js";

/** What the similarity check wrote on the older memory. */
const REASON = "reconsolidation: newer near-duplicate";
/** ...and what it did to how easily that one comes to mind. */
const DECAY = 0.85;

export interface RestoreEventsResult { dryRun: boolean; backup: string | null; restored: string[] }

/** `since`: only what was replaced at or after this moment (ms). */
export function restoreEvents(o: { dbPath: string; brain: string; backupsDir: string; since: number; dryRun?: boolean; audit?: AuditLog; by?: string }): RestoreEventsResult {
  const res: RestoreEventsResult = { dryRun: !!o.dryRun, backup: null, restored: [] };
  const db = openWrite(o.dbPath);
  try {
    res.restored = (db.prepare("SELECT id FROM nodes WHERE type = 'episodic' AND status = 'superseded' AND status_reason = ? AND status_changed_at >= ? ORDER BY status_changed_at").all(REASON, o.since) as Array<{ id: string }>).map((r) => r.id);
    if (o.dryRun || !res.restored.length) return res;
    res.backup = takeBackup(o, "restore-events");
    const node = db.prepare("UPDATE nodes SET status = 'active', status_reason = NULL, status_changed_at = ?, updated_at = ?, valid_until = NULL, retrievability = MIN(1, retrievability / ?) WHERE id = ?");
    const edge = db.prepare("UPDATE edges SET valid_until = ? WHERE to_id = ? AND type = 'supersedes' AND valid_until IS NULL");
    db.transaction(() => {
      const now = Date.now();
      for (const id of res.restored) { node.run(now, now, DECAY, id); edge.run(now, id); }
    })();
  } finally {
    db.close();
  }
  for (const id of res.restored) o.audit?.append({ agentId: o.by ?? "admin:cli", tool: "events.restore", brain: o.brain, nodeId: id, outcome: "ok", detail: `backup=${res.backup}` });
  return res;
}
