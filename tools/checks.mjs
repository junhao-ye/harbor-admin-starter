import { createHash } from "node:crypto";
import { globSync, readFileSync, statSync } from "node:fs";
import { join, sep } from "node:path";

// Same project inputs in a checkout or an unpacked starter. Exclude local state and build output.
export function inputDigest(root = ".") {
  const paths = globSync(
    [
      "src/**",
      "public/**",
      "e2e/**",
      "tools/**",
      "api/src/**",
      "api/migrations/**",
      "api/.sqlx/*.json",
      "api/Cargo.*",
      "api/*.sql",
      "api/init.sh",
      "compose.yaml",
      "index.html",
      "*.mjs",
      "*.ts",
      "package*.json",
      "openapi.json",
      "tsconfig.json",
      ".oxfmtrc.json",
    ],
    { cwd: root },
  );
  const hash = createHash("sha256");
  for (const path of paths.map((name) => name.split(sep).join("/")).sort()) {
    const file = join(root, path);
    if (statSync(file).isFile()) {
      const bytes = readFileSync(file);
      hash.update(JSON.stringify([path, bytes.length])).update(bytes);
    }
  }
  return hash.digest("hex");
}

export function checkInputs(expected) {
  if (inputDigest() !== expected) {
    throw new Error("Verification inputs changed. Run npm run verify:all again.");
  }
  console.log("Verification inputs:", expected);
}

export function auditResult(tool, result) {
  const incomplete = { code: 2, detail: result.error?.code ?? "check tool and advisory service" };
  if (result.error || result.status === null) {
    return incomplete;
  }
  let data;
  try {
    data = JSON.parse(result.stdout);
  } catch {
    return incomplete;
  }
  const npm = tool === "npm audit";
  const count = npm ? data?.metadata?.vulnerabilities?.total : data?.vulnerabilities?.count;
  if (data?.error || !Number.isSafeInteger(count) || count < 0) {
    return incomplete;
  }
  const warnings = npm ? [] : Object.keys(data.warnings ?? {});
  if (count === 0) {
    return result.status === 0
      ? { code: 0, detail: "0 known vulnerabilities", warnings }
      : incomplete;
  }
  const entries = data.vulnerabilities;
  const ids = npm
    ? Object.keys(entries ?? {})
    : Array.isArray(entries.list)
      ? entries.list.map((item) => item?.advisory?.id)
      : [];
  if (!ids.length || !ids.every((id) => typeof id === "string" && id.length)) {
    return incomplete;
  }
  return { code: 1, detail: ids.join(", "), warnings };
}
