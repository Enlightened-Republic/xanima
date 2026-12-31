// How often each agent wakes is read again from the config file while the service runs. Nothing else is.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { selfWakeConfig } from "xanima-core";
import { loadConfigFile, resolveConfig } from "../src/config.js";
import { BrainService } from "../src/service.js";

it("a new pace counts at once, and a file that can't be read changes nothing", async () => {
  const root = mkdtempSync(join(tmpdir(), "pace-")), file = join(root, "config.json"), log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
  const write = (o: object) => writeFileSync(file, JSON.stringify({ root, embedDrainIntervalMs: 0, sleep: { enabled: false }, backup: { enabled: false }, brain: { innerLife: { selfWake: o } } }));
  write({ enabled: true, dailyMax: 5 });
  const cfg = resolveConfig(loadConfigFile(file)); cfg.port = 0;
  const svc = new BrainService(cfg, { log: log as never, configFile: file, configEveryMs: 20 }), rest = () => new Promise((ok) => setTimeout(ok, 120));
  await svc.start();
  try {
    write({ enabled: false, dailyMax: 5, unlimited: ["moss"], perAgent: { moss: { idleMinutes: 20 } } }); await rest();
    expect(selfWakeConfig(svc.brainConfig, "moss")).toMatchObject({ enabled: true, unlimited: ["moss"], idleMinutes: 20, dailyMax: 5 }); expect(selfWakeConfig(svc.brainConfig, "fern").idleMinutes).toBe(90);
    writeFileSync(file, "{ half"); await rest(); expect(log.warn).toHaveBeenCalled(); expect(selfWakeConfig(svc.brainConfig, "moss").idleMinutes).toBe(20);
    write({ enabled: true }); await rest(); expect(selfWakeConfig(svc.brainConfig, "moss")).toMatchObject({ unlimited: [], idleMinutes: 90, dailyMax: 12 });
  } finally { await svc.stop(); rmSync(root, { recursive: true, force: true }); }
});
