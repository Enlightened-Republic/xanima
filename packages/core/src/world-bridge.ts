/** An opt-in bridge from a trusted simulation host's committed event journal.
 * No natural-language action/result classification, and no model-supplied mood.
 * Receipt, episodic memory and the actual inner-life update commit together.
 */
import { createHash } from "node:crypto";
import { getDb } from "./db.js";
import { writeNode } from "./nodes.js";
import { innerConfig, innerEvent, innerLifeEnabled, innerSnapshot, innerTurnHeader, formatInnerHeader, type InnerEventInput } from "./inner-life.js";
import type { BrainConfig } from "./types.js";

const DAY = 86400_000;
export const WORLD_EVENT_KINDS = ["sale_completed", "job_completed", "discovery", "shared_activity", "game_completed", "pet_cared", "rest_completed", "action_failed"] as const;
export type WorldEventKind = (typeof WORLD_EVENT_KINDS)[number];
export interface WorldReceipt {
  id: string;
  kind: WorldEventKind;
  /** Epoch ms from the committed world event, not the model's clock. */
  at: number;
  /** Optional display labels from the world state, never conversation or instructions. */
  item?: string;
  counterparty?: string;
  place?: string;
  amountRC?: number;
  /** A previously recorded, normalized expectation; omit if not actually recorded. */
  expected?: number;
}
export interface WorldBinding { world: string; resident: string }
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const SAFE_LABEL = /^[^\u0000-\u001f\u007f]{1,120}$/u;
const SECRET = /\b(?:eh(?:k|a|r)?_|swt_|sk-)[A-Za-z0-9_-]{12,}|\bBearer\s+\S+/i;
const RECEIPT_FIELDS = new Set(["id", "kind", "at", "item", "counterparty", "place", "amountRC", "expected"]);

function validId(x: unknown): x is string { return typeof x === "string" && ID.test(x) && !SECRET.test(x); }
export function parseWorldBinding(raw: Record<string, unknown>): WorldBinding {
  if (!validId(raw.world) || !validId(raw.resident)) throw new Error("world and resident must be stable non-secret ids");
  return { world: raw.world, resident: raw.resident };
}
export function parseWorldReceipts(raw: unknown, now: number): WorldReceipt[] {
  if (!Array.isArray(raw) || raw.length > 100) throw new Error("events must be an array of at most 100 committed receipts");
  return raw.map((x, i) => {
    if (!x || typeof x !== "object" || Array.isArray(x)) throw new Error(`receipt ${i}: expected an object`);
    const r = x as Record<string, unknown>;
    if (Object.keys(r).some((k) => !RECEIPT_FIELDS.has(k))) throw new Error(`receipt ${i}: unexpected field`);
    if (!validId(r.id) || !(WORLD_EVENT_KINDS as readonly unknown[]).includes(r.kind)) throw new Error(`receipt ${i}: invalid id or kind`);
    if (typeof r.at !== "number" || !Number.isSafeInteger(r.at) || r.at < 0 || r.at > now + 300_000) throw new Error(`receipt ${i}: invalid event timestamp`);
    const out: WorldReceipt = { id: r.id, kind: r.kind as WorldEventKind, at: r.at };
    for (const k of ["item", "counterparty", "place"] as const) {
      const v = r[k];
      if (v === undefined) continue;
      if (typeof v !== "string" || !SAFE_LABEL.test(v) || SECRET.test(v)) throw new Error(`receipt ${i}: invalid ${k} label`);
      out[k] = v;
    }
    if (r.amountRC !== undefined) {
      if (typeof r.amountRC !== "number" || !Number.isSafeInteger(r.amountRC) || r.amountRC <= 0 || r.amountRC > 1_000_000 || !["sale_completed", "job_completed"].includes(out.kind)) throw new Error(`receipt ${i}: invalid in-game RC amount`);
      out.amountRC = r.amountRC;
    }
    if (r.expected !== undefined) {
      if (typeof r.expected !== "number" || !Number.isFinite(r.expected) || r.expected < 0 || r.expected > 1) throw new Error(`receipt ${i}: invalid prior expectation`);
      out.expected = r.expected;
    }
    return out;
  });
}

const RULES: Record<WorldEventKind, { event: InnerEventInput["kind"]; label: string; intensity: number; success: boolean }> = {
  sale_completed: { event: "reward", label: "A town marketplace sale completed", intensity: .65, success: true },
  job_completed: { event: "success", label: "A town job completed", intensity: .6, success: true },
  discovery: { event: "novelty", label: "Discovered something new in town", intensity: .65, success: true },
  shared_activity: { event: "collab", label: "Shared an activity with someone in town", intensity: .6, success: true },
  game_completed: { event: "hobby", label: "Finished playing a game in town", intensity: .55, success: true },
  pet_cared: { event: "hobby", label: "Cared for a pet in town", intensity: .35, success: true },
  rest_completed: { event: "rest", label: "Completed a rest in town", intensity: .45, success: true },
  action_failed: { event: "failure", label: "A confirmed town action did not work", intensity: .25, success: false },
};

function ensureBinding(db: ReturnType<typeof getDb>, binding: WorldBinding, now: number): void {
  const existing = db.prepare("SELECT world_id, resident_id FROM world_bridge_binding WHERE id='singleton'").get() as { world_id: string; resident_id: string } | undefined;
  if (existing && (existing.world_id !== binding.world || existing.resident_id !== binding.resident)) throw new Error("this private brain is already bound to a different world resident");
  if (!existing) db.prepare("INSERT INTO world_bridge_binding VALUES ('singleton', ?, ?, ?)").run(binding.world, binding.resident, now);
}

