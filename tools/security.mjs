import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

function scanner(name) {
  const path = resolve(".tools", name + ".exe");
  return process.platform === "win32" && existsSync(path) ? path : name;
}

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== "--deps-only")) {
  throw new Error("Expected npm run security [-- --deps-only]");
}

let status = 0;
function report(tool, code, detail) {
  status = Math.max(status, code);
  console.log(tool, ["PASS", "FINDINGS", "INCOMPLETE"][code], detail);
}

function run(command, argv) {
  return spawnSync(command, argv, {
    encoding: "utf8",
    windowsHide: true,
    timeout: 180_000,
    maxBuffer: 8 * 1024 * 1024,
  });
}

function audit(name, command, argv) {
  const result = run(command, [...argv, "--json"]);
  let data;
  try {
    data = JSON.parse(result.stdout);
  } catch {
    data = null;
  }
  const npm = name === "npm audit";
  const count = npm ? data?.metadata?.vulnerabilities?.total : data?.vulnerabilities?.count;
  if (!Number.isSafeInteger(count) || count < 0 || result.error || data?.error) {
    report(name, 2, result.error?.code ?? "check tool and advisory service");
    return;
  }
  if (count > 0) {
    const ids = npm
      ? Object.keys(data.vulnerabilities)
      : data.vulnerabilities.list.map((item) => item.advisory.id);
    report(name, 1, ids.join(", "));
  } else if (result.status !== 0) {
    report(name, 2, "nonzero exit");
  } else {
    report(name, 0, "0 known vulnerabilities");
  }
  if (!npm && Object.keys(data.warnings ?? {}).length) {
    console.warn("RustSec warnings:", Object.keys(data.warnings));
  }
}

if (args.length === 0) {
  const scan = run(scanner("gitleaks"), [
    "dir",
    "--config",
    ".gitleaks.toml",
    "--no-banner",
    "--redact",
    "--exit-code",
    "10",
    ".",
  ]);
  const code = scan.status === 0 ? 0 : scan.status === 10 ? 1 : 2;
  report("Gitleaks", code, scan.error?.code ?? "working directory");
} else {
  console.log("Gitleaks NOT RUN: dependency checks only");
}

audit("npm audit", process.execPath, [
  process.env.npm_execpath,
  "audit",
  "--package-lock-only",
  "--include=dev",
  "--audit-level=low",
  "--registry=https://registry.npmjs.org",
]);
audit("cargo-audit", scanner("cargo-audit"), ["audit", "--file", "api/Cargo.lock"]);
process.exitCode = status;
