import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { auditResult } from "./checks.mjs";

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
  const { code, detail, warnings } = auditResult(name, run(command, [...argv, "--json"]));
  report(name, code, detail);
  if (warnings?.length) {
    console.warn("RustSec warnings:", warnings);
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
