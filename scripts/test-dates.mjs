// Runs the unit and component tests at moments that tend to break date code.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const jest = createRequire(import.meta.url).resolve("jest/bin/jest");
const moments = [
  { name: "New Year, UTC+14", TZ: "Pacific/Kiritimati", TEST_NOW: "2026-12-31T23:59:30Z" },
  { name: "leap day, UTC-11", TZ: "Pacific/Pago_Pago", TEST_NOW: "2028-02-29T12:00:00Z" },
  { name: "clocks going forward, Toronto", TZ: "America/Toronto", TEST_NOW: "2027-03-14T06:59:00Z" },
];

function run({ name, ...env }) {
  // Jest caches the config, so each moment needs its own cache.
  const cache = mkdtempSync(join(tmpdir(), "blitzer-dates-"));
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      [
        jest,
        "--silent",
        "--maxWorkers=2",
        `--cacheDirectory=${cache}`,
        ...process.argv.slice(2),
      ],
      { env: { ...process.env, ...env } },
    );
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("close", (code) => {
      rmSync(cache, { recursive: true, force: true });
      console.log(`${code === 0 ? "✓" : "✗"} ${name} (TZ=${env.TZ} TEST_NOW=${env.TEST_NOW})`);
      if (code !== 0) console.log(output);
      resolve(code === 0);
    });
  });
}

const passed = await Promise.all(moments.map(run));
process.exitCode = passed.every(Boolean) ? 0 : 1;
