// Tries a new Xanima on COPIES of real brains. It never opens the folder it is given: each step works on its own copy of that copy.
//
//   node copy-check.mjs --brains <folder with <agent>/brain.db> --work <empty folder> --modules <the node_modules that has better-sqlite3> [--only agent,agent] [--min-free-gb 6]
//
// It needs no model and no network. It prints counts and times, never what a brain says.
// Exit 0: everything passed. 1: something didn't. 2: stopped, because memory got short.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { constants, freemem, setPriority } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url)), flag = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const from = resolve(flag("--brains") ?? "."), work = resolve(flag("--work") ?? "."), only = flag("--only")?.split(","), least = Number(flag("--min-free-gb") ?? 6) * 2 ** 30;
if (!flag("--brains") || !flag("--work") || (existsSync(work) && readdirSync(work).length)) { console.error("give --brains <folder> and --work <a new, empty folder>"); process.exit(1); }
if (`${work}${sep}`.toLowerCase().startsWith(`${from}${sep}`.toLowerCase())) { console.error("--work can't be inside --brains"); process.exit(1); }
try { setPriority(constants.priority.PRIORITY_LOW); } catch { /* it runs anyway */ }
const modules = resolve(flag("--modules") ?? "");
if (!existsSync(join(modules, "better-sqlite3"))) { console.error("--modules has to be a node_modules folder with better-sqlite3 in it"); process.exit(1); }
mkdirSync(work, { recursive: true }); symlinkSync(modules, join(work, "node_modules"), "junction");
for (const w of ["old", "new"]) copyFileSync(join(HERE, `worker-${w}.mjs`), join(work, `worker-${w}.mjs`));
const agents = readdirSync(from).filter((a) => existsSync(join(from, a, "brain.db")) && (!only || only.includes(a)));
const run = (who, step, root, agent, notes = "") => {
  const r = spawnSync(process.execPath, [join(work, `worker-${who}.mjs`), step, agent, notes], { encoding: "utf8", windowsHide: true, timeout: 20 * 60_000, env: { ...process.env, XANIMA_DATA_DIR: root, SHARPWAVE_DATA_DIR: root, HOME: work, USERPROFILE: work, OLLAMA_BASE_URL: "http://127.0.0.1:9", OPENROUTER_API_KEY: "", OPENAI_API_KEY: "" } });
  const line = /^RESULT (.*)$/m.exec(r.stdout ?? "")?.[1];
  // The error's first line can hold words from a brain, so only its kind is kept.
  return line ? JSON.parse(line) : { failed: r.error?.code ?? /\b(\w*Error)\b/.exec(r.stderr ?? "")?.[1] ?? `exit ${r.status}` };
};
const report = {}; let bad = 0;
for (const agent of agents) {
  if (freemem() < least) { console.log(`STOPPED: less than ${least / 2 ** 30} GB of memory is free`); writeFileSync(join(work, "report.json"), JSON.stringify(report, null, 1)); process.exit(2); }
  const fresh = (name) => { const d = join(work, name); mkdirSync(join(d, agent), { recursive: true }); for (const f of ["brain.db", "brain.db-wal"]) if (existsSync(join(from, agent, f))) copyFileSync(join(from, agent, f), join(d, agent, f)); return d; };
  const ok = [], say = (name, good, detail) => { ok.push({ name, good, detail }); if (!good) bad++; console.log(`${good ? "PASS" : "FAIL"}  ${agent}: ${name}${detail ? ` (${detail})` : ""}`); };
  const start = Date.now(), size = statSync(join(from, agent, "brain.db")).size;
  const a = fresh("a"), before = run("old", "facts", a, agent), oldS = run("old", "search", a, agent, join(a, "s.json"));
  const b = fresh("b"), after = run("new", "facts", b, agent);
  if (before.failed || after.failed) { say("opens", false, `now: ${before.failed ?? "ok"}, new: ${after.failed ?? "ok"}`); continue; }
  // Tables that only the new one has are fine. One that is there now must keep every row.
  const lost = Object.entries(before.tables).filter(([t, n]) => t !== "schema_version" && after.tables[t] !== n).map(([t, n]) => `${t} ${n} to ${after.tables[t] ?? "gone"}`);
  say("opens", true, `${(size / 1e6).toFixed(0)} MB, schema ${before.schema} to ${after.schema}, first time ${after.openMs} ms, now ${before.openMs} ms`);
  say("nothing inside is damaged", before.check && after.check);
  say("every count is the same", !lost.length, lost.join("; ") || `${before.tables.nodes} memories, ${before.tables.episodes} talks, ${before.tables.edges} links`);
  say("every memory says the same", before.known === after.known);
  const second = run("new", "facts", b, agent);
  say("a second start changes nothing", JSON.stringify({ ...second, openMs: 0 }) === JSON.stringify({ ...after, openMs: 0 }), `${second.openMs} ms`);
  const newS = run("new", "search", b, agent, join(b, "s.json"));
  if (oldS.failed || newS.failed) say("searches", false, `now: ${oldS.failed ?? "ok"}, new: ${newS.failed ?? "ok"}`);
  else {
    const x = JSON.parse(readFileSync(join(a, "s.json"), "utf8")), y = JSON.parse(readFileSync(join(b, "s.json"), "utf8")), ids = Object.keys(x), short = (id) => id.slice(0, 8);
    for (const [k, name] of [["words", "by its words"], ["near", "by its meaning"], ["asked", "as an agent asks"]]) {
      const has = (r, id) => (k === "asked" ? r[id]?.[k]?.includes(short(id)) : r[id]?.[k]?.includes(id)), tried = ids.filter((id) => x[id][k]), was = tried.filter((id) => has(x, id)), is = tried.filter((id) => has(y, id)), gone = was.filter((id) => !has(y, id));
      if (!was.length && !is.length && before.tables.nodes) console.log(`NOT TRIED  ${agent}: finds it ${name}: neither version has anything to go by here`);
      else say(`finds it ${name}`, !gone.length, `${was.length} of ${tried.length} now, ${is.length} new, ${gone.length} no longer found`);
    }
    say("searching is not slower", newS.middleMs <= Math.max(50, oldS.middleMs * 1.5), `middle ${oldS.middleMs} to ${newS.middleMs} ms, slowest ${oldS.slowestMs} to ${newS.slowestMs} ms`);
  }
  const c = fresh("c"); run("new", "facts", c, agent);
  const back = run("old", "facts", c, agent), backS = run("old", "search", c, agent, join(c, "s.json"));
  say("the one that is live now opens it again", !back.failed && !backS.failed && back.known === before.known && Object.entries(before.tables).every(([t, n]) => t === "schema_version" || back.tables[t] === n), back.failed ?? backS.failed ?? "same counts, same memories");
  const live = run("new", "live", c, agent), lived = run("new", "facts", c, agent), old2 = run("old", "facts", c, agent);
  say("three pretend days with everything on", !live.failed && !live.errors && lived.check === true && lived.tables?.nodes >= before.tables.nodes && lived.tables?.episodes >= before.tables.episodes, live.failed ?? `${Object.entries(live.wakes).map(([k, n]) => `${n} ${k}`).join(", ") || "no wakes"}, slowest step ${live.slowestMs} ms, ${live.errors} errors`);
  say("and after those days the one that is live now still opens it", !old2.failed && old2.check === true, old2.failed);
  report[agent] = { seconds: Math.round((Date.now() - start) / 1000), bytes: size, checks: ok };
  for (const d of [a, b, c]) rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
writeFileSync(join(work, "report.json"), JSON.stringify(report, null, 1));
console.log(agents.length ? `\n${agents.length} brains, ${bad ? `${bad} checks failed` : "everything passed"}. ${Object.values(report).reduce((n, r) => n + r.seconds, 0)} seconds.` : "no brains in that folder");
process.exit(bad || !agents.length ? 1 : 0);
