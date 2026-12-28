// The helper model that turns a query into a vector can take many seconds to load. The once-per-turn lookup
// must not wait for it: the host gives up after a few seconds, and the turn then has no memories at all.
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startService, tool } from "./helpers.js";

describe("a cold embedding model", () => {
  let ollama: Server;
  let delayMs = 0;
  const asked: Array<{ prompt: string; keep_alive?: string }> = [];
  let finished = 0;
  const prior = process.env["OLLAMA_BASE_URL"];

  beforeAll(async () => {
    ollama = createServer((req, res) => {
      let body = "";
      req.on("data", (d) => { body += d; });
      req.on("end", () => {
        asked.push(JSON.parse(body));
        setTimeout(() => {
          if (res.destroyed) return;
          finished++;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ embedding: new Array(1024).fill(0.01) }));
        }, delayMs);
      });
    });
    await new Promise<void>((r) => ollama.listen(0, "127.0.0.1", r));
    process.env["OLLAMA_BASE_URL"] = `http://127.0.0.1:${(ollama.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    if (prior === undefined) delete process.env["OLLAMA_BASE_URL"]; else process.env["OLLAMA_BASE_URL"] = prior;
    ollama.closeAllConnections();
    await new Promise((r) => ollama.close(r));
  });

  it("the turn's lookup goes on by words, finds the memory, and still lets the model load", async () => {
    const h = await startService();
    try {
      const tok = h.mint("alice");
      await tool(h.url, tok, "brain_write", { type: "semantic", label: "sourdough starter", content: "a sourdough starter needs feeding every twelve hours" });
      delayMs = 2500;
      asked.length = 0; finished = 0;
      const t0 = Date.now();
      const r = await tool(h.url, tok, "brain_query", { query: "sourdough starter", format: "json", inject: true });
      expect(Date.now() - t0).toBeLessThan(1500);
      expect((JSON.parse(r.text) as { results: Array<{ label: string }> }).results.map((x) => x.label)).toContain("sourdough starter");
      expect(asked.some((a) => a.prompt === "sourdough starter" && a.keep_alive === "30m")).toBe(true);
      expect(finished).toBe(0);
      // Its timings are in the audit log, never the text.
      const slow = readFileSync(h.svc.audit.file, "utf8").split("\n").filter((l) => l.includes('"slow '));
      expect(slow).toHaveLength(1);
      expect(slow[0]).toMatch(/slow \d+ms: embedding \d+ms \(none\), search \d+ms, query 17 chars/);
      expect(slow[0]).not.toContain("sourdough");
      await expect.poll(() => finished, { timeout: 4000 }).toBeGreaterThan(0); // not cancelled: the next lookup finds it loaded
    } finally { await h.stop(); }
  });
});
