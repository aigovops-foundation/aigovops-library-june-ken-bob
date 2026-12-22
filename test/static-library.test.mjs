// static-library — guards the aigovops#140 invariants:
//   - pages.yml publishes docs/ as static reading pages (not redirect-stub)
//   - fly.toml proposes auto_stop_machines = true (with min_machines_running = 0)
//   - estate-uptime.json probes the static Pages copy alongside the community URL
//   - all six Library pages + index.html carry the client-side omni_rules=1 consent gate
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

const CORE_PAGES = [
  "index.html",
  "demo.html",
  "design-book.html",
  "blueprint.html",
  "control-plane.html",
  "plan.html",
  "pulse.html",
];

test("pages.yml publishes docs/ directly so reading pages survive server downtime", () => {
  const yml = read(".github/workflows/pages.yml");
  assert.match(yml, /uses:\s*actions\/upload-pages-artifact@[\s\S]*?path:\s*docs\b/);
  assert.doesNotMatch(yml, /path:\s*redirect-stub\b/);
});

test("library-tests.yml runs test-library.mjs against the static Pages site", () => {
  const yml = read(".github/workflows/library-tests.yml");
  assert.match(yml, /node scripts\/test-library\.mjs --base/);
  assert.doesNotMatch(yml, /test-redirect-stub\.mjs/);
});

test("fly.toml proposes scale-to-zero when idle", () => {
  const toml = read("fly.toml");
  assert.match(toml, /^\s*auto_stop_machines\s*=\s*true\b/m);
  assert.match(toml, /^\s*auto_start_machines\s*=\s*true\b/m);
  assert.match(toml, /^\s*min_machines_running\s*=\s*0\b/m);
});

test("estate-uptime.json probes both the community URL and the static Pages site", () => {
  const cfg = JSON.parse(read("estate-uptime.json"));
  const urls = cfg.probes.map((p) => p.url);
  assert.ok(urls.includes("https://community.aigovops-foundation.com/library/"));
  assert.ok(urls.includes("https://aigovops-foundation.github.io/aigovops-library-june-ken-bob/"));
});

test("all six Library pages and index.html load the client-side consent gate", () => {
  for (const page of CORE_PAGES) {
    const html = read(`docs/${page}`);
    assert.match(html, /<script\s+src="library-rules-gate\.js"\s+defer><\/script>/, `${page} loads library-rules-gate.js`);
  }
  const pulseGen = read("core/scripts/pulse.mjs");
  assert.match(pulseGen, /<script\s+src="library-rules-gate\.js"\s+defer><\/script>/, "pulse.mjs preserves the gate on regeneration");
});

test("docs/library-rules-gate.js keeps the omni_rules=1 consent cookie without any server call", () => {
  const js = read("docs/library-rules-gate.js");
  assert.match(js, /omni_rules=1/);
  assert.match(js, /I agree — enter the Library/);
  assert.doesNotMatch(js, /\bfetch\s*\(|XMLHttpRequest/, "must not require any server request");
});
