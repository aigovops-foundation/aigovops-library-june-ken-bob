// Healthchecks dead-man's-switch ping for estate-uptime.yml and estate-interaction-crawl.yml:
//   - no ping when zero pages/services or zero buttons/controls were checked
//   - no ping when the ping URL secret is unset, and the run still passes (exit 0)
//   - never logs the ping URL
//   - both workflows invoke the helper only on default-branch success()

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { countCrawlWork, countUptimeWork, sendHeartbeat } from "../scripts/healthcheck-ping.mjs";

const SCRIPT = fileURLToPath(new URL("../scripts/healthcheck-ping.mjs", import.meta.url));
const wf = (name) => readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), "utf8");

test("uptime: zero services or zero attempts sends no ping", async () => {
  let called = 0;
  const fetchImpl = async () => { called += 1; return { status: 200 }; };

  for (const report of [
    null,
    {},
    { results: [] },
    { results: [{ name: "site", status: "UP", attempts: [] }] },
  ]) {
    const work = countUptimeWork(report);
    assert.equal(work.ok, false);
    const res = await sendHeartbeat({ url: "https://hc-ping.test/secret-uuid", work, fetchImpl });
    assert.equal(res.sent, false);
    assert.equal(res.skipped, true);
  }
  assert.equal(called, 0);
});

test("uptime: >= 1 probed service sends one GET ping", async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => { calls.push({ url, opts }); return { status: 200 }; };
  const work = countUptimeWork({
    results: [{ name: "Foundation", status: "UP", attempts: [{ status: 200, ms: 90 }] }],
  });
  assert.equal(work.ok, true);
  assert.equal(work.checked, 1);

  const res = await sendHeartbeat({ url: "https://hc-ping.test/secret-uuid", work, fetchImpl });
  assert.equal(res.sent, true);
  assert.equal(res.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://hc-ping.test/secret-uuid");
  assert.equal(calls[0].opts.method, "GET");
});

test("crawl: zero pages checked sends no ping", async () => {
  let called = 0;
  const fetchImpl = async () => { called += 1; return { status: 200 }; };

  for (const report of [
    null,
    { sites: [] },
    { sites: [{ name: "Gated", gated: true, summary: null }] },
    { sites: [{ name: "Empty", summary: { pages: 0, ok: 5, dead: 0, broken: 0, external: 0, delegated: 0 } }] },
  ]) {
    const work = countCrawlWork(report);
    assert.equal(work.ok, false);
    assert.match(work.reason, /zero pages/i);
    const res = await sendHeartbeat({ url: "https://hc-ping.test/secret-uuid", work, fetchImpl });
    assert.equal(res.sent, false);
    assert.equal(res.skipped, true);
  }
  assert.equal(called, 0);
});

test("crawl: pages checked but zero buttons/controls checked sends no ping", async () => {
  let called = 0;
  const fetchImpl = async () => { called += 1; return { status: 200 }; };
  const work = countCrawlWork({
    sites: [{ name: "Blank", summary: { pages: 3, ok: 0, dead: 0, broken: 0, external: 0, delegated: 0 } }],
  });
  assert.equal(work.ok, false);
  assert.match(work.reason, /zero buttons\/controls/i);
  const res = await sendHeartbeat({ url: "https://hc-ping.test/secret-uuid", work, fetchImpl });
  assert.equal(res.sent, false);
  assert.equal(res.skipped, true);
  assert.equal(called, 0);
});

test("crawl: stale report from an earlier run sends no ping", async () => {
  let called = 0;
  const fetchImpl = async () => { called += 1; return { status: 200 }; };
  const staleReport = {
    generatedAt: "2026-12-21T13:10:00Z",
    sites: [{ name: "Foundation", summary: { pages: 4, ok: 12, dead: 0, broken: 0, external: 0, delegated: 0 } }],
  };
  const work = countCrawlWork(staleReport, { notBefore: "2026-12-22T13:00:00Z" });
  assert.equal(work.ok, false);
  assert.match(work.reason, /stale/i);
  const res = await sendHeartbeat({ url: "https://hc-ping.test/secret-uuid", work, fetchImpl });
  assert.equal(res.sent, false);
  assert.equal(res.skipped, true);

  const missingTs = countCrawlWork({ ...staleReport, generatedAt: undefined }, { notBefore: "2026-12-22T13:00:00Z" });
  assert.equal(missingTs.ok, false);

  const badCutoff = countCrawlWork(staleReport, { notBefore: "" });
  assert.equal(badCutoff.ok, false);

  const fresh = countCrawlWork({ ...staleReport, generatedAt: "2026-12-22T13:05:00Z" }, { notBefore: "2026-12-22T13:00:00Z" });
  assert.equal(fresh.ok, true);
  assert.equal(called, 0);
});

test("crawl: >= 1 page and >= 1 control checked sends one GET ping", async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => { calls.push({ url, opts }); return { status: 200 }; };
  const work = countCrawlWork({
    sites: [{ name: "Foundation", summary: { pages: 4, ok: 12, dead: 0, broken: 1, external: 2, delegated: 0 } }],
  });
  assert.equal(work.ok, true);
  assert.equal(work.pages, 4);
  assert.equal(work.controls, 15);

  const res = await sendHeartbeat({ url: "https://hc-ping.test/secret-uuid", work, fetchImpl });
  assert.equal(res.sent, true);
  assert.equal(calls.length, 1);
});

