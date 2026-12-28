// One step on one copied brain, for copy-check.mjs. Bundled twice: with the version that is live now, and with the new one.
import * as core from "xanima-core";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const [step, agent, notes] = process.argv.slice(2), config = { ...core.DEFAULT_CONFIG }, t0 = performance.now(), db = core.getDb(agent), openMs = Math.round(performance.now() - t0);
const all = (sql, ...a) => db.prepare(sql).all(...a), hash = (s) => createHash("sha256").update(String(s)).digest("hex").slice(0, 16);
const say = (o) => { core.closeDb(agent); process.stdout.write(`\nRESULT ${JSON.stringify({ openMs, ...o })}\n`); process.exit(0); };
const tables = () => Object.fromEntries(all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%fts%' AND name NOT LIKE '%vec%' ORDER BY name").map(({ name }) => [name, db.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get().n]));
const facts = () => ({ schema: db.prepare("SELECT MAX(version) AS v FROM schema_version").get().v, tables: tables(), check: db.pragma("quick_check", { simple: true }) === "ok", known: hash(all("SELECT id, label, content FROM nodes ORDER BY id").map((r) => `${r.id}|${r.label}|${r.content}`).join("\n")) });

if (step === "facts") say(facts());
if (step === "search") {
  // 60 memories spread evenly over the brain. Each is looked for by its name, and by its own meaning when it has a stored vector.
  const rows = all("SELECT id, label, embedding FROM nodes WHERE valid_until IS NULL ORDER BY id"), gap = Math.max(1, Math.floor(rows.length / 60)), picked = rows.filter((_, i) => i % gap === 0).slice(0, 60), out = {};
  const times = [];
  for (const r of picked) {
    const t = performance.now(), words = core.ftsSearchNodes(agent, r.label, 10).map((n) => n.id), b = r.embedding, near = b && b.length % 4 === 0 ? core.vectorSearchNodes(agent, new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), 10).map((n) => n.id) : null;
    const asked = await core.dispatchBrainTool("brain_query", agent, { query: r.label.slice(0, 200), limit: 10 }, config);
    times.push(performance.now() - t);
    out[r.id] = { words, near, asked: [...asked.text.matchAll(/^\[([^\]]{1,8})\] \(/gm)].map((m) => m[1]) };
  }
  writeFileSync(notes, JSON.stringify(out)); times.sort((a, b) => a - b);
  say({ asked: picked.length, slowestMs: Math.round(times.at(-1) ?? 0), middleMs: Math.round(times[times.length >> 1] ?? 0) });
}
if (step === "live") {
  // Three days for this one, a pulse every five minutes, with everything on and a pretend answer each time. No model.
  const cfg = { ...config, innerLife: { selfWake: { enabled: true, world: { url: "http://127.0.0.1:9" } }, everyday: true } }, from = Date.now(), wakes = {}; let slow = 0, errors = 0, n = 0;
  const timed = (f) => { const t = performance.now(); try { return f(); } catch { errors++; return null; } finally { slow = Math.max(slow, performance.now() - t); } };
  for (let i = 0; i < 3 * 288; i++) {
    const now = from + i * 300_000, world = { place: i % 3 ? "the bench" : "the pond", ...(i % 40 === 7 ? { heard: [{ id: `h${i}`, says: "Hello! How is your day?", from: "Pretend Friend", fromId: "pretend-1" }] } : {}) };
    const c = timed(() => core.claimWake(agent, cfg, now, { world }));
    if (!c?.wake) continue;
    wakes[c.wake.kind] = (wakes[c.wake.kind] ?? 0) + 1;
    timed(() => core.buildEveryday(agent, cfg, { main: true }, now));
    timed(() => core.practiseAct(agent, cfg, { id: `a${i}`, what: n++ % 2 ? "sit on the bench" : "paint a picture", ok: true }, now));
    timed(() => core.finishWake(agent, cfg, c.wake.id, { ok: true, text: "A small thing, then." }, now));
  }
  timed(() => core.innerSleep(agent, cfg, from + 3 * 86_400_000));
  say({ wakes, slowestMs: Math.round(slow), errors });
}
