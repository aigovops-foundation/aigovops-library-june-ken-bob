#!/usr/bin/env node
// Dead-man's-switch heartbeat ping (Healthchecks.io or compatible URL) for Library checkers.
//
// Sends a GET ping ONLY after a checker has completed real work on the default branch.
// If no ping URL is configured, or if zero real work was recorded, skips silently and exits 0.
// Never logs the ping URL (the path contains a capability token).
//
// Usage:
//   HEALTHCHECKS_PING_URL=... node scripts/healthcheck-ping.mjs --mode uptime --report result.json
//   HEALTHCHECKS_PING_URL=... node scripts/healthcheck-ping.mjs --mode crawl --report docs/estate-health.json

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DEFAULT_TIMEOUT_MS = 10_000;
const USER_AGENT = "aigovops-checker-heartbeat/1.0";

export function countUptimeWork(report) {
  const results = Array.isArray(report?.results) ? report.results : [];
  const checked = results.filter((r) => Array.isArray(r?.attempts) && r.attempts.length > 0).length;
  return checked > 0
    ? { ok: true, checked, reason: `${checked} service(s) probed` }
    : { ok: false, checked: 0, reason: "zero pages/services checked" };
}

export function countCrawlWork(report) {
  const sites = Array.isArray(report?.sites) ? report.sites : [];
  let pages = 0;
  let controls = 0;
  for (const s of sites) {
    const sum = s?.summary;
    if (!sum || typeof sum !== "object") continue;
    pages += Number(sum.pages) || 0;
    controls += (Number(sum.ok) || 0)
      + (Number(sum.dead) || 0)
      + (Number(sum.broken) || 0)
      + (Number(sum.external) || 0)
      + (Number(sum.delegated) || 0);
  }
  if (pages <= 0) return { ok: false, pages: 0, controls, reason: "zero pages checked" };
  if (controls <= 0) return { ok: false, pages, controls: 0, reason: "zero buttons/controls checked" };
  return { ok: true, pages, controls, reason: `${pages} page(s), ${controls} control(s) checked` };
}

export function evaluateWork(mode, report) {
  if (mode === "uptime") return countUptimeWork(report);
  if (mode === "crawl") return countCrawlWork(report);
  throw new Error(`unknown mode: ${mode}`);
}

export async function sendHeartbeat({
  url,
  work,
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  userAgent = USER_AGENT,
} = {}) {
  const target = typeof url === "string" ? url.trim() : "";
  if (!target) {
    return { sent: false, skipped: true, reason: "no ping URL configured" };
  }
  if (!work?.ok) {
    return { sent: false, skipped: true, reason: work?.reason || "no real work recorded" };
  }
  if (!/^https?:\/\//.test(target)) {
    return { sent: false, skipped: true, reason: "ping URL must start with http:// or https://" };
  }

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(target, {
      method: "GET",
      signal: ctl.signal,
      headers: { "User-Agent": userAgent },
    });
    return { sent: true, skipped: false, status: res.status, reason: work.reason };
  } catch (err) {
    return {
      sent: false,
      skipped: false,
      error: err?.name === "AbortError" ? `timeout after ${timeoutMs}ms` : (err?.name || "Error"),
    };
  } finally {
    clearTimeout(timer);
  }
}

export function readReport(path) {
  if (!path) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function arg(argv, name) {
  const i = argv.indexOf(name);
  return i === -1 ? undefined : argv[i + 1];
}

async function main(argv) {
  const mode = arg(argv, "--mode");
  const reportPath = arg(argv, "--report");
  if (!mode || !["uptime", "crawl"].includes(mode)) {
    console.error("usage: healthcheck-ping.mjs --mode <uptime|crawl> --report <file>");
    process.exit(2);
  }
  const report = readReport(reportPath);
  const work = evaluateWork(mode, report);
  const res = await sendHeartbeat({ url: process.env.HEALTHCHECKS_PING_URL, work });
  if (res.sent) {
    console.log(`healthcheck (${mode}): ping sent (HTTP ${res.status}; ${res.reason})`);
  } else if (res.skipped) {
    console.log(`healthcheck (${mode}): skipped (${res.reason})`);
  } else {
    console.log(`healthcheck (${mode}): ping failed (${res.error}) — outside monitor will alert if pings stop`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