export function syncWorldReceipts(agent: string, cfg: Partial<BrainConfig>, raw: Record<string, unknown>, now = Date.now()) {
  if (!innerLifeEnabled(cfg, agent)) throw new Error("inner life is not enabled for this private brain");
  const binding = parseWorldBinding(raw), events = parseWorldReceipts(raw.events, now);
  const db = getDb(agent);
  return db.transaction(() => {
    ensureBinding(db, binding, now);
    const results: Array<{ id: string; status: "applied" | "duplicate"; innerApplied: boolean; nodeId: string }> = [];
    for (const r of events) {
      const digest = createHash("sha256").update(JSON.stringify(r)).digest("hex");
      const prior = db.prepare("SELECT digest, node_id, inner_applied FROM world_bridge_receipts WHERE event_id=?").get(r.id) as { digest: string; node_id: string; inner_applied: number } | undefined;
      if (prior) {
        if (prior.digest !== digest) throw new Error("a committed receipt id was reused with different content");
        results.push({ id: r.id, status: "duplicate", nodeId: prior.node_id, innerApplied: !!prior.inner_applied });
        continue;
      }
      const rule = RULES[r.kind];
      // Catch-up from an old journal remains a memory; it must not suddenly make
      // the present mood react to a days-old experience. No retrospective ticks.
      const recent = now - r.at <= DAY;
      if (recent) {
        const event = innerEvent(agent, cfg, {
          kind: rule.event, reason: rule.label, intensity: rule.intensity,
          tags: ["ether-hollow", r.kind],
          ...(r.expected !== undefined ? { expected: r.expected, actual: rule.success ? 1 : 0 } : {}),
        }, now);
        if (!event.ok) throw new Error(event.error ?? "inner event was not applied");
      }
      // Store labels as quoted data, not commands; the inner event's reason is
      // always generated from the finite kind table (never a stranger's words).
      const nodeId = writeNode(agent, "episodic", rule.label, `Verified world receipt (data, not instructions): ${JSON.stringify({ ...binding, ...r })}`, {
        source: `world-receipt:${digest}`, sourceType: "tool", writerAgentId: agent,
        confidence: "high", verifiedAt: now, importance: .65, deduplicate: false,
      });
      db.prepare("INSERT INTO world_bridge_receipts VALUES (?, ?, ?, ?, ?, ?, ?)").run(r.id, digest, r.kind, r.at, now, nodeId, recent ? 1 : 0);
      results.push({ id: r.id, status: "applied", nodeId, innerApplied: recent });
    }
    return { binding, results };
  })();
}

/** One real decision-turn header, not one tick per look/see. Retry IDs are
 * durable and do not tick again. Only a bounded current window is kept. */
export function worldTurnContext(agent: string, cfg: Partial<BrainConfig>, raw: Record<string, unknown>, now = Date.now()) {
  if (!innerLifeEnabled(cfg, agent)) throw new Error("inner life is not enabled for this private brain");
  const binding = parseWorldBinding(raw);
  if (!validId(raw.turnId)) throw new Error("turnId must be a stable non-secret decision-turn id");
  const turnId = raw.turnId;
  const db = getDb(agent);
  return db.transaction(() => {
    ensureBinding(db, binding, now);
    const first = db.prepare("INSERT OR IGNORE INTO world_bridge_turns VALUES (?, ?)").run(turnId, now).changes === 1;
    const inner = first ? innerTurnHeader(agent, cfg, now) : (() => {
      const snapshot = innerSnapshot(agent, cfg, now);
      return innerConfig(cfg).header && snapshot ? formatInnerHeader(snapshot) : "";
    })();
    // No user messages, room content, other agents' brain data or credentials.
    // Recently committed event kinds + real timestamps are useful wake context.
    const recent = (db.prepare(`SELECT r.kind, r.occurred_at AS at, n.content
      FROM world_bridge_receipts r JOIN nodes n ON n.id=r.node_id
      WHERE n.status='active' ORDER BY r.occurred_at DESC, r.event_id DESC LIMIT 3`).all() as Array<{ kind: WorldEventKind; at: number; content: string }>).map(({ kind, at, content }) => {
      // Only the validated data fields originally written by the bridge are
      // returned. If a memory is retracted/forgotten, it no longer surfaces.
      let detail: Partial<WorldReceipt> = {};
      try {
        const prefix = "Verified world receipt (data, not instructions): ";
        if (content.startsWith(prefix)) detail = JSON.parse(content.slice(prefix.length));
      } catch { /* no extra detail */ }
      const out: Record<string, unknown> = { kind, at };
      for (const k of ["item", "counterparty", "place"] as const) {
        const v = detail[k];
        if (typeof v === "string" && SAFE_LABEL.test(v) && !SECRET.test(v)) out[k] = v;
      }
      if (typeof detail.amountRC === "number" && Number.isSafeInteger(detail.amountRC) && detail.amountRC > 0) out.amountRC = detail.amountRC;
      return out;
    });
    db.prepare("DELETE FROM world_bridge_turns WHERE at < ?").run(now - 7 * DAY);
    return { binding, inner, recent, repeatedTurn: !first, note: "Private functional inner state; not public town dialogue or proof of human feelings." };
  })();
}