test("unset ping URL skips cleanly without calling fetch", async () => {
  let called = 0;
  const fetchImpl = async () => { called += 1; return { status: 200 }; };
  const work = countUptimeWork({ results: [{ name: "x", attempts: [{ status: 200 }] }] });
  for (const url of [undefined, "", "   "]) {
    const res = await sendHeartbeat({ url, work, fetchImpl });
    assert.equal(res.sent, false);
    assert.equal(res.skipped, true);
  }
  assert.equal(called, 0);
});

test("response body is cancelled before returning and stalled cancel respects timeout", async () => {
  let cancelled = 0;
  const work = countUptimeWork({ results: [{ name: "x", attempts: [{ status: 200 }] }] });
  const res1 = await sendHeartbeat({
    url: "https://hc-ping.test/secret-uuid",
    work,
    fetchImpl: async () => ({ status: 200, body: { cancel: async () => { cancelled += 1; } } }),
  });
  assert.equal(res1.sent, true);
  assert.equal(cancelled, 1);

  const started = Date.now();
  const res2 = await sendHeartbeat({
    url: "https://hc-ping.test/secret-uuid",
    work,
    timeoutMs: 30,
    fetchImpl: async () => ({ status: 200, body: { cancel: () => new Promise(() => {}) } }),
  });
  assert.equal(res2.sent, true);
  assert.ok(Date.now() - started < 1000, "does not hang on stalled body cancel");
});

test("network failure does not throw and does not leak the ping URL", async () => {
  const secretUrl = "https://hc-ping.test/do-not-leak-this-token";
  const fetchImpl = async () => { throw new TypeError(`fetch failed for ${secretUrl}`); };
  const work = countUptimeWork({ results: [{ name: "x", attempts: [{ status: 200 }] }] });
  const res = await sendHeartbeat({ url: secretUrl, work, fetchImpl });
  assert.equal(res.sent, false);
  assert.equal(res.skipped, false);
  assert.doesNotMatch(JSON.stringify(res), /do-not-leak-this-token/);
});

test("CLI: skips and exits 0 when no ping URL is set or report has zero work", () => {
  const dir = mkdtempSync(join(tmpdir(), "hc-lib-"));
  const uptimeFile = join(dir, "result.json");
  const crawlFile = join(dir, "health.json");
  writeFileSync(uptimeFile, JSON.stringify({ results: [{ name: "x", attempts: [{ status: 200 }] }] }));
  writeFileSync(crawlFile, JSON.stringify({ sites: [{ name: "x", summary: { pages: 0, ok: 0 } }] }));

  const envWithoutUrl = { ...process.env };
  delete envWithoutUrl.HEALTHCHECKS_PING_URL;

  const r1 = spawnSync(process.execPath, [SCRIPT, "--mode", "uptime", "--report", uptimeFile], {
    encoding: "utf8",
    env: envWithoutUrl,
  });
  assert.equal(r1.status, 0, r1.stderr);
  assert.match(r1.stdout, /skipped \(no ping URL configured\)/);

  const r2 = spawnSync(process.execPath, [SCRIPT, "--mode", "crawl", "--report", crawlFile], {
    encoding: "utf8",
    env: { ...envWithoutUrl, HEALTHCHECKS_PING_URL: "https://hc-ping.test/secret-token" },
  });
  assert.equal(r2.status, 0, r2.stderr);
  assert.match(r2.stdout, /skipped \(zero pages checked\)/);
  assert.doesNotMatch(r2.stdout + r2.stderr, /secret-token/);

  const r3 = spawnSync(process.execPath, [SCRIPT, "--mode", "uptime", "--report", join(dir, "missing.json")], {
    encoding: "utf8",
    env: { ...envWithoutUrl, HEALTHCHECKS_PING_URL: "https://hc-ping.test/secret-token" },
  });
  assert.equal(r3.status, 0, r3.stderr);
  assert.match(r3.stdout, /skipped \(zero pages\/services checked\)/);
  assert.doesNotMatch(r3.stdout + r3.stderr, /secret-token/);
});

test("workflows wire the Healthchecks ping on default-branch success()", () => {
  const uptime = wf("estate-uptime.yml");
  assert.match(uptime, /secrets\.HEALTHCHECKS_UPTIME_URL/);
  assert.match(uptime, /node scripts\/healthcheck-ping\.mjs --mode uptime --report result\.json/);
  assert.match(uptime, /if: \$\{\{ success\(\) && github\.ref == format\('refs\/heads\/\{0\}', github\.event\.repository\.default_branch \|\| 'main'\) \}\}/);

  const crawl = wf("estate-interaction-crawl.yml");
  assert.match(crawl, /secrets\.HEALTHCHECKS_CRAWL_URL/);
  assert.match(crawl, /started_at=\$\(date -u \+%Y-%m-%dT%H:%M:%SZ\)/);
  assert.match(crawl, /node scripts\/healthcheck-ping\.mjs --mode crawl --report docs\/estate-health\.json --not-before "\$\{\{ steps\.crawl\.outputs\.started_at \}\}"/);
  assert.match(crawl, /if: \$\{\{ success\(\) && github\.ref == format\('refs\/heads\/\{0\}', github\.event\.repository\.default_branch \|\| 'main'\) \}\}/);
  assert.ok(
    crawl.indexOf("scripts/healthcheck-ping.mjs") < crawl.indexOf("Alarm - the crawl did not run"),
    "crawl alarm step remains last",
  );
});
